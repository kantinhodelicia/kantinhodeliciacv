// Gerador de XML de DFE (Documento Fiscal Eletrónico) para o e-Fatura / DNRE de Cabo Verde.
// Baseado no Manual Técnico v11.0 e nos XSD/exemplos oficiais (ver docs/efatura/).
//
// Foco inicial: Fatura-Recibo Eletrónica (FRE, DocumentTypeCode="2"), o documento
// adequado a uma venda paga no momento (entrega/levantamento). Suporta também
// Fatura (FTE, "1") e Talão de Venda (TVE, "3") via `docType`.
//
// Módulo puro (sem dependências) — compatível com Deno (Edge Function) e Node.
//
// ⚠️ POR VALIDAR em homologação: o dígito verificador do IUD (algoritmo Luhn — a
// Figura 7 do manual é imagem e não foi possível ler a variante exata) e o mapeamento
// de PaymentMeansCode. A DNRE valida ambos; ajustar após o 1º teste real.

export type DocType = "FTE" | "FRE" | "TVE";

const DOC_TYPE_CODE: Record<DocType, string> = { FTE: "1", FRE: "2", TVE: "3" };
const DOC_ROOT: Record<DocType, string> = {
  FTE: "Invoice",
  FRE: "InvoiceReceipt",
  TVE: "SalesReceipt",
};

export interface DfeParty {
  nif: string;
  countryCode?: string; // default "CV"
  name: string;
  addressDetail?: string;
  addressCode?: string;
  phone?: string;
  email?: string;
}

export interface DfeLineInput {
  description: string; // 1..300 chars
  emitterId: string; // identificação interna do produto (A50)
  quantity: number;
  grossUnit: number; // preço unitário COM IVA (como no menu)
  unitCode?: string; // default "EA"
}

export interface DfeInput {
  docType: DocType;
  // Repositório onde gravar (também vai no header HTTP cv-ef-repository-code):
  // "1" = Principal (produção), "2" = Homologação, "3" = Teste.
  repositoryCode: string;
  isSpecimen?: boolean; // true em testes no repositório principal (apagado após 24h)

  // Software registado no SFECV (atribuído no registo do software) + transmissor.
  software: { code: string; name: string; version: string };
  transmitterNif: string;
  transmitterCountryCode?: string; // default "CV"

  emitter: DfeParty;
  receiver?: DfeParty | null; // obrigatório em FTE/FRE; opcional no TVE (<20000)

  ledCode: string; // código da Lógica de Emissão (N5)
  serie: string;
  documentNumber: number; // nº dentro de (NIF, ano, LED, tipo)

  issueDate: Date;

  ivaRate: number; // ex.: 15
  pricesIncludeIva: boolean; // true no nosso menu

  lines: DfeLineInput[];
  payment?: { meansCode: string; amount: number } | null; // FRE: recibo imediato
  note?: string;
}

// ---------- helpers ----------

function esc(v: string): string {
  return String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pad(n: number | string, len: number): string {
  const s = String(n);
  return s.length >= len ? s : "0".repeat(len - s.length) + s;
}

function two(n: number): string {
  return pad(n, 2);
}

// Número monetário/decimal: no máx. 5 casas, ponto decimal, sem separador de milhares.
function num(v: number): string {
  const r = Math.round(v * 1e5) / 1e5;
  return (Object.is(r, -0) ? 0 : r).toString();
}

// Dígito verificador Luhn sobre uma string de dígitos.
export function luhnCheckDigit(digits: string): number {
  let sum = 0;
  let dbl = true; // o dígito mais à direita é o primeiro a duplicar
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) continue;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return (10 - (sum % 10)) % 10;
}

function randomDigits(len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) s += Math.floor(Math.random() * 10);
  return s;
}

// IUD — Identificador Único de DFE (exatamente 45 caracteres):
// CV | Repositório(1) | Ano(2) | Mês(2) | Dia(2) | NIF(9) | LED(5) | Tipo(2) | NºDoc(9) | Aleatório(10) | DV(1)
export function buildIUD(p: {
  repositoryCode: string;
  emitterNif: string;
  ledCode: string;
  docTypeCode: string;
  documentNumber: number;
  issueDate: Date;
  randomCode?: string;
}): string {
  const d = p.issueDate;
  const ano = two(d.getFullYear() % 100);
  const mes = two(d.getMonth() + 1);
  const dia = two(d.getDate());
  const nif = pad(p.emitterNif.replace(/\D/g, ""), 9).slice(-9);
  const led = pad(p.ledCode.replace(/\D/g, ""), 5).slice(-5);
  const tipo = pad(p.docTypeCode, 2);
  const nrDoc = pad(p.documentNumber, 9).slice(-9);
  const aleat = pad(p.randomCode ?? randomDigits(10), 10).slice(-10);
  const repo = p.repositoryCode.replace(/\D/g, "").slice(0, 1) || "1";
  // Parte numérica (sem "CV") sobre a qual se calcula o DV.
  const numeric = repo + ano + mes + dia + nif + led + tipo + nrDoc + aleat; // 42 dígitos
  const dv = luhnCheckDigit(numeric);
  return "CV" + numeric + dv; // 2 + 42 + 1 = 45
}

