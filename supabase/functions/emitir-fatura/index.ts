// Edge Function: emitir-fatura
// Emite um DFE legal na DNRE a partir de um pedido (web_orders). Apenas staff/admin.
//
// Pipeline: valida admin → carrega pedido+definições → gera XML (dfe.ts) → assina XAdES (sign.ts)
//           → obtém token OAuth (oauth.ts) → POST à API (efatura-client.ts) → devolve IUD/autorização.
//
// Secrets necessários (supabase secrets set ...):
//   EFATURA_REPOSITORY_CODE (2=homologação), EFATURA_SOFTWARE_CODE/NAME/VERSION,
//   EFATURA_LED_CODE, EFATURA_SERIE, EFATURA_CLIENT_ID, [EFATURA_CLIENT_SECRET],
//   EFATURA_REFRESH_TOKEN, EFATURA_CERT_PFX (base64), EFATURA_CERT_PASS, [EFATURA_API_BASE]
//
// ⚠️ Ainda não testável end-to-end (faltam o registo do software/OAuth e o certificado).
// A persistência do resultado (nº sequencial + guardar IUD) está marcada como TODO —
// fica para a fase de wiring, quando desenharmos a tabela dos documentos fiscais.

import { createClient } from "npm:@supabase/supabase-js@2";
import { buildDfeXml, paymentMeansCode, type DfeInput, type DfeLineInput, type DocType } from "./dfe.ts";
import { loadCertFromPfx, signDfeXml } from "./sign.ts";
import { getAccessToken } from "./oauth.ts";
import { emitDfe } from "./efatura-client.ts";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "METODO_NAO_PERMITIDO" }, 405);

  const SUPABASE_URL = env("SUPABASE_URL");
  const ANON = env("SUPABASE_ANON_KEY");
  const SERVICE = env("SUPABASE_SERVICE_ROLE_KEY");

  // 1) Autenticar e exigir staff.
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } });
  const { data: userData } = await userClient.auth.getUser();
  const user = userData?.user;
  if (!user) return json({ error: "NAO_AUTENTICADO" }, 401);

  const svc = createClient(SUPABASE_URL, SERVICE);
  const { data: role } = await svc
    .from("user_roles").select("role").eq("user_id", user.id)
    .in("role", ["staff", "superadmin"]).maybeSingle();
  if (!role) return json({ error: "ACESSO_NEGADO" }, 403);

  // 2) Ler o pedido pedido.
  let body: { orderId?: string; docType?: DocType; documentNumber?: number } = {};
  try { body = await req.json(); } catch { /* vazio */ }
  if (!body.orderId) return json({ error: "ORDER_ID_EM_FALTA" }, 400);

  const { data: order, error: oErr } = await svc.from("web_orders").select("*").eq("id", body.orderId).maybeSingle();
  if (oErr || !order) return json({ error: "PEDIDO_NAO_ENCONTRADO" }, 404);

  const { data: st } = await svc.from("restaurant_settings").select("*").eq("id", 1).maybeSingle();
  if (!st) return json({ error: "DEFINICOES_EM_FALTA" }, 500);

  const nif = (st.nif ?? "").toString().trim();
  if (!nif) return json({ error: "NIF_EMPRESA_EM_FALTA" }, 400);

  // 3) Mapear pedido → linhas do DFE (preços COM IVA, como no menu).
  const ivaRate = Number(st.iva_rate ?? 15);
  const boxFee = Number(st.box_fee_cve ?? 100);
  const items: any[] = Array.isArray(order.items) ? order.items : [];

  const lines: DfeLineInput[] = [];
  let itemsSubtotal = 0;
  let boxCount = 0;
  for (const it of items) {
    const extras = Array.isArray(it.extras) ? it.extras.reduce((s: number, e: any) => s + (Number(e.price) || 0), 0) : 0;
    const grossUnit = (Number(it.price) || 0) + extras;
    const qty = Number(it.quantity) || 1;
    itemsSubtotal += grossUnit * qty;
    if (it.needsBox) boxCount += qty;
    const label = it.isHalfAndHalf && it.leftHalf && it.rightHalf
      ? `1/2 ${it.leftHalf.name} + 1/2 ${it.rightHalf.name}`
      : it.name;
    const desc = `${label}${it.size && it.size !== "UN" ? ` (${it.size})` : ""}${extras ? ` + extras` : ""}`;
    lines.push({ description: desc, emitterId: String(it.id ?? label).slice(0, 50), quantity: qty, grossUnit });
  }

  const total = Number(order.total) || 0;
  const boxesPrice = boxCount * boxFee;
  const deliveryPrice = Math.max(0, total - itemsSubtotal - boxesPrice);
  if (boxCount > 0) lines.push({ description: "Caixa(s)", emitterId: "BOX", quantity: boxCount, grossUnit: boxFee });
  if (deliveryPrice > 0) lines.push({ description: `Entrega - ${order.zone_name ?? ""}`.trim(), emitterId: "ENT", quantity: 1, grossUnit: deliveryPrice });

  // 4) Tipo de documento: sem NIF do cliente → TVE (Talão de Venda). (FRE/FTE quando houver NIF.)
  const docType: DocType = body.docType ?? "TVE";

  // TODO (wiring): obter o próximo nº sequencial por (NIF, ano, LED, tipo) a partir de uma
  // tabela/RPC de documentos fiscais. Por agora aceita documentNumber do pedido para testes.
  const documentNumber = body.documentNumber ?? 1;

  const input: DfeInput = {
    docType,
    repositoryCode: env("EFATURA_REPOSITORY_CODE", "2"),
    isSpecimen: env("EFATURA_REPOSITORY_CODE", "2") === "1", // specimen só faz sentido no Principal
    software: {
      code: env("EFATURA_SOFTWARE_CODE"),
      name: env("EFATURA_SOFTWARE_NAME", "Kantinho Delicia PWA"),
      version: env("EFATURA_SOFTWARE_VERSION", "1.0.0"),
    },
    transmitterNif: env("EFATURA_TRANSMITTER_NIF", nif),
    emitter: {
      nif,
      name: (st.fiscal_name ?? st.name ?? "").toString(),
      addressDetail: (st.fiscal_address ?? st.address ?? "N/D").toString(),
      phone: (st.fiscal_phone ?? st.phone_play ?? "").toString() || undefined,
    },
    receiver: null,
    ledCode: env("EFATURA_LED_CODE", "2"),
    serie: env("EFATURA_SERIE", String(new Date().getFullYear())),
    documentNumber,
    issueDate: new Date(),
    ivaRate,
    pricesIncludeIva: st.prices_include_iva !== false,
    lines,
    payment: { meansCode: paymentMeansCode(order.payment_method), amount: total },
    note: "Emitido pela aplicacao Kantinho Delicia",
  };

  // 5) Gerar XML.
  const { xml, iud } = buildDfeXml(input);

  // 6) Assinar (XAdES-BES).
  const pfx = env("EFATURA_CERT_PFX");
  const pass = env("EFATURA_CERT_PASS");
  if (!pfx) return json({ error: "CERTIFICADO_EM_FALTA" }, 400);
  let signedXml: string;
  try {
    const cert = loadCertFromPfx(pfx, pass);
    signedXml = await signDfeXml(xml, cert, { iud });
  } catch (e) {
    return json({ error: "ASSINATURA_FALHOU", detail: String(e) }, 500);
  }

  // 7) Token OAuth.
  let accessToken: string;
  try {
    accessToken = await getAccessToken({
      clientId: env("EFATURA_CLIENT_ID"),
      refreshToken: env("EFATURA_REFRESH_TOKEN"),
      clientSecret: env("EFATURA_CLIENT_SECRET") || undefined,
    });
  } catch (e) {
    return json({ error: "OAUTH_FALHOU", detail: String(e) }, 502);
  }

  // 8) Enviar à DNRE.
  const result = await emitDfe({
    accessToken,
    repositoryCode: input.repositoryCode,
    iud,
    signedXml,
    apiBase: env("EFATURA_API_BASE") || undefined,
  });

  // TODO (wiring): se result.ok, guardar { iud, authorizationCode, documentNumber, docType, signedXml }
  // numa tabela de documentos fiscais e devolver também o URL do QR (pe.efatura.cv/dfe/view/<IUD>).

  return json({
    ok: result.ok,
    iud,
    documentNumber,
    docType,
    repositoryCode: input.repositoryCode,
    authorizationCode: result.authorizationCode ?? null,
    qrUrl: `https://pe.efatura.cv/dfe/view/${iud}`,
    dnreStatus: result.status,
    dnreResponse: result.raw?.slice(0, 2000),
    errors: result.errors ?? null,
  }, result.ok ? 200 : 502);
});
