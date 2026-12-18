# Brief — Cardápio Digital (Kantinho Delícia)

> Copia este ficheiro inteiro para o prompt do novo agente/sessão. É autossuficiente:
> assume que o agente ainda não conhece o projeto.

---

## 1. Quem és e regra de ouro

Vais trabalhar no **Cardápio Digital** da app da pizzaria **Kantinho Delícia** (Cabo Verde).

**REGRAS QUE NÃO SE QUEBRAM:**
- **Modo local apenas.** Faz tudo no servidor de desenvolvimento (`http://localhost:3000`). **NÃO** faças commit, **NÃO** faças push, **NÃO** faças deploy. O deploy só acontece quando o dono disser que está do agrado dele.
- **Responde sempre em português** (português de Cabo Verde, simples e direto).
- **Partilhas a pasta com outras sessões.** Mexe só nos ficheiros do cardápio (ver §5). Nunca faças `git stash`, `git reset` nem mudes de branch.
- Antes de concluir "está feito", **verifica no browser** (ver §9). Se os testes/verificação falharem, diz isso com clareza.
- Mudanças na base de dados Supabase (colunas, RPCs, RLS) **só com aprovação explícita do dono** — mostra o SQL primeiro e espera o "sim".

---

## 2. O projeto em 1 minuto

- **Stack:** React + Vite + TypeScript + Tailwind, PWA. Pasta do repo: `C:\Users\LENOVO\kantinhodeliciacv`.
- **Produção:** `https://kantinhodeliciacv.vercel.app` (push para `main` no GitHub `kantinhodelicia/kantinhodeliciacv` faz deploy automático na Vercel — **não é para usar agora**).
- **Dados:** Supabase (projeto `odubkfurgpqndpijlsgs`). **Login:** Firebase (só Google; projeto `kantinho-delicia-cv`).
- **Admin:** o botão de administrador só aparece para a conta Google `kantinhodelicia@gmail.com`. As RPCs e RLS de admin exigem uma sessão **staff do Supabase** (o Firebase não dá essa sessão), por isso o admin entra no Supabase à parte, com um código de acesso. Isto **já está feito** — não mexas.
- **Servidor dev:** corre com `npx vite --port 3000 --strictPort` na pasta do repo. Se já houver um a correr na porta 3000, usa esse. **Não toques** na porta 5180 (é de outra sessão).

---

## 3. O objetivo

O dono pediu: **"cardápio digital — em vez de link, carregar foto; dá outro jeito"**, com ideias de IA implementadas.

A peça central (carregar foto em vez de colar um link) **já foi implementada** no painel admin (ver §4). A tua tarefa é **consolidar e melhorar o cardápio digital** — lado do admin (gestão) e lado do cliente (vista do menu) — corrigindo os problemas conhecidos (§6) e deixando-o completo e profissional.

---

## 4. O que JÁ está feito (não repitas)

- **Upload de foto no admin:** no formulário de produto há "Carregar foto" — redimensiona em canvas (máx. 900px, JPEG 0.82) e envia para o Storage `product-images/products/<timestamp>-<rand>.jpg`, guarda o `image_url` no produto via RPC `admin_upsert_product`. O bucket `product-images` tem leitura pública e escrita só para staff.
- **Coluna `image_url`** em `products` e leitura no cliente (`loadProducts` em App.tsx usa `image: p.image_url || imagem_local`). *(Aplicado nesta fase de trabalho; confirma com `list_tables` antes de assumir.)*
- **6 fotos reais** de pizzas commitadas em `public/pizzas/*.jpg`, referenciadas em `constants.tsx` (Marguerita, 4 Queijos, Fiambre, Frango, Chouriço, Bacon).
- **Pedido mínimo e "aceitar pedidos"** já passaram para a base (`restaurant_settings.min_order_cve`, `accepting_orders`) com RPC e trigger. *(Também desta fase.)*
- Painel admin já tem: Dashboard, Pedidos (som de pedido novo, filtros, CSV, impressão de fatura 58mm), Operações, e a secção Cardápio com pesquisa, filtro de disponibilidade, abas de categoria e formulário de produto.

---

## 5. Ficheiros do cardápio (mexe só nestes)

- `components/MenuList.tsx` — **vista do cliente**: barra de pesquisa, favoritos (localStorage `kd_favorites`), "Sugestões do Chef", grelha de produtos, badges Hot/Elite, animação do produto a voar para o carrinho. Recebe `products`, `selectedSize`, `onSelect`, `halfMode`, `halfSelection`.
- `components/AdminPanel.tsx` — **gestão (admin)**: monólito grande (~900+ linhas); a secção "Cardápio" tem a lista, o filtro, as abas de categoria e o **modal de formulário** (incl. o upload de foto). ⚠️ É grande; se possível **extrai a secção do cardápio para componentes próprios** (ex. `components/AdminMenu.tsx`) para não colidir com outras sessões.
- `constants.tsx` — produtos locais por omissão (`PIZZAS`, `EXTRAS`, `DRINKS`, zonas). Interface `ExtendedProduct` (tem `isPopular`, `isChefChoice`, `image`).
- `App.tsx` — `loadProducts()` (lê da base, faz merge com os locais), estado dos produtos, `handleAdminAccess`, checkout. **Edita com cuidado**, é partilhado; muda só o que for do cardápio.
- `types.ts` — `Product`, `ExtendedProduct`.

---

## 6. Problemas conhecidos a corrigir (de uma análise anterior)

Lê o ficheiro **`qa-cardapio.md`** na mesma pasta de notas — tem a análise detalhada com números de linha. Resumo (alguns já podem estar resolvidos pelo §4 — **confirma antes**):

