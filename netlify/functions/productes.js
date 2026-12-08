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

  const API_KEY = '2806956948a18b1b6b34c83c7608c3560d105743';
  const ODOO_URL = 'https://naturvil.odoo.com';

  try {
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

    // Step 2: get products
    const dataRes = await fetch(`${ODOO_URL}/web/dataset/call_kw`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sessionCookie ? { Cookie: sessionCookie } : {})
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'call',
        id: 2,
        params: {
          model: 'product.product',
          method: 'search_read',
          args: [[['sale_ok', '=', true], ['active', '=', true]]],
          kwargs: {
            fields: ['id', 'name', 'list_price', 'uom_id'],
            limit: 300,
            context: { allowed_company_ids: [1] }
          }
        }
      })
    });

    const data = await dataRes.json();

    if (data.error) {
      throw new Error(data.error.data?.message || data.error.message);
    }

    return new Response(JSON.stringify({ ok: true, productes: data.result || [] }), {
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

export const config = { path: '/api/productes' };