export interface ComputedLine {
  price: string; // unitário líquido (sem IVA)
  priceExtension: string; // price * qty (líquido)
  netTotal: string; // líquido após desconto (= priceExtension)
  taxTotal: string; // IVA da linha
  grossTotal: number; // com IVA (para somar PayableAmount)
}

// Converte um preço COM IVA no valor líquido + IVA exigido pelo e-Fatura.
export function computeLine(grossUnit: number, qty: number, ivaRate: number, pricesIncludeIva: boolean): ComputedLine {
  const grossLine = Math.round(grossUnit * qty);
  let net: number;
  if (pricesIncludeIva) net = Math.round(grossLine / (1 + ivaRate / 100));
  else net = grossLine;
  const tax = pricesIncludeIva ? grossLine - net : Math.round(net * ivaRate / 100);
  const unitNet = pricesIncludeIva ? Math.round(grossUnit / (1 + ivaRate / 100)) : grossUnit;
  return {
    price: num(unitNet),
    priceExtension: num(net),
    netTotal: num(net),
    taxTotal: num(tax),
    grossTotal: pricesIncludeIva ? grossLine : grossLine + tax,
  };
}

// ---------- XML ----------

function addressXml(p: DfeParty): string {
  const cc = esc(p.countryCode || "CV");
  return (
    `\n\t\t\t<Address CountryCode="${cc}">` +
    `\n\t\t\t\t<AddressDetail>${esc(p.addressDetail || "N/D")}</AddressDetail>` +
    (p.addressCode ? `\n\t\t\t\t<AddressCode>${esc(p.addressCode)}</AddressCode>` : "") +
    `\n\t\t\t</Address>`
  );
}

function contactsXml(p: DfeParty): string {
  if (!p.phone && !p.email) return "";
  return (
    `\n\t\t\t<Contacts>` +
    (p.phone ? `\n\t\t\t\t<Mobilephone>${esc(p.phone.replace(/\D/g, ""))}</Mobilephone>` : "") +
    (p.email ? `\n\t\t\t\t<Email>${esc(p.email)}</Email>` : "") +
    `\n\t\t\t</Contacts>`
  );
}

function partyXml(tag: string, p: DfeParty): string {
  return (
    `\n\t\t<${tag}>` +
    `\n\t\t\t<TaxId CountryCode="${esc(p.countryCode || "CV")}">${esc(p.nif)}</TaxId>` +
    `\n\t\t\t<Name>${esc(p.name)}</Name>` +
    addressXml(p) +
    contactsXml(p) +
    `\n\t\t</${tag}>`
  );
}

