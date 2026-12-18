# Ideias para o painel admin - Kantinho Delícia (ordenadas por valor/esforço)

## Estado atual (achados da leitura)
- `loadOrders` (App.tsx:119) só corre ao abrir o painel: NÃO há atualização automática nem aviso de pedido novo. Hoje o dono tem de recarregar para ver pedidos.
- `handleOrderStatus` (AdminPanel.tsx:136) só grava `status`; não há registo de quando mudou, logo não dá para medir tempo de preparo.
- `onUpdateZones` existe nas props mas o painel não tem UI para zonas; `minOrder` e Studio ficam só em localStorage (não chegam aos clientes).
- Não há filtro por data, exportação, impressão, nem "loja fechada/pausar pedidos".
- Dashboard (AdminDashboard.tsx) já tem períodos Hoje/7d/30d, top produtos, ticket médio.

## Lista (1 = fazer primeiro)

1. Alerta sonoro + título/notificação de pedido novo (valor: muito alto, esforço: S)
   - Dono não perde pedidos; é o maior risco hoje. Comparar IDs de pedidos RECEBIDO entre atualizações, tocar som (Audio/Web Audio, com botão "ativar som" por causa do autoplay), piscar título da aba e badge no menu "Pedidos".
   - Ficheiros: components/AdminPanel.tsx (hook + badge no menu), components/AdminOrders.tsx (destacar pedido novo), novo hooks/useNewOrderAlert.ts.

2. Atualização automática de pedidos (polling 15-20 s ou Supabase Realtime) (valor: muito alto, esforço: S)
   - Pré-requisito do item 1. Polling simples com `loadOrders` enquanto o painel está aberto; Realtime em `web_orders` (INSERT/UPDATE) como melhoria. Atenção: `loadOrders` ignora resposta vazia (`ords.length > 0`) - corrigir para refletir lista vazia.
   - Ficheiros: App.tsx (loadOrders, passar `onRefresh` ao painel), AdminPanel.tsx; Realtime exige publicar a tabela (ação de DB, fora do âmbito de leitura).

3. Pausar/abrir loja (interruptor "Aceitar pedidos") + mensagem (valor: alto, esforço: S-M)
   - Para dias de forno cheio ou sem ingredientes. Guardar em `restaurant_settings` (coluna nova, ex. `orders_paused`, `pause_message`) via `admin_update_settings`; o checkout em App.tsx/CartSheet.tsx bloqueia e mostra a mensagem.
   - Ficheiros: AdminPanel.tsx (secção Operações), App.tsx (leitura + bloqueio no finalizeOrder), components/CartSheet.tsx, types.ts (StoreSettings). Requer migração SQL + RPC atualizado (e RLS/trigger no servidor para não depender só do cliente).

4. Impressão de talão/comanda (valor: alto, esforço: S)
   - Botão "Imprimir" por pedido: janela com CSS `@media print`, largura 58/80 mm, nº pedido, itens, extras, notas, zona, telefone, total. Sem dependências.
   - Ficheiros: components/AdminOrders.tsx (botão), novo components/OrderTicket.tsx (ou util printTicket.ts).

5. Filtros por data + pesquisa no histórico (valor: alto, esforço: S)
   - Em "Finalizados": Hoje/Ontem/7d/Mês/intervalo personalizado + filtro por pagamento e por zona; total e contagem do filtro. Hoje o histórico mostra tudo misturado e sem limite.
   - Ficheiros: components/AdminOrders.tsx (estado e filtros), possível util src/dateRange.ts partilhado com o Dashboard.

6. Exportar relatório CSV (vendas do período) (valor: alto, esforço: S)
   - Para contabilidade/fecho de mês: data, nº, cliente, telefone, zona, pagamento, itens, total, estado. CSV com BOM UTF-8 (abre bem no Excel), via Blob. Respeitar o filtro de datas do item 5.
   - Ficheiros: AdminOrders.tsx e/ou AdminDashboard.tsx (botão), novo utils/exportCsv.ts.

