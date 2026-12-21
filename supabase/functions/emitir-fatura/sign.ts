// Assinatura digital XAdES-BES (envelopada) do XML do DFE, conforme o Manual Técnico v11.0
// (§7.20 e ds:Signature nos exemplos de docs/efatura/).
//
// Usa:
//   - node-forge  → ler o certificado (keystore PKCS#12 .pfx) e extrair chave privada + certificado.
//   - xadesjs     → produzir a assinatura XAdES-BES (c14n + referências + SignedProperties).
//
// ⚠️ POR VALIDAR em homologação: a estrutura exata (transforms, c14n, SignedProperties) é
// validada pela DNRE. Ajustar opções do xadesjs após o 1º teste real.
//
// Corre no runtime Deno das Supabase Edge Functions (suporta especificadores npm:).

import * as XAdES from "npm:xadesjs@2.4.4";
import { Crypto } from "npm:@peculiar/webcrypto@1.5.0";
import { DOMParser, XMLSerializer } from "npm:@xmldom/xmldom@0.9.6";
import forge from "npm:node-forge@1.3.1";

const webcrypto = new Crypto();
XAdES.Application.setEngine("@peculiar/webcrypto", webcrypto);

export interface CertMaterial {
  pkcs8: ArrayBuffer; // chave privada em PKCS#8 (DER)
  certDerB64: string; // certificado X.509 em DER, base64
}

// Converte uma string binária (forge) em ArrayBuffer.
function binaryStringToArrayBuffer(bin: string): ArrayBuffer {
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i) & 0xff;
  return buf.buffer;
}

// Lê o keystore PKCS#12 (.pfx/.p12 em base64) e devolve a chave privada (PKCS#8) e o certificado (DER b64).
export function loadCertFromPfx(pfxBase64: string, password: string): CertMaterial {
  const der = forge.util.decode64(pfxBase64);
  const asn1 = forge.asn1.fromDer(der);
  const p12 = forge.pkcs12.pkcs12FromAsn1(asn1, password);

  // Chave privada (shrouded ou não).
  let keyObj: forge.pki.PrivateKey | null = null;
  for (const bagType of [forge.pki.oids.pkcs8ShroudedKeyBag, forge.pki.oids.keyBag]) {
    const bags = p12.getBags({ bagType })[bagType] || [];
    if (bags.length && bags[0].key) { keyObj = bags[0].key; break; }
  }
  if (!keyObj) throw new Error("CERT_SEM_CHAVE_PRIVADA");

  // Certificado.
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
  if (!certBags.length || !certBags[0].cert) throw new Error("CERT_SEM_CERTIFICADO");
  const cert = certBags[0].cert;

  // Chave privada → PKCS#8 DER.
  const pkcs8Asn1 = forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(keyObj));
  const pkcs8Der = forge.asn1.toDer(pkcs8Asn1).getBytes();

  // Certificado → DER base64.
  const certDer = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();

  return {
    pkcs8: binaryStringToArrayBuffer(pkcs8Der),
    certDerB64: forge.util.encode64(certDer),
  };
}

export interface SignOptions {
  iud: string; // Id do elemento Dfe (URI da referência = "#"+iud)
  productionCity?: string; // default Praia
  productionState?: string; // default Santiago
  productionCountry?: string; // default Cabo Verde
}

// Assina o XML do DFE (string) e devolve o XML com o elemento ds:Signature envelopado.
export async function signDfeXml(xml: string, cert: CertMaterial, opts: SignOptions): Promise<string> {
  const key = await webcrypto.subtle.importKey(
    "pkcs8",
    cert.pkcs8,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const doc = new DOMParser().parseFromString(xml, "application/xml");

  const signed = new XAdES.SignedXml();
  await signed.Sign(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    doc as unknown as Document,
    {
      id: "EmitterPartySignatureId",
      x509: [cert.certDerB64],
      signingCertificate: cert.certDerB64,
      signingTime: { value: new Date() },
      productionPlace: {
        city: opts.productionCity ?? "Praia",
        state: opts.productionState ?? "Santiago",
        country: opts.productionCountry ?? "Cabo Verde",
      },
      references: [
        {
          id: "DataReferenceId",
          uri: "#" + opts.iud,
          hash: "SHA-256",
          // enveloped: a assinatura está dentro do próprio documento assinado.
          transforms: ["enveloped"],
        },
      ],
    } as unknown as XAdES.OptionsXAdES,
  );

  // Inserir o ds:Signature como último filho do elemento raiz Dfe (assinatura envelopada).
  const sigXml = signed.GetXml();
  if (!sigXml) throw new Error("ASSINATURA_FALHOU");
  doc.documentElement.appendChild(sigXml);

  return new XMLSerializer().serializeToString(doc);
}
