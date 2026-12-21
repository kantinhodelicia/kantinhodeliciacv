// Teste manual do gerador (node --experimental-strip-types supabase/functions/emitir-fatura/dfe.test.ts).
// Não é um teste automático; serve para inspecionar o XML gerado.
import { buildDfeXml, computeLine, luhnCheckDigit, paymentMeansCode, type DfeInput } from "./dfe.ts";

const input: DfeInput = {
  docType: "FRE",
  repositoryCode: "1",
  isSpecimen: true,
  software: { code: "KNTNO01", name: "Kantinho Delicia PWA", version: "1.0.0" },
  transmitterNif: "297645196",
  emitter: {
    nif: "297645196",
    name: "PIZZARIA PONTO CV - RESTAURACAO E COMERCIO LDA",
    addressDetail: "Terra Branca, frente Mercearia Mino, Praia",
    addressCode: "CV774741741037410328",
    phone: "9352262",
  },
  receiver: null,
  ledCode: "2",
  serie: "2026",
  documentNumber: 1,
  issueDate: new Date("2026-12-21T13:30:00"),
  ivaRate: 15,
  pricesIncludeIva: true,
  lines: [
    { description: "MARGUERITA (MEDIO)", emitterId: "1", quantity: 1, grossUnit: 850 },
    { description: "Caixa", emitterId: "BOX", quantity: 1, grossUnit: 100 },
    { description: "Entrega - Terra Branca", emitterId: "ENT", quantity: 1, grossUnit: 50 },
  ],
  payment: { meansCode: paymentMeansCode("DINHEIRO"), amount: 1000 },
  note: "Pedido do site Kantinho Delicia",
};

const { xml, iud } = buildDfeXml(input);
console.log(xml);
console.log("\n--- verificações ---");
console.log("IUD:", iud, "| comprimento:", iud.length, iud.length === 45 ? "OK" : "ERRO");
console.log("Luhn('7992739871'):", luhnCheckDigit("7992739871"), "(esperado 3)");
const l = computeLine(850, 1, 15, true);
console.log("linha 850 incl IVA -> net:", l.netTotal, "iva:", l.taxTotal, "gross:", l.grossTotal, "(esperado 739/111/850)");
