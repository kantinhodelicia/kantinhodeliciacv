# QA Cardápio / Operações / Studio (só leitura; SELECT na base)

Base: 18 produtos (ids 1-18, pizzas + calzone id 18 na categoria `calzones`), preços da base == constants.tsx hoje (sem divergência atual). `products` não tem coluna de imagem. RLS: anon só vê produtos `is_active`; staff vê todos. upsert/delete/settings exigem superadmin; set_availability exige staff.

## Críticos

1. Produtos inativos desaparecem do admin após recarregar
   - App.tsx:155-178 (fetch só no mount, como anon) + RLS products_read. handleAdminAccess (App.tsx:275-290) só chama loadOrders, não recarrega produtos.
   - Cenário: admin desativa pizza -> recarrega -> faz login admin: a pizza inativa não vem da base (anon), `fromDb` substitui todas as pizzas (l.177) e ela some do painel; não dá para reativar.
   - Correção: em handleAdminAccess (após is_staff) refazer o fetch de produtos com a sessão staff (extrair `loadProducts` e chamá-lo no mount e após login/onAuthStateChange).

2. Pedido mínimo não é aplicado a clientes
   - AdminPanel.tsx:131-133, App.tsx:49-52/241. O valor fica em localStorage do navegador do admin; clientes usam o default 500 do código (ou 0 no CartSheet). A UI avisa "só neste navegador" mas na prática a regra nunca é a configurada. Também não há validação no servidor (web_orders aceita qualquer total, políticas web_orders_insert sem check).
   - Correção: guardar na base (coluna `min_order_cve` em restaurant_settings + incluir no admin_update_settings), ler no fetch (App.tsx:143 `select('box_fee_cve,min_order_cve')`); opcional trigger/check em web_orders para total >= mínimo.

3. Imagens não persistem
   - AdminPanel.tsx:783-788,881; App.tsx:62-72,167-176. Não existe coluna de imagem; o campo vai só para localStorage. Produtos 1-18: a imagem de constants.tsx volta sempre (App.tsx:168-170 `...local`). Produto novo da base: imagem perdida no reload (init só mantém ids de constants, l.65-71).
   - Correção: coluna `image_url` em products + campo no payload de admin_upsert_product + `select('...image_url')` no App; ou Storage com upload. Até lá, avisar na UI que a imagem é local.

4. Produtos de outras categorias (bebidas novas) somem no reload; bebidas apagadas voltam
   - App.tsx:56-73. O init faz `defaults.map(...)` e descarta qualquer produto guardado que não esteja em constants (ex. `prod-1700000`). Apagar d1/d2/d5 (AdminPanel.tsx:726) não persiste: reaparecem. Alterar preço/nome de bebidas também é perdido (só isActive é lido do guardado, l.68).
   - Correção: no init, juntar `savedProducts` (os não-default) ao resultado; manter lista de ids apagados (`kd_deleted_products`) ou, melhor, criar tabela/categoria para bebidas na base.

5. Estudio não guarda no servidor
   - AdminPanel.tsx:88-93; App.tsx:31-41. Fundo, stream URL e hora de arranque ficam no localStorage do admin; clientes nunca veem a alteração (o toast até avisa). iptvChannels (l.74-81) idem.
   - Correção: tabela `site_settings` (header_bg, stream_url, scheduled_start) com RLS select público e RPC admin; ler no mount.

## Médios

6. Categoria mover pizza para BEBIDAS cria estado fantasma: AdminPanel.tsx:792-844. Editar produto da base (id numérico) e mudar a categoria para BEBIDAS vai para o ramo "só neste navegador"; a base continua com a pizza ativa e no reload volta como PIZZAS. Correção: bloquear mudança de categoria quando isDbProduct, ou chamar RPC (categoria correta) / admin_delete.

7. Categorias sem base nem UI: App.tsx:76-79 fixa ['PIZZAS','BEBIDAS']; `onUpdateCategories`/`onUpdateZones` nunca são usados no painel; não há criar/renomear categoria. Calzone (categoria `calzones` na base) é forçado a 'PIZZAS' (App.tsx:169). Correção: carregar `categories` da base e mapear slug->categoria; UI de categorias com RPC; remover props mortas.

8. Formulário assume só 2 categorias: AdminPanel.tsx:768 (`category === 'PIZZAS'` => 3 tamanhos, senão `price_UN`) vs :892 (`=== 'BEBIDAS'` => UN). Qualquer outra categoria mostra campos de pizza mas valida preço UN -> "Adicione pelo menos um preço". Usar o mesmo critério nos dois sítios.

