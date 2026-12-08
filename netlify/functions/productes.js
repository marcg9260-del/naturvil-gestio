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
  try {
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
    const dataRes = await fetch(`${ODOO_URL}/web/dataset/call_kw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
      body: JSON.stringify({
        jsonrpc: '2.0', method: 'call', id: 2,
        params: {
          model: 'product.product', method: 'search_read',
          args: [[['sale_ok', '=', true], ['active', '=', true]]],
          kwargs: { fields: ['id', 'name', 'list_price', 'uom_id'], limit: 300, context: { allowed_company_ids: [1] } }
        }
      })
    });
    const data = await dataRes.json();
    if (data.error) throw new Error(data.error.data?.message || data.error.message);
    return { statusCode: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true, productes: data.result || [] }) };
  } catch (err) {
    return { statusCode: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: false, error: err.message }) };
  }
};
