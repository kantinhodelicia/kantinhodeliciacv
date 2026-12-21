// Cliente da API de Serviços Eletrónicos da DNRE (Manual Técnico v11.0, §10).
// Emissão (POST) de DFEs: XML assinado → ZIP (Deflate) → multipart/form-data campo "file".
//
// Base URL: https://services.efatura.cv (configurável por EFATURA_API_BASE).
// Header cv-ef-repository-code: 1=Principal(produção), 2=Homologação, 3=Teste.

import { zipSync, strToU8 } from "npm:fflate@0.8.2";

const DEFAULT_API_BASE = "https://services.efatura.cv";

export interface EmitResult {
  ok: boolean;
  status: number;
  raw: string; // corpo da resposta (XML/JSON) para diagnóstico
  iud?: string;
  authorizationCode?: string;
  errors?: string[];
}

// Emite um DFE: comprime o XML assinado num ZIP e faz o POST.
export async function emitDfe(opts: {
  accessToken: string;
  repositoryCode: string; // "1" | "2" | "3"
  iud: string;
  signedXml: string;
  apiBase?: string;
}): Promise<EmitResult> {
  const base = opts.apiBase ?? DEFAULT_API_BASE;

  // ZIP com Deflate; o nome do ficheiro dentro do ZIP é o IUD + ".xml".
  const zipped = zipSync(
    { [`${opts.iud}.xml`]: strToU8(opts.signedXml) },
    { level: 6 },
  );

  const form = new FormData();
  form.append(
    "file",
    new Blob([zipped], { type: "application/octet-stream" }),
    `${opts.iud}.zip`,
  );

  const res = await fetch(`${base}/v1/dfe`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.accessToken}`,
      "cv-ef-repository-code": opts.repositoryCode,
      // O Content-Type (multipart boundary) é definido automaticamente pelo FormData.
    },
    body: form,
  });

  const raw = await res.text().catch(() => "");
  const result: EmitResult = { ok: res.ok, status: res.status, raw };

  // Tentativa best-effort de extrair IUD / código de autorização da resposta.
  // ⚠️ Ajustar ao formato real (Figura 13 do manual) após o 1º teste em homologação.
  try {
    if (raw.trim().startsWith("{")) {
      const j = JSON.parse(raw);
      result.iud = j.iud ?? j.IUD ?? opts.iud;
      result.authorizationCode = j.authorizationCode ?? j.AuthorizationCode ?? j.codigoAutorizacao;
      if (Array.isArray(j.errors)) result.errors = j.errors.map((e: unknown) => String(e));
    } else {
      const m = raw.match(/<(?:AuthorizationCode|CodigoAutorizacao)>([^<]+)</i);
      if (m) result.authorizationCode = m[1];
      result.iud = opts.iud;
    }
  } catch {
    /* mantém raw para diagnóstico */
  }
  return result;
}

// Leitura (GET) de um DFE pelo IUD — útil para confirmar a autorização.
export async function readDfe(opts: {
  accessToken: string;
  iud: string;
  apiBase?: string;
}): Promise<{ status: number; body: string }> {
  const base = opts.apiBase ?? DEFAULT_API_BASE;
  const res = await fetch(`${base}/v1/dfe/xml/${opts.iud}`, {
    headers: { Authorization: `Bearer ${opts.accessToken}`, Accept: "application/xml" },
  });
  return { status: res.status, body: await res.text().catch(() => "") };
}
