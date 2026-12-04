import { createClient } from '@supabase/supabase-js';
import { fetchTiranaTemplateIds } from './_jewelleryTirana.js';

// Daily (06:00 UTC, see vercel.json), read-only health check of the Odoo -> Vault syncs. It changes nothing: it compares Odoo with Supabase and
// records what does not match in sync_log (key sync_health), so problems are found before dealers see them.
//   level 'error' : a sync has stopped (no recent run) or failed on its last run
//   level 'warn'  : data differs between Odoo and the Vault (some differences are normal for one sync cycle)
// Responds 500 when there is any 'error', so the failed cron also shows in Vercel. ?details=1 lists every SKU.
//
// The rules below must stay the same as in the syncs they check:
//   bags      -> cron-odoo-bags-sync.js / odoo-bags-sync-missing.js (domain, RealReal, photo fingerprints)
//   jewellery -> cron-odoo-full-sync.js (sold rule, consignment, fetchDeliveryAttrs + comesWithText / extrasText),
//                odoo-jewellery-sync-missing.js (photo fingerprints)

export const config = { maxDuration: 120 };

const supabase = createClient(
  process.env.SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);
const ODOO_URL = process.env.ODOO_URL;
const ODOO_DB = process.env.ODOO_DB;
const ODOO_UID = parseInt(process.env.ODOO_USER_ID);
const ODOO_API_KEY = process.env.ODOO_API_KEY;

// Minutes after which a sync counts as stopped (its cron interval plus margin).
const MAX_AGE_MIN = { sync_odoo_bags: 75, sync_odoo_jewellery: 45, sync_odoo_bags_photos: 35, sync_odoo_jewellery_photos: 35 };
const SAMPLE = 15;

async function odoo(model, method, args, kwargs = {}) {
  const res = await fetch(ODOO_URL + '/jsonrpc', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service: 'object', method: 'execute_kw', args: [ODOO_DB, ODOO_UID, ODOO_API_KEY, model, method, args, kwargs] } }),
  });
  const j = await res.json();
  if (j.error) throw new Error(`Odoo ${model}.${method}: ` + (j.error.data?.message || j.error.message));
  return j.result;
}

async function chunked(ids, size, fn) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(...await fn(ids.slice(i, i + size)));
  return out;
}

async function allRows(build) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

// ---- same rules as the syncs ------------------------------------------------------------------------------------
async function realRealOnlyIds() {
  const quants = await odoo('stock.quant', 'search_read',
    [[['location_id.warehouse_id.code', '=', 'Real'], ['location_id.usage', '=', 'internal'], ['quantity', '>', 0]]],
    { fields: ['product_tmpl_id', 'quantity'] });
  const rr = new Map();
  for (const q of quants) { const id = q.product_tmpl_id[0]; rr.set(id, (rr.get(id) || 0) + q.quantity); }
  if (!rr.size) return [];
  const t = await odoo('product.template', 'read', [[...rr.keys()], ['qty_available']]);
  return t.filter(x => (x.qty_available || 0) - rr.get(x.id) <= 0).map(x => x.id);
}

const urlKey = url => (String(url).match(/_([0-9a-f]{40})\.(?:jpg|png|webp)(?:\?|$)/) || [])[1] || null;
const sameList = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);
const byOdooOrder = (a, b) => (a.sequence || 0) - (b.sequence || 0) || a.id - b.id;

async function checksums(model, ids) {
  const rows = await chunked(ids, 1000, c => odoo('ir.attachment', 'search_read',
    [[['res_model', '=', model], ['res_field', '=', 'image_1920'], ['res_id', 'in', c]]], { fields: ['res_id', 'checksum'] }));
  return Object.fromEntries(rows.filter(r => r.checksum).map(r => [r.res_id, r.checksum]));
}

// Adds Covers / Purchase Invoice from the product's tick boxes to the delivery map entry (no duplicates).
function addTickedExtras(out, t) {
  const entry = (out[String(t.id)] ||= { comesWith: null, extras: [] });
  if (t.x_extra_covers && !entry.extras.includes('Covers')) entry.extras.push('Covers');
  if (t.x_extra_purchase_invoice && !entry.extras.includes('Purchase Invoice')) entry.extras.push('Purchase Invoice');
}

// Fixed order (Covers, then Purchase Invoice, then anything else) so the text stays the same whichever source set it.
const EXTRAS_ORDER = ['Covers', 'Purchase Invoice'];
function sortExtras(entry) {
  const rank = n => (EXTRAS_ORDER.indexOf(n) + 1) || EXTRAS_ORDER.length + 1;
  entry.extras.sort((a, b) => rank(a) - rank(b));
}

