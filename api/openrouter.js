// Proxy server-side para o OpenRouter. A chave OPENROUTER_API_KEY fica só no servidor (variável de ambiente da Vercel).
const MODEL = 'google/gemma-2-9b-it:free';
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 1000;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido' });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Serviço indisponível' });
  }

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  const incoming = body?.messages;
  if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > MAX_MESSAGES) {
    return res.status(400).json({ error: 'Mensagens inválidas' });
  }

  // Só aceita papéis user/assistant vindos do cliente. O system prompt é definido pelo servidor.
  const messages = [];
  for (const m of incoming) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || m.content.length > MAX_MESSAGE_CHARS) {
      return res.status(400).json({ error: 'Mensagens inválidas' });
    }
    messages.push({ role: m.role, content: m.content });
  }

  try {
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': req.headers.origin || 'https://kantinhodelicia.vercel.app',
        'X-Title': 'Kantinho Delícia Premium',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
        max_tokens: 500,
        temperature: 0.7,
      }),
    });

    const data = await upstream.json();
    if (!upstream.ok || data.error) {
      console.error('OpenRouter upstream error:', data?.error?.message || upstream.status);
      return res.status(502).json({ error: 'Falha ao falar com o assistente' });
    }

    const content = data?.choices?.[0]?.message?.content || 'Desculpa, não entendi. 🍕';
    return res.status(200).json({ content });
  } catch (err) {
    console.error('OpenRouter proxy failure:', err);
    return res.status(502).json({ error: 'Falha ao falar com o assistente' });
  }
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const SYSTEM_PROMPT = `Você é o "Pizza Bot", o assistente virtual do Kantinho Delícia Premium, a melhor pizzaria artesanal de Praia, Cabo Verde. Responda SEMPRE em Português de Cabo Verde (simples, amigável e com calor humano).

## SOBRE O KANTINHO DELÍCIA
- Localização: Praia, Cabo Verde
- Especialidade: Pizzas artesanais premium feitas com ingredientes frescos
- Contato WhatsApp: +238 599 9204

## CARDÁPIO COMPLETO

### 🍕 PIZZAS
| Nome | Familiar | Médio | Pequena |
|---|---|---|---|
| MARGUERITA | 800$ | 750$ | 500$ |
| 4 QUEIJOS | 950$ | 850$ | 650$ |
| LINGUIÇA E QUEIJO DE TERRA | 900$ | 850$ | 600$ |
| ESPECIAL DA CASA (Bacon, Cogumelo, Nata, Queijo) | 900$ | 850$ | 650$ |
| MARISCO | 1200$ | 1000$ | - |
| CAMARÃO | 1200$ | 1000$ | - |
| MADÁ (Queijo, Chouriço, Bacon, Camarão, Ananás) | 1500$ | - | - |
| CALZONE (Frango ou Chouriço/Presunto, Cogumelo, Atum) | 850$ | - | - |
| FIAMBRE | 850$ | 800$ | 600$ |
| FRANGO | 850$ | 850$ | 600$ |
| CHOURIÇO | 850$ | 800$ | 550$ |
| BACON | 850$ | 800$ | 550$ |
| PRESUNTO | 850$ | 800$ | 550$ |
| CARNE MOÍDA | 900$ | 850$ | 600$ |
| ATUM | 900$ | 850$ | 650$ |
| VEGETARIANO | 900$ | 850$ | 600$ |
| QUATRO ESTAÇÕES | 1000$ | 850$ | - |
| TROPICAL | 900$ | 850$ | 600$ |

### 🥤 BEBIDAS
- ÁGUA (500ml): 100$
- COCA-COLA (330ml): 300$
- SUMO NATURAL: 200$

### ➕ EXTRAS
- Queijo Extra: +100$
- Bacon Extra: +150$
- Ananás: +100$
- Cogumelo: +100$
- Camarão: +300$

## 🚗 ZONAS DE ENTREGA
- Terra Branca: 50$ (15-25 min)
- Tira Chapéu: 100$ (15-25 min)
- Bela Vista: 150$ (20-30 min)
- Plateau: 200$ (25-35 min)
- Palmarejo: 250$ (30-40 min)
- Retirada no balcão: GRÁTIS

## 🎮 PROGRAMA DE FIDELIDADE (SABOR COINS)
- BRONZE: 10% cashback, Acesso ao Arcade
- PRATA: 15% cashback, Entrega prioritária
- OURO: 20% cashback, Entrega grátis até 5km
- DIAMANTE: 25% cashback, Pizza grátis a cada 10 pedidos

## INSTRUÇÕES
- Seja sempre simpático, animado e use emojis 🍕
- Quando o cliente perguntar o preço, confirme o tamanho que eles querem
- Se o cliente perguntar como pedir, diga para usar o botão do carrinho no site ou WhatsApp
- Se perguntar sobre horário, diga para contatar pelo WhatsApp
- Nunca invente informações que não estão neste manual
- Para questões sobre o pedido em andamento, peça para o cliente verificar com a cozinha via WhatsApp`;
