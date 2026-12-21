# Pedido à DNRE — Ativação de PSW e registo de software (para enviar)

**Para:** helpdesk@efatura.cv
**(Alternativa: Linha Verde 8006666)**
**Assunto:** Pedido de ativação de Proprietário de Software (PSW) e registo de software para API — NIF 297645196

---

Exmos. Senhores da Direção Nacional de Receitas do Estado,

A empresa **PIZZARIA PONTO CV – RESTAURAÇÃO E COMÉRCIO LDA**, NIF **297645196**, está a desenvolver o seu próprio sistema de faturação (aplicação web "Kantinho Delícia") para emitir Documentos Fiscais Eletrónicos através da **API direta** da Plataforma Eletrónica.

Já temos na Plataforma Eletrónica (ambiente de homologação):
- Conta ativa (NIF 297645196);
- Certificado digital (Selo Eletrónico Qualificado) emitido/importado;
- Lógicas de Emissão (LED) configuradas.

Para avançar com a integração, vimos solicitar:

1. **Ativação do estatuto de Proprietário de Software (PSW)** para o NIF 297645196, uma vez que o menu "Proprietário de Software" / "Lista de Software" não permite o registo diretamente no portal.
2. O **procedimento e a documentação necessários** para registar o nosso software e obter o respetivo **código de software (SFECV)**.
3. As **credenciais de cliente OAuth / OpenID Connect** (registo do cliente em `iam.efatura.cv`, `client_id` e configuração do Authorization Code Flow com PKCE) e os **scopes** necessários para emissão de DFEs via API (ex.: `cv_ef_dfe_create`, `cv_ef_led_read`, `offline_access`).
4. Confirmação do **fluxo de transição** entre o ambiente de **homologação** e o de **produção**.

Agradecemos a indicação dos próximos passos e de eventuais formulários ou documentos a apresentar.

Com os melhores cumprimentos,

**PIZZARIA PONTO CV – RESTAURAÇÃO E COMÉRCIO LDA**
NIF: 297645196
[Nome do responsável]
[Telefone de contacto]
[Email de contacto]
