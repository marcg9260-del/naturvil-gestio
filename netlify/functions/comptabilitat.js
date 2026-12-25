const ODOO_URL = 'https://naturvil.odoo.com';
const API_KEY = 'naturmarc';
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: corsHeaders, body: 'ok' };
  try {
    const year = parseInt((event.queryStringParameters || {}).year, 10) || new Date().getFullYear();

    const authRes = await fetch(`${ODOO_URL}/web/session/authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'call', id: 1, params: { db: 'naturvil', login: 'marcgarvil@hotmail.com', password: API_KEY } })
    });
    const setCookie = authRes.headers.get('set-cookie');
    const authData = await authRes.json();
    if (!authData.result || !authData.result.uid) throw new Error('Auth fallida: ' + JSON.stringify(authData.error));
    let sessionCookie = '';
    if (setCookie) {
      const m = setCookie.match(/session_id=([^;]+)/);
      if (m) sessionCookie = `session_id=${m[1]}`;
    }

    async function call(model, method, args, kwargs) {
      const r = await fetch(`${ODOO_URL}/web/dataset/call_kw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'call', id: 2, params: { model, method, args, kwargs: { ...kwargs, context: { allowed_company_ids: [1] } } } })
      });
      const d = await r.json();
      if (d.error) throw new Error(d.error.data?.message || d.error.message);
      return d.result;
    }

    // 1) Factures (clients i proveïdors)
    const moves = await call('account.move', 'search_read', [[
      ['move_type', 'in', ['out_invoice', 'out_refund', 'in_invoice', 'in_refund']],
      ['state', '!=', 'cancel'],
      ['invoice_date', '>=', `${year}-01-01`],
      ['invoice_date', '<=', `${year}-12-31`]
    ]], {
      fields: ['id', 'name', 'partner_id', 'invoice_date', 'invoice_date_due', 'move_type', 'state', 'payment_state', 'amount_untaxed', 'amount_tax', 'amount_total', 'amount_residual'],
      order: 'invoice_date asc', limit: 2000
    });

    // 2) Les meves despeses (app Despeses d'Odoo). Es fa amb try/catch perquè no tombi res si falla.
    let expenses = [];
    let expensesNote = '';
    try {
      const meta = await call('hr.expense', 'fields_get', [], { attributes: ['type'] });
      const wanted = ['name', 'date', 'state', 'total_amount', 'total_amount_currency', 'untaxed_amount', 'untaxed_amount_currency', 'tax_amount', 'tax_amount_currency', 'product_id'];
      const fields = wanted.filter(f => meta[f]);
      const rows = await call('hr.expense', 'search_read', [[
        ['date', '>=', `${year}-01-01`],
        ['date', '<=', `${year}-12-31`],
        ['state', '!=', 'refused']
      ]], { fields: ['id', ...fields], order: 'date asc', limit: 2000 });
      expenses = rows.map(e => {
        const total = Number(e.total_amount_currency ?? e.total_amount ?? 0);
        const hasTax = e.tax_amount_currency != null || e.tax_amount != null;
        const tax = hasTax ? Number(e.tax_amount_currency ?? e.tax_amount ?? 0) : 0;
        const base = (e.untaxed_amount_currency != null || e.untaxed_amount != null)
          ? Number(e.untaxed_amount_currency ?? e.untaxed_amount) : total - tax;
        return {
          id: 'exp-' + e.id, name: e.name || 'Despesa', partner_id: false,
          invoice_date: e.date, invoice_date_due: false,
          move_type: 'in_invoice', state: 'posted', payment_state: 'paid',
          amount_untaxed: base, amount_tax: tax, amount_total: total, amount_residual: 0,
          source: 'expense'
        };
      });
    } catch (err) {
      expensesNote = 'No s\'han pogut llegir les despeses: ' + err.message;
    }

    return {
      statusCode: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: true, year, moves: [...moves, ...expenses], expenseCount: expenses.length, expensesNote })
    };
  } catch (err) {
    return { statusCode: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: false, error: err.message }) };
  }
};
