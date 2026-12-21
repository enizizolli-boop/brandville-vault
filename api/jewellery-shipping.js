// GET /api/jewellery-shipping?odoo_id=123 -> { shipping } for one piece (detail page)
// GET /api/jewellery-shipping?list=1      -> { available_to_ship: [odoo ids] } for the catalog cards and filter (one request)
// Read live from Odoo (nothing is stored in the Vault):
//   on hand in ZSOF/Stock, BGS/Stock or AL/Tirana -> "Available to ship"
//   anywhere else (other locations, or a return on its way back) -> "Expect to receive"
// The location itself is never returned.

const JEWELRY_CATEG_ID = 8;
const SHIP_LOCATION_IDS = [116, 130, 8]; // ZSOF/Stock, BGS/Stock, AL/Tirana (sub-locations included)

async function odooCall(model, method, args, kwargs = {}) {
  const res = await fetch(process.env.ODOO_URL + '/jsonrpc', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service: 'object', method: 'execute_kw',
      args: [process.env.ODOO_DB, parseInt(process.env.ODOO_USER_ID), process.env.ODOO_API_KEY, model, method, args, kwargs] } }),
  });
  const j = await res.json();
  if (j.error) throw new Error(`Odoo ${model}: ` + (j.error.data?.message || j.error.message));
  return j.result;
}

async function odooCount(model, domain) {
  const n = await odooCall(model, 'search_count', [domain]);
  if (typeof n !== 'number') throw new Error(`Odoo ${model}: unexpected answer`);
  return n;
}

// Template ids of all jewellery on hand in the shipping locations
async function availableToShipIds() {
  const domain = [['location_id', 'child_of', SHIP_LOCATION_IDS], ['quantity', '>', 0], ['product_id.categ_id', 'child_of', JEWELRY_CATEG_ID]];
  const ids = new Set();
  for (let offset = 0; ; offset += 2000) {
    const page = await odooCall('stock.quant', 'search_read', [domain], { fields: ['product_tmpl_id'], limit: 2000, offset, order: 'id' });
    if (!Array.isArray(page)) throw new Error('Odoo stock.quant: unexpected answer');
    for (const q of page) if (Array.isArray(q.product_tmpl_id)) ids.add(q.product_tmpl_id[0]);
    if (page.length < 2000) break;
  }
  return [...ids];
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  if (req.query?.list === '1') {
    try {
      const ids = await availableToShipIds();
      res.setHeader('Cache-Control', 's-maxage=300');
      return res.status(200).json({ available_to_ship: ids });
    } catch (err) {
      console.error('jewellery-shipping list error:', err.message);
      return res.status(502).json({ error: 'Could not read the stock locations' });
    }
  }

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