// Same texts as the jewellery syncs (products.jewellery_comes_with / products.jewellery_extras).
function comesWithText(d) {
  if (!d || !d.comesWith) return null;
  if (/^no box/i.test(d.comesWith)) return 'No Box or Papers';
  const parts = d.comesWith.split('/').map(s => s.trim()).filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

function extrasText(d) {
  return d && d.extras.length ? d.extras.join(', ') : null;
}

// Returns { byTmpl: { tmplId: { comesWith, extras } }, extrasVisible } (the "Extras" attribute's Odoo visibility setting).
async function deliveryAttrs(templateIds) {
  const attrs = await odoo('product.attribute', 'search_read', [[['name', 'in', ['Comes with', 'Extras']]]], { fields: ['id', 'name', 'visibility'] });
  const extrasVisible = attrs.some(a => a.name === 'Extras' && a.visibility === 'visible');
  if (!attrs.length) return { byTmpl: {}, extrasVisible };
  const attrName = Object.fromEntries(attrs.map(a => [a.id, a.name]));
  const valueName = Object.fromEntries((await odoo('product.attribute.value', 'search_read', [[['attribute_id', 'in', attrs.map(a => a.id)]]], { fields: ['id', 'name'] })).map(v => [v.id, v.name]));
  const rows = await chunked(templateIds, 1000, c => odoo('product.attribute.line.custom', 'search_read',
    [[['attribute_id', 'in', attrs.map(a => a.id)], ['product_tmpl_id', 'in', c]]], { fields: ['product_tmpl_id', 'attribute_id', 'value_ids'] }));
  const out = {};
  for (const r of rows) {
    const names = [...r.value_ids].sort((a, b) => a - b).map(v => valueName[v]).filter(Boolean);
    if (!names.length) continue;
    const e = (out[String(r.product_tmpl_id[0])] ||= { comesWith: null, extras: [] });
    if (attrName[r.attribute_id[0]] === 'Comes with') e.comesWith = names.join('/');
    else for (const n of names) if (!e.extras.includes(n)) e.extras.push(n);
  }
  // Same rule as the jewellery syncs: the Covers / Purchase Invoice tick boxes count as well as the Extras attribute.
  const ticked = await chunked(templateIds, 1000, c => odoo('product.template', 'search_read',
    [[['id', 'in', c], '|', ['x_extra_covers', '=', true], ['x_extra_purchase_invoice', '=', true]]],
    { fields: ['id', 'x_extra_covers', 'x_extra_purchase_invoice'] }));
  for (const t of ticked) addTickedExtras(out, t);
  for (const e of Object.values(out)) sortExtras(e);
  return { byTmpl: out, extrasVisible };
}

// Compares the Vault photos of the given Odoo templates with Odoo's, by fingerprint. rowByOdoo: odoo id -> Vault row (id).
async function comparePhotos(ids, rowByOdoo) {
  const extras = await chunked(ids, 500, c => odoo('product.image', 'search_read', [[['product_tmpl_id', 'in', c]]], { fields: ['product_tmpl_id', 'sequence'] }));
  const extrasBy = {};
  for (const e of extras) (extrasBy[e.product_tmpl_id[0]] ||= []).push(e);
  const pCk = await checksums('product.template', ids);
  const eCk = await checksums('product.image', extras.map(e => e.id));
  const dbIds = ids.map(id => rowByOdoo[String(id)]?.id).filter(Boolean);
  const keysBy = {};
  const hasAny = new Set();
  for (let i = 0; i < dbIds.length; i += 100) {
    const imgs = await allRows(() => supabase.from('product_images').select('product_id, url, position, id')
      .in('product_id', dbIds.slice(i, i + 100)).order('product_id').order('position').order('id'));
    for (const r of imgs) {
      // Photos added by hand in the Vault are kept by the jewellery photo sync and are not compared with Odoo.
      hasAny.add(r.product_id);
      if (!/\/odoo_(?:primary|extra)(?:_\d+|_[0-9a-f]{40})?\.(?:jpg|png|webp)(?:\?|$)/.test(String(r.url))) continue;
      (keysBy[r.product_id] ||= []).push(urlKey(r.url));
    }
  }
  const out = { wrong: [], oldNames: [], noPhotos: [] };
  for (const id of ids) {
    const row = rowByOdoo[String(id)];
    if (!row) continue;
    const expected = [];
    if (pCk[id]) expected.push(pCk[id]);
    for (const e of (extrasBy[id] || []).sort(byOdooOrder)) { const ck = eCk[e.id]; if (ck && !expected.includes(ck)) expected.push(ck); }
    const got = keysBy[row.id] || [];
    // Same rule as odoo-jewellery-sync-missing.js: each Odoo photo once, nothing else from Odoo. The order is not
    // compared (a main photo or order chosen in the Vault is kept by the sync).
    const sameSet = got.length === expected.length && new Set(got).size === got.length && expected.every(ck => got.includes(ck));
    if (!hasAny.has(row.id)) out.noPhotos.push(String(id));
    else if (sameSet) continue;
    else if (got.length === expected.length && got.includes(null)) out.oldNames.push(String(id));
    else out.wrong.push([String(id), got.length, expected.length]);
  }
  return out;
}

// ---- checks -----------------------------------------------------------------------------------------------------
async function checkSyncRuns(add) {
  const { data, error } = await supabase.from('sync_log').select('key, last_sync_at, result').in('key', Object.keys(MAX_AGE_MIN));
  if (error) throw error;
  const byKey = Object.fromEntries(data.map(r => [r.key, r]));
  for (const [key, maxMin] of Object.entries(MAX_AGE_MIN)) {
    const row = byKey[key];
    const ageMin = row ? Math.round((Date.now() - new Date(row.last_sync_at).getTime()) / 60000) : null;
    if (ageMin === null || ageMin > maxMin) {
      add('error', `${key}: no successful run for ${ageMin === null ? 'ever' : ageMin + ' min'} (expected every ${maxMin} min at most). The job is failing or not scheduled; see its Vercel logs.`);
    }
    if (row?.result?.ok === false) add('error', `${key}: last run failed: ${row.result.error}`);
    if (row?.result?.error_count > 0) add('warn', `${key}: ${row.result.error_count} errors on the last run`, row.result.errors);
    if (row?.result?.delivery_lookup === 'failed') add('warn', `${key}: could not read Comes with / Extras from Odoo on the last run (scope of delivery left unchanged)`);
  }
}

async function checkBags(add, details) {
  const domain = [['active', '=', true], ['is_published', '=', true], ['x_vault_hold', '=', false],
    ['qty_available', '>', 0], ['virtual_available', '>', 0], ['categ_id', '!=', 8]];
  const rr = await realRealOnlyIds();
  if (rr.length) domain.push(['id', 'not in', rr]);
  const live = await odoo('product.template', 'search_read', [domain], { fields: ['id', 'default_code'] });
  const liveIds = new Set(live.map(b => String(b.id)));
  const skuOf = Object.fromEntries(live.map(b => [String(b.id), b.default_code]));

  const vault = await allRows(() => supabase.from('products').select('id, odoo_product_id, reference, status').eq('source', 'odoo_bags').order('id'));
  const visible = vault.filter(r => r.status === 'available');
  const visibleIds = new Set(visible.map(r => r.odoo_product_id));

  const shownNotLive = visible.filter(r => !liveIds.has(r.odoo_product_id));
  if (shownNotLive.length) add('warn', `bags: ${shownNotLive.length} shown in the Vault but sold, on hold or unpublished in Odoo (normal for up to 30 min)`, shownNotLive.map(r => r.reference));
  const liveNotShown = live.filter(b => !visibleIds.has(String(b.id)));
  if (liveNotShown.length) add('warn', `bags: ${liveNotShown.length} for sale in Odoo but not shown in the Vault (new bags wait for the photo job)`, liveNotShown.map(b => b.default_code));

  // Photos: same fingerprint comparison as odoo-bags-sync-missing.js.
  const ids = live.map(b => b.id);
  const extras = await chunked(ids, 500, c => odoo('product.image', 'search_read', [[['product_tmpl_id', 'in', c]]], { fields: ['product_tmpl_id', 'sequence'] }));
  const extrasBy = {};
  for (const e of extras) (extrasBy[e.product_tmpl_id[0]] ||= []).push(e);
  const pCk = await checksums('product.template', ids);
  const eCk = await checksums('product.image', extras.map(e => e.id));
  const rowByOdoo = Object.fromEntries(visible.map(r => [r.odoo_product_id, r]));
  const dbIds = visible.filter(r => liveIds.has(r.odoo_product_id)).map(r => r.id);
  const keysBy = {};
  for (let i = 0; i < dbIds.length; i += 100) {
    const imgs = await allRows(() => supabase.from('product_images').select('product_id, url, position, id')
      .in('product_id', dbIds.slice(i, i + 100)).order('product_id').order('position').order('id'));
    for (const r of imgs) (keysBy[r.product_id] ||= []).push(urlKey(r.url));
  }
  const wrong = [], oldNames = [], noPhotos = [];
  for (const id of ids) {
    const row = rowByOdoo[String(id)];
    if (!row) continue;
    const expected = [];
    if (pCk[id]) expected.push(pCk[id]);
    for (const e of (extrasBy[id] || []).sort(byOdooOrder)) { const ck = eCk[e.id]; if (ck && !expected.includes(ck)) expected.push(ck); }
    const got = keysBy[row.id] || [];
    if (got.length === 0) noPhotos.push(skuOf[String(id)]);
    else if (sameList(got, expected)) continue;
    else if (got.length === expected.length && got.includes(null)) oldNames.push(skuOf[String(id)]);
    else wrong.push(`${skuOf[String(id)]} (${got.length}/${expected.length})`);
  }
  if (noPhotos.length) add('warn', `bags: ${noPhotos.length} shown in the Vault with no photo`, noPhotos);
  if (wrong.length) add('warn', `bags: ${wrong.length} with photos that differ from Odoo (Vault/Odoo count; the photo job fixes 20 bags per 10 min)`, wrong);
  if (oldNames.length && details) add('info', `bags: ${oldNames.length} with old-style photo file names (same count; renamed by the photo job over time)`, oldNames);
  return { live: live.length, visible: visible.length, photos_checked: dbIds.length };
}

// Template ids of jewellery sold to a client on a confirmed sales order but not delivered yet (e.g. a pre-order that has
// not reached the office): reserved for that client, so not for sale. Same rule as cron-odoo-full-sync.js (see there).
// Not counted: Consignment orders, delivered lines, and lines delivered and then returned. Throws on failure.
async function fetchReservedTemplateIds() {
  const lines = [];
  for (let offset = 0; ; offset += 2000) {
    const page = await odoo('sale.order.line', 'search_read',
      [[['order_id.state', '=', 'sale'], ['product_id.categ_id', 'child_of', 8], ['product_uom_qty', '>', 0]]],
      { fields: ['id', 'order_id', 'product_template_id', 'product_uom_qty', 'qty_delivered'], limit: 2000, offset, order: 'id' });
    lines.push(...page);
    if (page.length < 2000) break;
  }
  const open = lines.filter(l => l.product_template_id && l.qty_delivered < l.product_uom_qty);
  if (!open.length) return new Set();
  const consignment = new Set(await odoo('sale.order', 'search', [[['tag_ids.name', '=', 'Consignment']]]));
  const delivered = new Set();
  const ids = open.map(l => l.id);
  for (let i = 0; i < ids.length; i += 1000) {
    const moves = await odoo('stock.move', 'search_read',
      [[['sale_line_id', 'in', ids.slice(i, i + 1000)], ['state', '=', 'done'], ['location_dest_id.usage', '=', 'customer']]],
      { fields: ['sale_line_id'] });
    for (const m of moves) delivered.add(m.sale_line_id[0]);
  }
  return new Set(open.filter(l => !consignment.has(l.order_id[0]) && !delivered.has(l.id)).map(l => l.product_template_id[0]));
}

async function checkJewellery(add) {
  const all = await odoo('product.template', 'search_read',
    [[['sale_ok', '=', true], ['active', '=', true], ['categ_id', 'child_of', 8]]], { fields: ['id', 'default_code', 'virtual_available'] });
  // For sale = forecast above 0 and not reserved for a client on a confirmed sales order (same rule as the jewellery syncs).
  let reserved = new Set();
  try { reserved = await fetchReservedTemplateIds(); }
  catch (e) { add('warn', `jewellery: could not read reserved pieces (confirmed sales orders) from Odoo: ${e.message}`); }
  // Not for sale in the Vault either: in the AL/Tirana shop (see _jewelleryTirana.js).
  let tirana = new Set();
  try { tirana = await fetchTiranaTemplateIds(); }
  catch (e) { add('warn', `jewellery: could not read pieces in the Tirana shop from Odoo: ${e.message}`); }
  const forSale = new Set(all.filter(t => t.virtual_available > 0 && !reserved.has(t.id) && !tirana.has(t.id)).map(t => String(t.id)));
  const sku = Object.fromEntries(all.map(t => [String(t.id), t.default_code]));
  const vault = await allRows(() => supabase.from('products').select('id, odoo_product_id, reference, status, is_consignment, jewellery_comes_with, jewellery_extras, jewellery_extras_visible')
    .eq('source', 'odoo').eq('category', 'Jewellery').order('id'));
  const visible = vault.filter(r => r.status === 'available');
  const visibleIds = new Set(visible.map(r => r.odoo_product_id));

  // Consignment pieces stay visible on purpose whatever the stock (see cron-odoo-full-sync.js).
  const shownNotForSale = visible.filter(r => !forSale.has(r.odoo_product_id) && !r.is_consignment);
  if (shownNotForSale.length) add('warn', `jewellery: ${shownNotForSale.length} shown in the Vault but sold, gone, in the Tirana shop in Odoo`, shownNotForSale.map(r => r.reference));
  const forSaleNotShown = [...forSale].filter(id => !visibleIds.has(id));
  if (forSaleNotShown.length) add('warn', `jewellery: ${forSaleNotShown.length} for sale in Odoo but not shown in the Vault`, forSaleNotShown.map(id => sku[id]));

  // Comes with / Extras / Extras shown: the full sync covers every piece about once an hour, so a difference that lasts is a bug.
  const delivery = await deliveryAttrs(all.map(t => t.id));
  const show = (s) => s || '';
  const scopeWrong = [];
  for (const r of visible) {
    const d = delivery.byTmpl[r.odoo_product_id];
    const cw = comesWithText(d), ex = extrasText(d);
    if ((cw || null) !== (r.jewellery_comes_with || null)) scopeWrong.push(`${r.reference}: Comes with Vault "${show(r.jewellery_comes_with)}" / Odoo "${show(cw)}"`);
    if ((ex || null) !== (r.jewellery_extras || null)) scopeWrong.push(`${r.reference}: Extras Vault "${show(r.jewellery_extras)}" / Odoo "${show(ex)}"`);
    if (r.jewellery_extras_visible !== delivery.extrasVisible) scopeWrong.push(`${r.reference}: Extras shown Vault ${r.jewellery_extras_visible} / Odoo ${delivery.extrasVisible}`);
  }
  if (scopeWrong.length) add('warn', `jewellery: ${scopeWrong.length} Comes with / Extras differences from Odoo`, scopeWrong);

  // Photos of the pieces shown and for sale: same fingerprint comparison as odoo-jewellery-sync-missing.js.
  const rowByOdoo = Object.fromEntries(visible.filter(r => forSale.has(r.odoo_product_id)).map(r => [r.odoo_product_id, r]));
  const p = await comparePhotos(Object.keys(rowByOdoo).map(Number), rowByOdoo);
  if (p.noPhotos.length) add('warn', `jewellery: ${p.noPhotos.length} shown in the Vault with no photo`, p.noPhotos.map(id => sku[id]));
  if (p.wrong.length) add('warn', `jewellery: ${p.wrong.length} with photos that differ from Odoo (Vault/Odoo count; the photo job fixes 20 pieces per 10 min)`, p.wrong.map(([id, got, exp]) => `${sku[id]} (${got}/${exp})`));
  return { for_sale: forSale.size, visible: visible.length, photos_checked: Object.keys(rowByOdoo).length, photos_old_file_names: p.oldNames.length };
}

export default async function handler(req, res) {
  const start = Date.now();
  const details = req.query?.details === '1';
  const problems = [];
  const add = (level, message, items) => problems.push({ level, message, ...(items?.length ? { count: items.length, sample: details ? items : items.slice(0, SAMPLE) } : {}) });
  const stats = {};

  // Each check on its own: one failing check must not hide the others.
  for (const [name, fn] of [['sync_runs', () => checkSyncRuns(add)], ['bags', () => checkBags(add, details)], ['jewellery', () => checkJewellery(add)]]) {
    try { stats[name] = await fn(); }
    catch (e) { add('error', `health check "${name}" could not run: ${e.message}`); }
  }

  const levels = problems.map(p => p.level);
  const status = levels.includes('error') ? 'error' : levels.includes('warn') ? 'warn' : 'ok';
  const result = { status, checked_at: new Date().toISOString(), elapsed_ms: Date.now() - start, stats, problems };
  if (status !== 'ok') console.error('sync health:', status, JSON.stringify(problems.map(p => `${p.level}: ${p.message}`)));
  if (!details) {
    const { error } = await supabase.from('sync_log').upsert({ key: 'sync_health', last_sync_at: result.checked_at, result });
    if (error) console.error('sync health: sync_log write failed:', error.message);
  }
  return res.status(status === 'error' ? 500 : 200).json(result);
}
