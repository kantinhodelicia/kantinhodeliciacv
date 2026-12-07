// Proxy server-side para o Gemini. A chave GEMINI_API_KEY fica só no servidor (variável de ambiente da Vercel).
const MODEL = 'gemini-3-flash-preview';
const MAX_MESSAGE_CHARS = 1000;
const SYSTEM_INSTRUCTION = 'Você é o Chef da Kantinho Delícia. Carismático e amigável. Mantenha a resposta curta.';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Serviço indisponível' });
  }

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  const message = body?.message;
  if (typeof message !== 'string' || !message.trim() || message.length > MAX_MESSAGE_CHARS) {
    return res.status(400).json({ error: 'Mensagem inválida' });
  }

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents: [{
            role: 'user',
            parts: [{ text: `O usuário disse: "${message}". Responda como o Chef de Cozinha da Kantinho Delícia.` }],
          }],
        }),
      }
    );

    const data = await upstream.json();
    if (!upstream.ok) {
      console.error('Gemini upstream error:', data?.error?.message || upstream.status);
      return res.status(502).json({ error: 'Falha ao falar com o Chef' });
    }

    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    return res.status(200).json({ text });
  } catch (err) {
    console.error('Gemini proxy failure:', err);
    return res.status(502).json({ error: 'Falha ao falar com o Chef' });
  }
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