7. Fecho de caixa do dia (resumo imprimível) (valor: alto, esforço: S)
   - Total por forma de pagamento (Dinheiro/Cartão/Vinti4/USDT), nº pedidos, cancelados, taxas de entrega; útil porque o dono recebe dinheiro na entrega. Reaproveita a lógica do dashboard + impressão do item 4.
   - Ficheiros: AdminDashboard.tsx (novo cartão "Fecho do dia"), util de impressão.

8. Tempo médio de preparo e de entrega + alerta de atraso configurável (valor: médio-alto, esforço: M)
   - Precisa registar quando cada estado mudou: coluna jsonb `status_log` (ou colunas `preparing_at`, `ready_at`, `delivered_at`) em `web_orders`, preenchida no `handleOrderStatus` (ou trigger). Depois: KPI no dashboard e destaque de atraso em AdminOrders (hoje fixo em 15 min e só para RECEBIDO; tornar configurável e cobrir PREPARO).
   - Ficheiros: AdminPanel.tsx (handleOrderStatus), AdminOrders.tsx (late), AdminDashboard.tsx (KPI), App.tsx (mapear campos), types.ts (SaleRecord). Requer migração SQL.

9. Gestão de zonas de entrega no painel (valor: médio-alto, esforço: M)
   - CRUD de zona (nome, taxa, prazo, ativa) na aba Operações; hoje `onUpdateZones` não tem UI e as zonas só se mudam na base. Via RPC admin (a confirmar se existe `admin_upsert_zone`; senão criar) sobre `delivery_zones`.
   - Ficheiros: AdminPanel.tsx (nova secção; ideal extrair components/AdminZones.tsx), App.tsx (recarregar zonas), types.ts.

10. Horário de funcionamento + aviso "fechado" no site (valor: médio-alto, esforço: M)
    - Horário por dia da semana (e pausa de almoço) em `restaurant_settings`; fora do horário o site avisa e bloqueia/aceita "agendar". Combina com o item 3 (o pausar manual tem prioridade). Fuso Cabo Verde (UTC-1) tratado explicitamente.
    - Ficheiros: AdminPanel.tsx (Operações), App.tsx, CartSheet.tsx, types.ts; migração SQL.

11. Persistir "pedido mínimo" e dados do Studio no servidor (valor: médio, esforço: S-M)
    - Hoje `minOrder` e Studio só ficam no navegador do admin (avisos no toast); o cliente não vê a mudança. Gravar em `restaurant_settings` (coluna `min_order_cve`) e ler no arranque como já é feito com `box_fee_cve`.
    - Ficheiros: AdminPanel.tsx (handleSaveOperations), App.tsx (fetchSupabaseData ~linha 143), types.ts; migração SQL.

12. Ações rápidas de pedido: WhatsApp com mensagem pronta por estado + cancelamento com motivo (valor: médio, esforço: S)
    - Botões "Avisar: pedido a caminho / pronto / lamentamos, cancelado" que abrem `wa.me` com texto preenchido (já existe link wa.me no cartão). Cancelamento pede motivo, guardado em `notes`/coluna. Reduz chamadas e conflitos.
    - Ficheiros: components/AdminOrders.tsx; opcionalmente AdminPanel.tsx (handleOrderStatus) para guardar o motivo.

## Ordem de execução sugerida
Fase 1 (hoje, sem alterar a base): 2 -> 1 -> 4 -> 5 -> 6 -> 7 -> 12.
Fase 2 (precisam de migração SQL, o dono/DBA aprova): 3 -> 11 -> 8 -> 9 -> 10.

## Riscos a ter em conta
- AdminPanel.tsx é um monólito de 933 linhas: extrair as novas secções para componentes próprios evita conflitos entre agentes a editar o mesmo ficheiro.
- Itens 3, 8, 10, 11 mexem no esquema/RPCs Supabase: só com migração aprovada; cliente sozinho não basta (validar também no servidor).
- Som no navegador exige um clique prévio do utilizador (política de autoplay): incluir botão "Ativar som".