export function buildDfeXml(input: DfeInput): { xml: string; iud: string } {
  const docCode = DOC_TYPE_CODE[input.docType];
  const root = DOC_ROOT[input.docType];
  const iud = buildIUD({
    repositoryCode: input.repositoryCode,
    emitterNif: input.emitter.nif,
    ledCode: input.ledCode,
    docTypeCode: docCode,
    documentNumber: input.documentNumber,
    issueDate: input.issueDate,
  });

  const d = input.issueDate;
  const issueDate = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const issueTime = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

  // Linhas
  let linesXml = "";
  let sumPriceExt = 0, sumNet = 0, sumTax = 0, sumGross = 0;
  input.lines.forEach((l, i) => {
    const c = computeLine(l.grossUnit, l.quantity, input.ivaRate, input.pricesIncludeIva);
    sumPriceExt += Number(c.priceExtension);
    sumNet += Number(c.netTotal);
    sumTax += Number(c.taxTotal);
    sumGross += c.grossTotal;
    linesXml +=
      `\n\t\t\t<Line LineTypeCode="N">` +
      `\n\t\t\t\t<Id>${i + 1}</Id>` +
      `\n\t\t\t\t<Quantity UnitCode="${esc(l.unitCode || "EA")}">${num(l.quantity)}</Quantity>` +
      `\n\t\t\t\t<Price>${c.price}</Price>` +
      `\n\t\t\t\t<PriceExtension>${c.priceExtension}</PriceExtension>` +
      `\n\t\t\t\t<NetTotal>${c.netTotal}</NetTotal>` +
      `\n\t\t\t\t<Tax TaxTypeCode="IVA">` +
      `\n\t\t\t\t\t<TaxPercentage>${num(input.ivaRate)}</TaxPercentage>` +
      `\n\t\t\t\t\t<TaxTotal>${c.taxTotal}</TaxTotal>` +
      `\n\t\t\t\t</Tax>` +
      `\n\t\t\t\t<Item>` +
      `\n\t\t\t\t\t<Description>${esc(l.description).slice(0, 300)}</Description>` +
      `\n\t\t\t\t\t<EmitterIdentification>${esc(l.emitterId).slice(0, 50)}</EmitterIdentification>` +
      `\n\t\t\t\t</Item>` +
      `\n\t\t\t</Line>`;
  });

  const totalsXml =
    `\n\t\t<Totals>` +
    `\n\t\t\t<PriceExtensionTotalAmount>${num(sumPriceExt)}</PriceExtensionTotalAmount>` +
    `\n\t\t\t<ChargeTotalAmount>0</ChargeTotalAmount>` +
    `\n\t\t\t<DiscountTotalAmount>0</DiscountTotalAmount>` +
    `\n\t\t\t<NetTotalAmount>${num(sumNet)}</NetTotalAmount>` +
    `\n\t\t\t<TaxTotalAmount>${num(sumTax)}</TaxTotalAmount>` +
    `\n\t\t\t<PayableAmount>${num(sumGross)}</PayableAmount>` +
    `\n\t\t</Totals>`;

  const receiverXml = input.receiver ? partyXml("ReceiverParty", input.receiver) : "";

  const paymentsXml =
    input.docType !== "FTE" && input.payment
      ? `\n\t\t<Payments>` +
        `\n\t\t\t<Payment>` +
        `\n\t\t\t\t<PaymentMeansCode>${esc(input.payment.meansCode)}</PaymentMeansCode>` +
        `\n\t\t\t\t<PaymentDate>${issueDate}</PaymentDate>` +
        `\n\t\t\t\t<PaymentAmount>${num(input.payment.amount)}</PaymentAmount>` +
        `\n\t\t\t</Payment>` +
        `\n\t\t</Payments>`
      : "";

  const noteXml = input.note && input.note.trim().length >= 10
    ? `\n\t\t<Note>${esc(input.note).slice(0, 500)}</Note>`
    : "";

  const specimenXml = input.isSpecimen ? `\n\t<IsSpecimen>true</IsSpecimen>` : "";

  const docXml =
    `\n\t<${root}>` +
    `\n\t\t<LedCode>${esc(input.ledCode)}</LedCode>` +
    `\n\t\t<Serie>${esc(input.serie)}</Serie>` +
    `\n\t\t<DocumentNumber>${input.documentNumber}</DocumentNumber>` +
    `\n\t\t<IssueDate>${issueDate}</IssueDate>` +
    `\n\t\t<IssueTime>${issueTime}</IssueTime>` +
    partyXml("EmitterParty", input.emitter) +
    receiverXml +
    `\n\t\t<Lines>${linesXml}\n\t\t</Lines>` +
    totalsXml +
    paymentsXml +
    noteXml +
    `\n\t</${root}>`;

  const transmissionXml =
    `\n\t<Transmission>` +
    `\n\t\t<IssueMode>1</IssueMode>` +
    `\n\t\t<TransmitterTaxId CountryCode="${esc(input.transmitterCountryCode || "CV")}">${esc(input.transmitterNif)}</TransmitterTaxId>` +
    `\n\t\t<Software>` +
    `\n\t\t\t<Code>${esc(input.software.code)}</Code>` +
    `\n\t\t\t<Name>${esc(input.software.name)}</Name>` +
    `\n\t\t\t<Version>${esc(input.software.version)}</Version>` +
    `\n\t\t</Software>` +
    `\n\t</Transmission>`;

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `\n<Dfe xmlns="urn:cv:efatura:xsd:v1.0" Version="1.0" Id="${iud}" DocumentTypeCode="${docCode}"` +
    ` xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"` +
    ` xsi:schemaLocation="urn:cv:efatura:xsd:v1.0 EnvelopedSignature.xsd">` +
    specimenXml +
    docXml +
    transmissionXml +
    `\n\t<RepositoryCode>${esc(input.repositoryCode)}</RepositoryCode>` +
    `\n</Dfe>`;

  return { xml, iud };
}

// Mapeamento de meios de pagamento do nosso app → UNECE PaymentMeansCode (D19B).
// ⚠️ Confirmar na lista oficial (docs/efatura/common/UNECE_PaymentMeansCode_D19B.xsd).
export function paymentMeansCode(method?: string): string {
  switch ((method || "").toUpperCase()) {
    case "DINHEIRO": return "10"; // In cash
    case "TRANSFERENCIA": return "30"; // Credit transfer
    case "CARTAO": return "48"; // Bank card
    default: return "1"; // Instrument not defined
  }
}
