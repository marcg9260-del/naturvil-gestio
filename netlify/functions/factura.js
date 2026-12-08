const ODOO_URL = 'https://naturvil.odoo.com';
const API_KEY = '2806956948a18b1b6b34c83c7608c3560d105743';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

exports.handler = async function(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: 'ok' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Method not allowed' })
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');

    // Step 1: authenticate
    const authRes = await fetch(`${ODOO_URL}/web/session/authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'call',
        id: 1,
        params: { db: 'naturvil', login: 'marcgarvil@hotmail.com', password: API_KEY }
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

    // Step 2: create invoice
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

    return {
      statusCode: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: true, invoice_id: createData.result })
    };

  } catch (err) {
    return {
      statusCode: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: false, error: err.message })
    };
  }
};
