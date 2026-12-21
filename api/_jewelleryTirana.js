// Jewellery that must not be shown in the Vault because it is in the AL/Tirana shop (jewellery only): any piece with
// stock in AL/Tirana (location id 8, sub-locations included), for as long as it is there. Other shops (e.g. Sofia)
// are not affected, and Odoo's x_vault_hold flag is not used for jewellery.
// Such a piece is marked sold (hidden) by the jewellery status jobs and comes back as available on its own once it
// leaves Tirana. Returns a Set of product.template ids. Throws on failure: callers then must not restore anything
// to available (and must not hide anything because of this rule).

// Master switch for the rule above. false = jewellery in Tirana is shown like any other piece. The callers treat an
// empty Set as "lookup ok, nothing in Tirana", so pieces already hidden by this rule are restored to available by the
// next status jobs. Set back to true to hide them again.
const HIDE_JEWELLERY_IN_TIRANA = false;

const JEWELRY_CATEG_ID = 8;
export const TIRANA_LOCATION_ID = 8; // AL/Tirana (company Brandville AL, warehouse 1|Tirane)

async function odooJson(model, method, args, kwargs = {}) {
  const res = await fetch(process.env.ODOO_URL + '/jsonrpc', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service: 'object', method: 'execute_kw',
      args: [process.env.ODOO_DB, parseInt(process.env.ODOO_USER_ID), process.env.ODOO_API_KEY, model, method, args, kwargs] } }),
  });
  const j = await res.json();
  if (j.error) throw new Error(`Odoo ${model}.${method}: ` + (j.error.data?.message || j.error.message));
  if (!Array.isArray(j.result)) throw new Error(`Odoo ${model}.${method}: unexpected answer`);
  return j.result;
}

// templateIds (optional): only check these pieces (e.g. one piece from the webhook).
export async function fetchTiranaTemplateIds(templateIds) {
  if (!HIDE_JEWELLERY_IN_TIRANA) return new Set();
  const only = Array.isArray(templateIds) ? templateIds.map(Number).filter(Number.isFinite) : null;
  if (only && only.length === 0) return new Set();
  const ids = new Set();

  const quantDomain = [['location_id', 'child_of', TIRANA_LOCATION_ID], ['quantity', '>', 0], ['product_id.categ_id', 'child_of', JEWELRY_CATEG_ID]];
  if (only) quantDomain.push(['product_tmpl_id', 'in', only]);
  for (let offset = 0; ; offset += 2000) {
    const page = await odooJson('stock.quant', 'search_read', [quantDomain], { fields: ['product_tmpl_id'], limit: 2000, offset, order: 'id' });
    for (const q of page) if (Array.isArray(q.product_tmpl_id)) ids.add(q.product_tmpl_id[0]);
    if (page.length < 2000) break;
  }

  return ids;
}
