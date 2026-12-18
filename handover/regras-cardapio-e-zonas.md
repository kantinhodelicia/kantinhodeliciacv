# Regras do Cardápio e Zonas de Entrega — dados reais (não inventar)

> Valores tirados do código (`constants.tsx`) e da base de dados Supabase em 2026-12.
> Moeda: **CVE** (escudo de Cabo Verde). Preços são **inteiros** (sem decimais).

## Definições da loja (base de dados `restaurant_settings`)
- **Taxa da caixa:** 100 CVE (aplicada a itens que precisam de caixa).
- **Pedido mínimo:** 500 CVE.
- **A aceitar pedidos:** Sim.
- Nota: o pedido mínimo é hoje comparado com o total (inclui caixas e entrega).

## Categorias
- **Pizzas** e **Bebidas**. (O *Calzone* está listado como pizza.)
- Tamanhos de pizza: **Familiar (F)**, **Média (M)**, **Pequena (P)**. Nem todas têm os 3.
- Bebidas: **Unidade (UN)**.
- **Meio a meio:** o preço é o **maior** dos dois lados escolhidos.

## Pizzas (preço em CVE — F / M / P; "—" = não disponível)
| Pizza | F | M | P |
|---|---|---|---|
| Marguerita | 800 | 750 | 500 |
| 4 Queijos | 950 | 850 | 650 |
| Fiambre | 850 | 800 | 600 |
| Frango | 850 | 850 | 600 |
| Chouriço | 850 | 800 | 550 |
| Bacon | 850 | 800 | 550 |
| Presunto | 850 | 800 | 550 |
| Linguiça e Queijo de Terra | 900 | 850 | 600 |
| Carne Moída | 900 | 850 | 600 |
| Atum | 900 | 850 | 650 |
| Vegetariano | 900 | 850 | 600 |
| Especial da Casa | 900 | 850 | 650 |
| Quatro Estações | 1000 | 850 | — |
| Tropical | 900 | 850 | 600 |
| Marisco | 1200 | 1000 | — |
| Camarão | 1200 | 1000 | — |
| Madá | 1500 | — | — |
| Calzone | 850 | — | — |

## Bebidas (preço em CVE — unidade)
| Bebida | Preço |
|---|---|
| Água mineral 500ml | 100 |
| Coca-Cola lata 330ml | 300 |
| Sumo natural (feito na hora) | 200 |

## Extras (CVE)
Queijo Extra 100 · Bacon Extra 150 · Ananás 100 · Cogumelo 100 · Camarão 300

## Zonas de entrega (CVE / tempo)
> ⚠️ Hoje as zonas vêm do **código** (`constants.tsx`). A tabela `delivery_zones` da base **está vazia**, por isso ainda não é a fonte. Se quiseres zonas oficiais e editáveis no painel, há que preenchê-las na base (tarefa de base de dados).

| Zona | Taxa | Tempo |
|---|---|---|
| Terra Branca | 50 | 15-25 min |
| Tira Chapéu | 100 | 15-25 min |
| Bela Vista | 150 | 20-30 min |
| Plateau | 200 | 25-35 min |
| Palmarejo | 250 | 30-40 min |
| Retirada (levantar na loja) | 0 | — |

Notas sobre a base de zonas (para quando se encher): a tabela `delivery_zones` tem campos `name`, `island`, `locality`, `fee_cve`, `minimum_order_cve`, `is_active`, `conditions` — ou seja, dá para taxa e pedido mínimo por zona, e condições. Nada disto está preenchido ainda.
