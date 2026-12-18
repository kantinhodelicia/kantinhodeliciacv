# Auditoria de segurança — painel admin Kantinho Delícia

Só leitura (SELECT + get_advisors). Nada alterado. Projeto odubkfurgpqndpijlsgs.

## Contexto verificado
- Existem DOIS modelos de pedidos: `web_orders` (usado pelo site hoje, insert direto do cliente) e `orders`/`create_order` RPC (servidor recalcula preços via `quote_cart`, rate limit 6/10min, exige login). O site NÃO usa o RPC seguro.
- `web_orders`: RLS ativo; policies: insert anon+authenticated com check `status='RECEBIDO'`; select/update só `is_staff()`. Grants: anon=INSERT; authenticated=INSERT/SELECT/UPDATE. 0 linhas hoje.
- Roles: 1 superadmin, 1 staff, 1 customer; 1 utilizador auth (confirmado). Não há policy de INSERT/UPDATE em `user_roles` → autoescalada de privilégios bloqueada.
- `is_staff()` lê `user_roles` (não confia em claims do cliente). Bom.
- Funções `admin_*` públicas são wrappers SECURITY DEFINER que chamam `app_private.*`; as que li (admin_dashboard, record_payment, transition_order) começam com `require_staff()`. Anónimos recebem FORBIDDEN/UNAUTHENTICATED.

## Achados

### ALTO
1. **Total e itens do pedido controlados pelo cliente (web_orders).** Só há CHECK `total 0..999999`. Um anónimo pode inserir pedido com total=0 ou 1 e itens falsos; `customer_email`/`firebase_uid` também são forjáveis (impersonação de cliente no painel). Impacto: pedidos fraudulentos que o admin pode aceitar; dashboard/vendas adulteradas.
   Correção: migrar o checkout para `create_order` RPC (já recalcula preços no servidor), ou criar trigger BEFORE INSERT em web_orders que recalcule `total` a partir de `items` com preços da tabela de produtos e ignore o total enviado; forçar `firebase_uid/customer_email` nulos ou validados. Mínimo: trigger que rejeita total < soma dos preços mínimos conhecidos.
2. **Sem rate limit/anti-spam no insert anónimo de web_orders.** Qualquer pessoa com a anon key (pública no bundle) pode inserir milhares de linhas (limites só por linha). Correção: trigger BEFORE INSERT usando `app_private.hit_rate_limit('web_order:'||ip/telefone, 5, '10 minutes')` (já existe a função) ou passar a exigir sessão; adicionar CAPTCHA/Turnstile; limitar tamanho total de `items` (pg_column_size).
3. **Envio de OTP a qualquer email + `shouldCreateUser:true`** (AdminLogin.sendCode). O formulário permite alterar o email (campo editável) → qualquer pessoa usa o site para disparar emails para terceiros e esgota o limite de email do Supabase ("email rate limit exceeded", o erro que já viu) e cria utilizadores. Correção: no AdminLogin fixar `ADMIN_EMAIL` (não enviar `email` do input), `shouldCreateUser:false`, e configurar SMTP próprio no Supabase (Auth > SMTP) para tirar o limite de 2-4 emails/hora do SMTP padrão.

### MÉDIO
4. **Grants excessivos a anon/authenticated em TODAS as tabelas públicas** (INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER). Hoje a RLS protege, mas TRUNCATE não é filtrado por RLS e basta uma policy mal escrita/tabela nova sem RLS para expor tudo. Correção (migration): `revoke all on all tables in schema public from anon, authenticated;` e voltar a dar só o necessário (SELECT em catálogo para anon/authenticated; operações próprias do cliente via RPC); `alter default privileges in schema public revoke all on tables from anon, authenticated;`.
5. **RPCs `admin_*`, `record_payment`, `transition_order`, `register_generated_document`, `mark_notification_read` executáveis por `anon`** (advisor 0028, 20 avisos). Protegidas por `require_staff()` dentro, mas aumentam superfície. Correção: `revoke execute on function public.admin_*(...) from anon, public;` (manter só `current_access`, `quote_cart` para anon se necessário; `create_order` só authenticated). Confirmar nos corpos de `admin_set_size_price`, `admin_upsert_*`, `admin_adjust_loyalty`, `register_generated_document` que chamam `require_staff()` (só li 3 dos corpos).
6. **Login por código/password do admin sem proteção própria.** `signInWithPassword` com email fixo: brute-force limitado só pelo rate limit do Supabase Auth. Mensagem "ainda não foi definido" revela estado. Correção: password forte (>=16 chars) definida só por si, ativar MFA/TOTP para a conta admin e exigir `aal2` em `is_staff()` para escritas; ativar "Leaked password protection" (advisor auth_leaked_password_protection).
7. **Gating do botão admin é só UI** (AuthContext: `emailVerified && email===ADMIN_EMAIL` vindo do Firebase). Aceitável porque a segurança real é `is_staff()` no servidor (RLS e RPCs), mas o painel mistura Firebase (identidade do botão) e Supabase (sessão real): se o Firebase aceitar outro login com esse email não verificado o botão aparece, mas sem sessão Supabase staff nada carrega. Sem risco de dados; só garantir que nunca se confia em `isAdmin` para decisões de dados. Opcional: decidir o botão só por `current_access().is_staff`.
8. **Staff update de web_orders sem restrição de colunas.** Policy permite alterar qualquer coluna (total, nome, etc.). Correção: trigger BEFORE UPDATE que só permite mudar `status` (ou GRANT UPDATE (status) ON web_orders TO authenticated em vez de tabela inteira).
9. **PII (nome/telefone/email) em web_orders**: anónimos NÃO conseguem ler (sem grant SELECT nem policy) — confirmado OK. Mas `firebase_uid`/`customer_email` forjáveis (ver 1). `ProfileModal` consulta `orders` por `customer_phone` (tabela do modelo novo; com RLS só devolve os do próprio cliente → lista vazia de web_orders; bug funcional, não de segurança). Se for corrigido para web_orders, NÃO abrir SELECT por telefone (qualquer um leria pedidos alheios); usar RPC que filtra por `auth.uid()`/firebase_uid verificado.

### BAIXO
10. **XSS em notes/nomes:** AdminOrders renderiza `{sale.notes}`, `{sale.customerName}` como texto React (escapado); sem `dangerouslySetInnerHTML`/`innerHTML` nos ficheiros do painel. OK. Atenção: `href=https://wa.me/${phone}` e `tel:+${phone}` — `phone` vem de `digits(...)` (confirmar que só dígitos); se usar `customerPhone` cru, sanitizar com `.replace(/\D/g,'')`. Recomendar também CSP no vercel.json.
11. **Funções `app_private.allowed_transition` e `app_private.fail` com search_path mutável** (advisor 0011). Correção: `alter function app_private.fail(...) set search_path=''`.
12. **IDs de pedido previsíveis** (`sale-${Date.now()}`): colisões/enumeração; sem SELECT anónimo não há leitura, mas um anon pode colidir PK e causar erro. Usar `crypto.randomUUID()`.
13. **Chave do admin:** o email admin está hardcoded no bundle (público, inofensivo). Credenciais/segredos: não encontrei nenhuma no código lido.

## Ordem sugerida de correção
1) AdminLogin: fixar email + shouldCreateUser:false + SMTP próprio (resolve também o "email rate limit exceeded").
2) Trigger de validação/rate limit em web_orders (total recalculado, rate limit, tamanho).
3) Revogar grants/EXECUTE desnecessários (migration).
4) MFA no admin + leaked password protection.
5) Restringir UPDATE de web_orders a `status`.
