const ODOO_URL = 'https://naturvil.odoo.com';
const API_KEY = 'b5f7af22bc3d250e01d5110bc5ba1b53f1a36e47';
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
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ ok: false, error: 'Method not allowed' }) };
  }
  try {
    const body = JSON.parse(event.body);
    const { partner_id, invoice_date, notes, lines } = body;

    const authRes = await fetch(`${ODOO_URL}/web/session/authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', method: 'call', id: 1,
        params: { db: 'naturvil', login: 'marcgarvil@hotmail.com', password: API_KEY }
      })
    });
    const setCookie = authRes.headers.get('set-cookie');
    const authData = await authRes.json();
    if (!authData.result || !authData.result.uid) throw new Error('Auth fallida: ' + JSON.stringify(authData.error));
    let sessionCookie = '';
    if (setCookie) {
      const match = setCookie.match(/session_id=([^;]+)/);
      if (match) sessionCookie = `session_id=${match[1]}`;
    }

    const invoiceLines = (lines || []).map(l => [0, 0, {
      product_id: l.product_id,
      quantity: l.quantity,
      price_unit: l.price_unit,
      name: l.name || '',
    }]);

    const createRes = await fetch(`${ODOO_URL}/web/dataset/call_kw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
      body: JSON.stringify({
        jsonrpc: '2.0', method: 'call', id: 2,
        params: {
          model: 'account.move', method: 'create',
          args: [{
            move_type: 'out_invoice',
            partner_id: partner_id,
            invoice_date: invoice_date,
            narration: notes || '',
            invoice_line_ids: invoiceLines,
          }],
          kwargs: { context: { allowed_company_ids: [1] } }
        }
      })
    });
    const createData = await createRes.json();
    if (createData.error) throw new Error(createData.error.data?.message || createData.error.message);
    return { statusCode: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true, invoice_id: createData.result }) };
  } catch (err) {
    return { statusCode: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: false, error: err.message }) };
  }
};
