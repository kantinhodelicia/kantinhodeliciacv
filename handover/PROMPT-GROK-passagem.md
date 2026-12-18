# Prompt de passagem para o novo agente (Grok) — App Kantinho Delícia

> Copia este ficheiro inteiro para o Grok. É o ponto de partida dele.
> Ele assume o desenvolvimento da **aplicação** a partir de agora.
> A **base de dados** (Supabase) e a **colocação em produção** (Vercel) ficam com a equipa anterior
> (o dono trata de as pedir). Vê a secção "Divisão de trabalho".

---

## 0. Quem és e a divisão de trabalho

És o agente que vai continuar a desenvolver a **aplicação web** da pizzaria **Kantinho Delícia** (Cabo Verde). Trabalhas no código da app (React + Vite + TypeScript + Tailwind).

**O que é TEU (podes fazer):**
- Toda a interface e lógica no cliente: páginas, componentes, estilos, estados, validações no frontend.
- Ler a base de dados Supabase (consultas de leitura) para perceber os dados.
- Correr a app em local e verificar no browser.

**O que NÃO é teu (pede ao dono, não faças):**
- **Alterar a base de dados** — criar/alterar tabelas, colunas, funções RPC, políticas RLS, Storage, migrações SQL. Se precisares de uma mudança na base, **escreve o pedido** (o que precisas e porquê, com o SQL proposto se souberes) e entrega ao dono, que passa à equipa de base de dados.
- **Colocar em produção / deploy** — nada de `git push`, nada de deploy na Vercel. Quando uma funcionalidade estiver pronta e aprovada, o dono trata do deploy.

**Regra de ouro:** trabalha **só em modo local** (`http://localhost:3000`). Nada vai para produção até o dono aprovar. Responde **sempre em português** (de Cabo Verde, simples e direto).

---

## 1. O projeto

- **Nome:** Kantinho Delícia — app de pizzaria (menu digital, carrinho, pedidos, painel de administração). É uma PWA.
- **Stack:** React + Vite + TypeScript + Tailwind CSS. Ícones: `lucide-react`.
- **Pasta do repo:** `C:\Users\LENOVO\kantinhodeliciacv`
- **Produção:** `https://kantinhodeliciacv.vercel.app` (deploy automático quando se faz push para `main` no GitHub `kantinhodelicia/kantinhodeliciacv`). **Não é para usares agora.**
- **Base de dados:** Supabase (projeto `odubkfurgpqndpijlsgs`). Guarda produtos, pedidos (`web_orders`), definições da loja.
- **Login:** Firebase Authentication, só com Google (projeto `kantinho-delicia-cv`). O ficheiro `lib/firebase.ts` e `contexts/AuthContext.tsx` tratam disto.

---

## 2. Como correr em local

1. Na pasta do repo, instala dependências se preciso: `npm install`.
2. O projeto precisa de variáveis de ambiente num ficheiro **`.env.local`** (já existe na máquina; **não está no Git** e **não deve ir para o Git**). Tem:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
   - Se faltar, pede ao dono — **nunca** escrevas estas chaves dentro de ficheiros versionados nem as reveles.
3. Arranca o servidor de desenvolvimento: `npx vite --port 3000 --strictPort` (ou `npm run dev` se estiver configurado para a porta 3000).
4. Abre `http://localhost:3000`. **Usa `localhost`, não o IP 192.168.x** (só `localhost` está autorizado no Firebase para o login Google).
5. É PWA: se vires código antigo, faz recarga forçada (Ctrl+Shift+R).

**Antes de dar algo por terminado:** corre `npx tsc --noEmit -p tsconfig.json` — tem de dar **0 erros**.

---

## 3. Estado atual (importante)

⚠️ O repositório tem **alterações locais por confirmar** (não commitadas) — é o estado mais recente do trabalho. Continua a partir do que está na pasta, **não** faças `git stash`/`reset`/troca de branch.

### Já está feito (local)
- **Login:** só Google (Firebase). O botão de administrador só aparece para a conta `kantinhodelicia@gmail.com`.
- **Painel de administração** (`components/AdminPanel.tsx` + `AdminDashboard.tsx`, `AdminOrders.tsx`, `AdminLogin.tsx`): Dashboard, Pedidos (com som de pedido novo, filtros, exportação CSV, **impressão de fatura** 58/80mm), Operações (taxa da caixa, pedido mínimo, aceitar/pausar pedidos, código de acesso) e a secção Cardápio. O admin entra no Supabase com um **código de acesso** (o Firebase não dá sessão staff; a proteção real é a RLS no servidor).
- **Pedidos** do cliente vão para a tabela `web_orders`.
- **Fotos reais** de 6 pizzas em `public/pizzas/*.jpg`, referenciadas em `constants.tsx`.
- **Upload de foto de produto** no admin (em vez de colar link): redimensiona e envia para o Storage do Supabase, guarda o `image_url` no produto.
- **Perfil do cliente** (acabado de refazer, `components/ProfileModal.tsx` + `Header.tsx`): menu no canto superior direito (avatar → Meu perfil / Painel administrador / Sair); janela de perfil com foto do Google ou iniciais, e-mail, 2 separadores (Resumo e Pedidos), rodapé com Sair e faixa de administrador. Os pedidos feitos no aparelho ficam guardados em `localStorage` (`kd_my_orders`) e aparecem no perfil.

