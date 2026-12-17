// GET /api/jewellery-shipping?odoo_id=123
// Shipping text for the jewellery detail page, read live from Odoo (nothing is stored in the Vault):
//   on hand in ZSOF/Stock or BGS/Stock -> "Available to ship"
//   anywhere else (other locations, or a return on its way back) -> "Expect to receive"
// Only the text is returned, never the location itself.

const JEWELRY_CATEG_ID = 8;
const SHIP_LOCATION_IDS = [116, 130]; // ZSOF/Stock, BGS/Stock (sub-locations included)

async function odooCount(model, domain) {
  const res = await fetch(process.env.ODOO_URL + '/jsonrpc', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service: 'object', method: 'execute_kw',
      args: [process.env.ODOO_DB, parseInt(process.env.ODOO_USER_ID), process.env.ODOO_API_KEY, model, 'search_count', [domain]] } }),
  });
  const j = await res.json();
  if (j.error) throw new Error(`Odoo ${model}: ` + (j.error.data?.message || j.error.message));
  if (typeof j.result !== 'number') throw new Error(`Odoo ${model}: unexpected answer`);
  return j.result;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const raw = String(req.query?.odoo_id || '');
  if (!/^\d{1,9}$/.test(raw)) return res.status(400).json({ error: 'odoo_id is required' });
  const id = Number(raw);

  try {
    const [isJewellery, onHand] = await Promise.all([
      odooCount('product.template', [['id', '=', id], ['categ_id', 'child_of', JEWELRY_CATEG_ID]]),
      odooCount('stock.quant', [['product_tmpl_id', '=', id], ['location_id', 'child_of', SHIP_LOCATION_IDS], ['quantity', '>', 0]]),
    ]);
    if (!isJewellery) return res.status(404).json({ error: 'Not found' });
    // Cached for 5 minutes on Vercel, so many visitors on one piece do not each query Odoo
    res.setHeader('Cache-Control', 's-maxage=300');
    return res.status(200).json({ shipping: onHand > 0 ? 'Available to ship' : 'Expect to receive' });
  } catch (err) {
    console.error('jewellery-shipping error:', err.message);
    return res.status(502).json({ error: 'Could not read the stock location' });
  }
}
