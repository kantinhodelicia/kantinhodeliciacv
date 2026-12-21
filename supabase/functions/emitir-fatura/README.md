# emitir-fatura — Integração e-Fatura / DNRE (Cabo Verde)

Edge Function (planeada) que emite o Documento Fiscal Eletrónico (DFE) **legal** via API
direta da DNRE. Substitui, para efeitos fiscais, a "fatura gerada pela app" (que passa a
ser apenas **talão** interno, sem valor fiscal).

Empresa: **PIZZARIA PONTO CV - RESTAURAÇÃO E COMÉRCIO LDA**, NIF **297645196**
(nome comercial "Kantinho Delícia"). Ambiente de desenvolvimento: homologação (`pe.efatura.cv`).

## Fluxo-alvo
1. Admin carrega em **Fatura** num pedido → chama esta Edge Function (apenas staff).
2. Função carrega o pedido + definições, **gera o XML** do DFE (`dfe.ts`).
3. **Assina** o XML em XAdES-BES com o Selo Eletrónico (certificado) — *por fazer*.
4. Obtém **token OAuth** (`iam.efatura.cv`, Authorization Code + PKCE, scope `cv_ef_dfe_create`) — *por fazer*.
5. Faz **POST** do XML em ZIP(Deflate) para `services.efatura.cv/v1/dfe`
   (`multipart/form-data`, campo `file`, header `cv-ef-repository-code`) — *por fazer*.
6. Guarda o **IUD + nº de autorização** na tabela `invoices` e devolve-os.
7. A app imprime a fatura com **QR Code** = `https://pe.efatura.cv/dfe/view/<IUD>`.

## Estado
- [x] **`dfe.ts`** — gerador de XML do DFE (FRE/FTE/TVE) + IUD (45 car., Luhn) + conversão
  preço-com-IVA → líquido+IVA. **Testado** (`dfe.test.ts`): XML bem formado, totais e IUD corretos.
- [x] Spec oficial versionada em `docs/efatura/` (XSD + exemplos + mapa de campos, Manual v11.0).
- [x] **`sign.ts`** — assinatura XAdES-BES (node-forge lê o .pfx; xadesjs assina). *Escrito, por testar.*
- [x] **`oauth.ts`** — token OAuth via refresh_token (+ apoio ao consentimento inicial). *Escrito, por testar.*
- [x] **`efatura-client.ts`** — ZIP(Deflate) + POST multipart `/v1/dfe` + leitura GET. *Escrito, por testar.*
- [x] **`index.ts`** — orquestração + auth staff + mapeamento pedido→DFE. *Escrito, por testar.*
      Tipo de documento por defeito: **TVE** (sem NIF do cliente).
- [ ] **Bloqueado para testar**: registo do software/OAuth (dá `Software.Code` + `client_id`) e certificado exportado.
- [ ] Persistência do resultado (nº sequencial + guardar IUD/autorização numa tabela) — fase de wiring.
- [ ] Consentimento OAuth inicial (uma vez) → obter `EFATURA_REFRESH_TOKEN`.
- [ ] Deploy (`supabase functions deploy emitir-fatura`) + teste em homologação (`repositoryCode=2`).

## Dependências (npm: no runtime Deno)
`xadesjs`, `@peculiar/webcrypto`, `@xmldom/xmldom`, `node-forge`, `fflate`, `@supabase/supabase-js`.

## Bloqueios (ação do contribuinte / AT)
1. **Registar o software + transmissor** na plataforma → `Software.Code` (SFECV) e `client_id` OAuth.
2. **Exportar o Selo Eletrónico** (certificado + chave privada) → guardar como *secret* Supabase
   (`EFATURA_CERT_PFX`, `EFATURA_CERT_PASS`). Nunca no código/git.
3. Código do repositório (header/elemento `RepositoryCode`): **1 = Principal (produção), 2 = Homologação, 3 = Teste** (Manual v10.0 pág. 40). Desenvolver com `2`.

## Decisão fiscal pendente (confirmar com contabilista)
Tipo de documento por defeito: **FRE (Fatura-Recibo)** para venda paga no momento
(entrega/levantamento). Alternativas: **TVE (Talão de Venda)** para consumidor final sem NIF,
**FTE (Fatura)** quando o cliente quer fatura em nome dele (com NIF). `dfe.ts` já suporta os três.

## Por validar em homologação
- Dígito verificador do IUD (algoritmo Luhn — variante exata não confirmada; a DNRE valida).
- Mapeamento `PaymentMeansCode` (UNECE D19B).
- Se caixa/entrega devem ser linhas com IVA 15% (assumido) ou isentas.