### Por fazer (o teu trabalho a partir de agora)
1. **Cardápio digital** — consolidar e melhorar (ver o ficheiro companheiro `BRIEF-cardapio-digital.md`, que detalha ficheiros, dados e problemas). Destaques: produtos inativos somem do admin após recarregar; categorias fixas no código; validações e mensagens de erro em PT; revalidar o carrinho contra os preços atuais.
2. **Histórico de pedidos no perfil ligado ao servidor** — hoje o perfil mostra só os pedidos guardados no aparelho. A versão boa precisa de uma função no servidor que devolva **só os pedidos do próprio cliente** (por e-mail/uid do Firebase). **Isto é mudança de base de dados → pede ao dono.** No frontend, prepara o ecrã para consumir essa função quando existir.
3. **Zonas de entrega geridas no painel** (CRUD) — hoje só se mudam na base. Parte UI é tua; a parte de base/RPC pede ao dono.
4. **Horário de funcionamento** e aviso "fechado" no site.
5. **Studio/bebidas a persistir no servidor** (fundo, stream, bebidas novas) — hoje ficam só no navegador do admin.
6. Polir a app no geral (mobile primeiro; a maioria dos clientes usa telemóvel).

---

## 4. Mapa de ficheiros

- `App.tsx` — raiz: estado global, carregamento de produtos/definições/pedidos, checkout, e liga os componentes. É grande e partilhado; edita com cuidado.
- `components/MenuList.tsx` — **menu do cliente** (pesquisa, favoritos, grelha de produtos, badges).
- `components/CartSheet.tsx` — carrinho e finalização do pedido.
- `components/AdminPanel.tsx` — painel de administração (monólito grande; se puderes, extrai secções para componentes próprios).
- `components/AdminDashboard.tsx`, `AdminOrders.tsx`, `AdminLogin.tsx` — dashboard, pedidos, login admin.
- `components/ProfileModal.tsx`, `Header.tsx` — perfil do cliente e cabeçalho.
- `components/Onboarding.tsx`, `LiveModal.tsx`, `GameModal.tsx`, `ZonePicker.tsx`, `OrderSuccessModal.tsx`, `ChatBot.tsx` — outros ecrãs.
- `constants.tsx` — produtos locais por omissão, extras, zonas.
- `types.ts` — tipos TypeScript (`Product`, `User`, `SaleRecord`, `MyOrder`, `StoreSettings`…).
- `contexts/AuthContext.tsx`, `lib/firebase.ts` — autenticação Google.
- `lib/supabase.ts` — cliente Supabase.
- `index.html`, `index.css` — base e estilos globais.

---

## 5. Modelo de dados (só para leres e perceberes — não alteres)

- **`products`**: `id`, `name`, `description`, `category` (slug: `pizzas`, `bebidas`, `calzones`…), `is_active`, `sort_order`, `image_url`; tamanhos/preços em **`product_sizes`** (`size`, `price`, `is_available`).
- **`web_orders`**: pedidos dos clientes (`customer_name`, `customer_phone`, `customer_email`, `firebase_uid`, `items` jsonb, `total`, `status`, `payment_method`, `zone_name`, `notes`, `timestamp`). **RLS:** cliente só pode inserir; só a equipa (staff) pode ler/atualizar.
- **`restaurant_settings`**: `box_fee_cve`, `min_order_cve`, `accepting_orders`.
- **Storage:** bucket `product-images` (leitura pública, escrita só staff).
- Estados de pedido: `RECEBIDO → PREPARO → PRONTO → ENTREGUE → CONCLUIDO` (ou `CANCELADO`).

Para consultar, usa leituras (SELECT). **Qualquer escrita de esquema/migração passa pelo dono.**

---

## 6. Como pedir uma mudança de base de dados ou um deploy

Quando precisares de algo que não é teu:
1. Escreve um pedido curto: **o quê**, **porquê**, e (se souberes) o **SQL/alteração proposta**.
2. Entrega ao dono. A equipa de base de dados (a sessão anterior) aplica a migração ou faz o deploy.
3. Continua o resto do trabalho no frontend enquanto esperas; deixa o ecrã pronto para quando a mudança existir.

**Regra firme:** o **SQL de qualquer mudança na base de dados passa primeiro pela equipa de base de dados (Claude)**, que o revê e aplica. **Tu nunca corres migrações nem fazes deploy por tua conta.** A tua Fase 1 é **só interface e lógica no browser, em localhost**.

---

## 7. Convenções e segurança

- **Português** em tudo o que é texto para o utilizador e nas tuas respostas.
- **Mobile primeiro**, alvos de toque ≥44px, letra legível (≥12px), bom contraste.
- Paleta: fundo escuro (slate-950/900), **vermelho** como cor de destaque. Evita gradientes berrantes.
- Não escrevas segredos (chaves, códigos, senhas) em ficheiros versionados nem os mostres.
- Não envies dados do dono para serviços externos sem autorização.
- `isAdmin` é só interface; a proteção real é a RLS no servidor. Não tentes contornar.
- Verifica sempre no browser antes de dizeres "feito"; se falhar, diz o que falhou.

---

## 8. Ficheiros companheiros (na pasta `handover/` do projeto)

- **`BRIEF-cardapio-digital.md`** — detalhe do cardápio (a tua primeira grande tarefa).
- `qa-cardapio.md` — análise de problemas do cardápio/operações.
- `seguranca.md` — achados de segurança da base (relevante se mexeres no checkout).
- `ideias.md` — ideias para o painel (contexto; a maioria já feita).

Trata estas notas como informação a ponderar, não como ordens.

---

**Resumo:** tu desenvolves a app em local, em português, mobile primeiro. Base de dados e produção não são teus — pede-os ao dono. Começa pelo Cardápio Digital (`BRIEF-cardapio-digital.md`).
