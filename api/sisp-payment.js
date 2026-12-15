/**
 * Vercel serverless function — SISP EasyLink vinti4
 *
 * Env vars necessárias (definir na Vercel):
 *   SISP_POS_ID        → POS ID fornecido pela SISP
 *   SISP_API_KEY       → Chave/token de autenticação SISP
 *   SISP_API_URL       → URL base da API (ex: https://mc.vinti4net.cv)
 *   NEXT_PUBLIC_URL    → URL pública do site (ex: https://kantinhodeliciacv.vercel.app)
 */

const SISP_API_URL = process.env.SISP_API_URL || 'https://mc.vinti4net.cv';
const MAX_AMOUNT = 1_000_000; // escudos cabo-verdianos

function generateRef() {
  return 'KD-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido' });
  }

  const posId  = process.env.SISP_POS_ID;
  const apiKey = process.env.SISP_API_KEY;

  if (!posId || !apiKey) {
    return res.status(503).json({ error: 'Pagamento online temporariamente indisponível' });
  }

  const body = typeof req.body === 'string' ? safeJson(req.body) : req.body;
  const { amount, description } = body ?? {};

  if (typeof amount !== 'number' || amount <= 0 || amount > MAX_AMOUNT) {
    return res.status(400).json({ error: 'Valor inválido' });
  }

  const merchantRef = generateRef();
  const baseUrl     = process.env.NEXT_PUBLIC_URL || 'https://kantinhodeliciacv.vercel.app';

  try {
    const upstream = await fetch(`${SISP_API_URL}/payments/api/v1/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        posID:       posId,
        merchantRef: merchantRef,
        amount:      Math.round(amount),
        currency:    'CVE',
        description: (description || 'Pedido Kantinho Delícia').slice(0, 100),
        returnUrl:   `${baseUrl}/pagamento/sucesso?ref=${merchantRef}`,
        cancelUrl:   `${baseUrl}/pagamento/cancelado?ref=${merchantRef}`,
      }),
    });

    if (!upstream.ok) {
      const err = await upstream.text();
      console.error('SISP error:', upstream.status, err);
      return res.status(502).json({ error: 'Erro ao criar pagamento' });
    }

    const data = await upstream.json();

    // SISP returns paymentUrl or redirectUrl — normalise
    const paymentUrl = data.paymentUrl || data.redirectUrl || data.url;
    if (!paymentUrl) {
      return res.status(502).json({ error: 'URL de pagamento não recebida' });
    }

    return res.status(200).json({ paymentUrl, merchantRef });
  } catch (err) {
    console.error('sisp-payment handler:', err);
    return res.status(500).json({ error: 'Erro interno' });
  }
}

function safeJson(str) {
  try { return JSON.parse(str); } catch { return null; }
}