9. Preços sem validação: AdminPanel.tsx:769-774,895,902. Aceita 0, negativos e decimais; `'12.5'` falha no servidor (`::integer`) com erro cru. Adicionar `min=1 step=1 required`/validação `Number.isInteger(v) && v>0`. Mesmo para taxa da caixa (l.484, 119, aceita 0/negativo) e pedido mínimo (l.501).

10. Duplo clique cria/guarda duas vezes: AdminPanel.tsx:759-853 não tem estado `saving`; segundo insert com mesmo slug falha com erro SQL cru (unique) ou, se slug vazio (nome só símbolos, l.795), gera slug '' repetido. Correção: `saving` desativa botão; slug fallback `prod-<timestamp>`; tratar erro de slug duplicado (sufixo -2).

11. Erros crus do RPC: 'PRODUCT_IN_USE', 'FORBIDDEN', 'NOT_FOUND' mostrados tal qual (l.680, 722, 837, 128). Mapear para mensagens PT; em PRODUCT_IN_USE sugerir "desativar em vez de apagar". Staff não superadmin vê o toggle funcionar mas editar/apagar/guardar taxa falham.

12. Carrinho persistido com preços/produtos desatualizados: App.tsx:91-94, 313-324 e CartSheet.tsx:60-69. Item adicionado antes de o admin mudar preço ou desativar continua com preço antigo e é enviado; servidor não valida total. Correção: ao abrir o carrinho/antes de enviar, revalidar cada item contra `products` (preço atual, ativo) e remover/atualizar; idealmente validar no servidor.

13. Flash de produto inativo no arranque: App.tsx:65-71. Pizzas inativas não estão no guardado, caem em `d` (isActive: true) até o fetch terminar; se o fetch falhar (offline) ficam disponíveis. Correção: default `isActive: false` até confirmação, ou só mostrar após o fetch.

14. Nome: no cliente o fetch faz `toUpperCase` (App.tsx:171) mas o admin guarda o nome como digitado e sem trim (AdminPanel.tsx:782 vs 828); após criar mostra "Pizza x" e após reload "PIZZA X". Normalizar (trim + upper) em newProduct.name.

15. Guardar Operações: AdminPanel.tsx:108-134. Lê settings e reenvia tudo (read-modify-write; risco de sobrescrever edição concorrente); se só mudou o pedido mínimo e o utilizador não for superadmin, o RPC falha e o mínimo local nem é guardado (l.131-132 depois do RPC). Quando o mínimo passar para a base, enviar só o necessário.

## Menores / notas

16. Código de acesso: AdminPanel.tsx:96-104 `updateUser({password})` sem campo de confirmação nem validação além de >=6; pode falhar com "reauthentication needed"/"mesma password" conforme config do Auth. Adicionar campo de confirmar e mensagem PT para os erros comuns.
17. sort_order de novo produto = `products.length+1` (AdminPanel.tsx:831) mistura bebidas locais com pizzas da base; usar max(sort_order)+1 das pizzas.
18. Disponibilidade por tamanho existe na base (`product_sizes.is_available`) mas o painel só remove tamanho esvaziando o campo; tamanhos `price_to_confirm` (ex. Mada/Marisco pequeno) aparecem como vazios sem explicação.
19. Produtos só se carregam no mount: alterações do admin não chegam a clientes com a página aberta; sem realtime/refresh periódico.
20. Texto UI desatualizado: AdminPanel.tsx:506 e 583 dizem que o mínimo/som são locais (corrigir quando o item 2 for feito); caixa de aviso no Studio (l.92).
21. Pedido mínimo é comparado com total incluindo caixas e entrega (CartSheet.tsx:65-69) e o texto diz "para entrega" mas aplica-se também a levantamento (zona null). Definir regra (subtotal vs total; só entrega?).

## O que está correto
- Taxa da caixa: guardada via admin_update_settings e lida por todos no mount (App.tsx:143-144).
- Toggle de disponibilidade para ids numéricos persiste via admin_set_availability.
- Criar/editar pizza: admin_upsert_product preserva slug/ingredientes/categoria (incl. calzones) e marca tamanhos retirados como indisponíveis; novo id devolvido é usado.
- Preços base == constants para os 18 produtos (sem divergência hoje).
