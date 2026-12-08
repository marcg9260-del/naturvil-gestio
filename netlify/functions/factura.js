export default async (req, context) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      }
    });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
    });
  }

  const API_KEY = '2806956948a18b1b6b34c83c7608c3560d105743';
  const ODOO_URL = 'https://naturvil.odoo.com';

  try {
    const body = await req.json();

    // Step 1: authenticate
    const authRes = await fetch(`${ODOO_URL}/web/session/authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'call',
        id: 1,
        params: {
          db: 'naturvil',
          login: 'marcgarvil@hotmail.com',
          password: API_KEY
        }
      })
    });

    const setCookie = authRes.headers.get('set-cookie');
    const authData = await authRes.json();

    if (!authData.result || !authData.result.uid) {
      throw new Error('Auth fallida: ' + JSON.stringify(authData.error));
    }

    let sessionCookie = '';
    if (setCookie) {
      const match = setCookie.match(/session_id=([^;]+)/);
      if (match) sessionCookie = `session_id=${match[1]}`;
    }

    const headers = {
      'Content-Type': 'application/json',
      ...(sessionCookie ? { Cookie: sessionCookie } : {})
    };

    // Step 2: create invoice header
    const createRes = await fetch(`${ODOO_URL}/web/dataset/call_kw`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'call',
        id: 2,
        params: {
          model: 'account.move',
          method: 'create',
          args: [{
            move_type: 'out_invoice',
            partner_id: body.partner_id,
            invoice_date: body.invoice_date || new Date().toISOString().split('T')[0],
            narration: body.notes || '',
            invoice_line_ids: (body.lines || []).map(line => [0, 0, {
              name: line.concept || line.name || '',
              quantity: parseFloat(line.quantity) || 1,
              price_unit: parseFloat(line.price) || 0,
              product_id: line.product_id || false,
            }])
          }],
          kwargs: { context: { allowed_company_ids: [1] } }
        }
      })
    });

    const createData = await createRes.json();

    if (createData.error) {
      throw new Error(createData.error.data?.message || createData.error.message);
    }

    const invoiceId = createData.result;

    return new Response(JSON.stringify({ ok: true, invoice_id: invoiceId }), {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json'
      }
    });

  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err.message }), {
      status: 500,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json'
      }
    });
  }
};

export const config = { path: '/api/factura' };