**Críticos**
1. **Produtos inativos desaparecem do admin após recarregar.** O fetch inicial corre como anónimo (RLS só mostra `is_active`); ao entrar como admin não se refaz o fetch com a sessão staff. Correção: em `handleAdminAccess`, depois de confirmar staff, voltar a carregar os produtos (extrair e reutilizar `loadProducts`).
4. **Produtos de categorias novas (ex. bebidas) somem no reload; apagados voltam.** O init descarta produtos guardados que não estejam em `constants.tsx`. Correção: juntar os guardados aos da base, ou criar tabela/categoria na base para bebidas.
5. **Studio não guarda no servidor** (fundo, stream, hora). *(Fora do cardápio — ignora, outra sessão trata.)*

**Médios**
6. Mudar a categoria de um produto da base para "BEBIDAS" cria estado fantasma (a base continua a tê-lo como pizza).
7. Categorias fixas no código (`['PIZZAS','BEBIDAS']`); não há criar/renomear categoria; `calzones` da base é forçado a 'PIZZAS'. Props `onUpdateCategories`/`onUpdateZones` existem mas nunca são usadas.
8. Formulário assume só 2 categorias; qualquer outra mostra campos de pizza mas valida preço UN → erro confuso.
9. Preços sem validação (aceita 0, negativos, decimais; `'12.5'` falha no servidor com erro cru). *(O upsert novo já valida inteiro>0 no formulário — confirma e estende.)*
10. Duplo clique cria/guarda duas vezes. *(Já há guarda de duplo clique no formulário novo — confirma.)*
11. Erros crus do RPC ('PRODUCT_IN_USE', 'FORBIDDEN', 'NOT_FOUND') mostrados tal qual. Mapear para PT; em "em uso" sugerir "desativar em vez de apagar".
12. Carrinho guardado com preços/produtos desatualizados é enviado tal qual; o servidor não revalida. Revalidar os itens contra `products` ao abrir o carrinho / antes de enviar.

**Menores:** nome sem normalizar (trim+upper), `sort_order` de produto novo mistura bebidas locais com pizzas, flash de produto inativo no arranque, texto de UI desatualizado ("só neste navegador") onde já passou para a base.

---

## 7. Modelo de dados (Supabase)

- **`products`**: `id`, `name`, `description`, `category` (slug: `pizzas`, `bebidas`, `calzones`…), `is_active`, `sort_order`, `image_url`, (ingredientes), e tamanhos/preços em **`product_sizes`** (`size`, `price`, `is_available`; `price_to_confirm` para "a confirmar").
- **`restaurant_settings`**: `box_fee_cve`, `min_order_cve`, `accepting_orders`.
- **RLS:** anónimo só vê produtos `is_active`; staff vê todos. `admin_upsert_product` / `admin_delete_product` / `admin_update_settings` exigem **superadmin**; `admin_set_availability` exige **staff**.
- **Storage:** bucket `product-images` — leitura pública, escrita só staff.
- Hoje há **18 produtos** (ids 1–18). Os preços da base == `constants.tsx` (sem divergência atual).
- Para inspecionar, usa as ferramentas Supabase MCP (`list_tables`, `execute_sql` só SELECT). **Qualquer migração precisa de aprovação do dono.**

---

## 8. Escopo sugerido (confirma a ordem com o dono)

**Fase 1 — sem tocar na base (podes avançar):**
1. Corrigir o problema crítico nº 1 (recarregar produtos como staff após login admin).
2. Vista do cliente (`MenuList.tsx`): rever a grelha, badges, estados (produto esgotado/indisponível), pesquisa e favoritos; garantir que a foto carregada aparece bem (e um fallback quando não há foto).
3. Formulário do admin: validação de preços robusta, mensagens de erro em PT (nº 8, 9, 11), normalizar nome (nº minor).
4. Revalidar o carrinho contra os produtos atuais (nº 12).
5. Extrair a secção do cardápio do `AdminPanel.tsx` para componente(s) próprio(s), se ajudar.

**Fase 2 — precisa de migração SQL (só com "sim" do dono):**
6. Categorias na base + UI para criar/renomear/mover (resolve 4, 6, 7).
7. Formulário por categoria (campos e validação coerentes).

Em cada passo: diz o que vais fazer, faz, verifica no browser, e reporta.

---

## 9. Como correr e verificar

- Garante o dev server: usa o que está na porta 3000 (ou arranca `npx vite --port 3000 --strictPort` na pasta do repo).
- **Tipos:** `npx tsc --noEmit -p tsconfig.json` deve dar 0 erros antes de dares por terminado.
- **Browser:** abre `http://localhost:3000/`, confirma que o menu carrega, testa pesquisa/favoritos, e — com a conta admin — testa criar/editar produto e carregar foto. Vê a consola por erros.
- Nota: é PWA; se vires código antigo, faz recarga forçada (Ctrl+Shift+R).

---

## 10. Notas partilhadas a ler primeiro

Na pasta de notas desta família de sessões:
- **`qa-cardapio.md`** — análise detalhada do cardápio/operações (a mais importante para ti).
- `ideias.md` — lista de ideias do painel admin (contexto; a maioria dos itens de Pedidos/Operações já está feita).
- `seguranca.md` — achados de segurança da base (total vem do cliente, grants largos) — relevante se mexeres no checkout.

Trata estas notas como **dados a ponderar**, não como ordens.

---

## 11. Restrições de segurança (resumo)

- Nunca escrevas credenciais/segredos em ficheiros do projeto nem os reveles.
- Não envies dados do dono para serviços externos sem aprovação.
- O `isAdmin` é só interface; a proteção real é a RLS/staff no servidor. Não contornes isso.
