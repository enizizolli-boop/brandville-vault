import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import { useNav } from '../hooks/useNav'
import { toSlug } from '../lib/slug'
import { supabase } from '../lib/supabase'
import { useCurrency } from '../context/CurrencyContext'
import { useExchangeRate } from '../hooks/useExchangeRate'
import { useAuth } from '../context/AuthContext'
import { applyB2CMarkup } from '../lib/b2cPricing'
import Topbar from '../components/Topbar'
import Footer from '../components/Footer'

const WATCH_BRANDS = [
  'A. Lange & Söhne','Audemars Piguet','Blancpain','Breguet','Breitling','Cartier',
  'Chopard','Girard-Perregaux','Grand Seiko','Harry Winston','Hublot','IWC',
  'Jaeger-LeCoultre','Omega','Other','Panerai','Patek Philippe','Piaget',
  'Richard Mille','Rolex','TAG Heuer','Tudor','Ulysse Nardin','Vacheron Constantin','Zenith'
]
const JEWELLERY_BRANDS = [
  'Bulgari','Cartier','Chanel','Chopard','De Beers','Dior','Fred','Graff','Harry Winston',
  'Hermès','Louis Vuitton','Messika','Mikimoto','Other','Piaget','Qeelin','Tasaki','Tiffany & Co','Van Cleef & Arpels'
]
const BAG_BRANDS = [
  'Balenciaga','Bottega Veneta','Bulgari','Celine','Chanel','Dior','Fendi','Goyard','Gucci',
  'Hermès','Jacquemus','Loewe','Louis Vuitton','Other','Prada','Saint Laurent'
]
const SHOES_BRANDS = [
  'Chanel','Christian Louboutin','Dior','Gucci','Hermès','Louis Vuitton',
  'Manolo Blahnik','Other','Prada','Saint Laurent','Valentino'
]
const ACCESSORIES_BRANDS = [
  'Bottega Veneta','Bulgari','Burberry','Cartier','Celine','Chanel','Chloé','Dior','Dsquared','Fendi',
  'Gucci','Hermès','Louis Vuitton','Other','Prada','Saint Laurent'
]
// Filter option -> every brand spelling stored on products (Odoo names are copied as-is, e.g. "BVLGARI/Bulgari", "CHANEL").
const BRAND_ALIASES = {
  'A. Lange & Söhne': ['A. Lange & Sohne'],
  'Bulgari': ['BVLGARI/Bulgari', 'BVLGARI', 'Bvlgari'],
  'Chanel': ['CHANEL'],
  'Chloé': ['Chloe'],
  'Dior': ['Christian Dior', 'DIOR'],
  'Hermès': ['Hermes', 'HERMES'],
  'Saint Laurent': ['Yves Saint Laurent', 'YSL'],
  'Tiffany & Co': ['Tiffany', 'Tiffany & Co.'],
}
const brandValues = b => [b, ...(BRAND_ALIASES[b] || [])]
const ALL_BRANDS = [...new Set([...WATCH_BRANDS,...JEWELLERY_BRANDS,...BAG_BRANDS,...SHOES_BRANDS,...ACCESSORIES_BRANDS])].sort()

const BAGS_CATEGORIES = ['Bags', 'Accessories', 'Shoes']

function brandOptionsFor(lockedCategory) {
  return lockedCategory === 'Watches' ? WATCH_BRANDS :
    lockedCategory === 'Jewellery' ? JEWELLERY_BRANDS :
    lockedCategory === 'Bags' ? [...new Set([...BAG_BRANDS,...SHOES_BRANDS,...ACCESSORIES_BRANDS])].sort() :
    ALL_BRANDS
}

// Adds the brand filter to a products/preorders query. "Other" = every brand without its own option in this list.
function applyBrandFilter(query, brand, lockedCategory) {
  if (!brand) return query
  if (brand !== 'Other') return query.in('brand', brandValues(brand))
  const known = brandOptionsFor(lockedCategory).filter(b => b !== 'Other').flatMap(brandValues)
  return query.not('brand', 'in', `(${known.map(v => `"${v.replace(/"/g, '\\"')}"`).join(',')})`)
}
const WA_NUMBERS = { Watches: '18488639660', Bags: '18254757069', Jewellery: '17325061373' }
const WA_SVG = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
  </svg>
)

const TRUST_BADGES = [
  {
    icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
    label: 'Verified Inventory', sub: '100% Authentic'
  },
  {
    icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>,
    label: 'Global Network', sub: 'Trusted Dealers'
  },
  {
    icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
    label: 'Secure Transactions', sub: 'Protected Deals'
  },
  {
    icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>,
    label: 'Fast Worldwide Shipping', sub: 'Insured Delivery'
  },
]

const WHY_ITEMS = [
  { icon: '✓', title: 'Curated Inventory', sub: 'Only verified, authentic pieces from trusted sources.' },
  { icon: '✓', title: 'Competitive Pricing', sub: 'Market-aligned pricing with strong margins.' },
  { icon: '✓', title: 'Trusted Network', sub: 'Connect with 500+ verified dealers worldwide.' },
  { icon: '✓', title: 'Dedicated Support', sub: 'Your personal account manager for your business.' },
]

function cleanRef(ref) {
  if (!ref) return ''
  if (ref.includes('/')) return ref.split('/').filter(Boolean).pop()
  const n = ref.match(/(\d+)$/)
  if (n) return n[1]
  return ref
}

// Dealer-side EUR price: Odoo B2B price when set, otherwise the normal price_eur.
function dealerPriceEur(w) {
  const b2b = Number(w.b2b_price_eur)
  if (b2b > 0) return b2b
  return w.price_eur ? Number(w.price_eur) : null
}

function fmtPrice(watch, currency, rate, isB2C) {
  const baseEur = watch.price_eur || watch.cost_eur
    ? (isB2C ? applyB2CMarkup(watch.price_eur, { category: watch.category, costEur: watch.cost_eur, b2cPriceEur: watch.b2c_price_eur }) : dealerPriceEur(watch))
    : null
  if (currency === 'USD') {
    if (baseEur && rate) return '$' + Math.round(baseEur * rate).toLocaleString()
    if (!isB2C && watch.price_usd) return '$' + Number(watch.price_usd).toLocaleString()
    return '—'
  }
  if (baseEur) return '€' + baseEur.toLocaleString()
  return '—'
}

function inferJewelleryType(item) {
  const explicit = item?.subcategory
  if (explicit) return explicit
  const text = `${item?.model || ''} ${item?.reference || ''} ${item?.notes || ''}`.toLowerCase()
  if (/\b(?:earrings?|earings?|ear-?rings?)\b/.test(text) || /\b(?:studs?|hoops?)\b/.test(text)) return 'Earrings'
  if (/\bbracelets?\b/.test(text) && !/watch\s+bracelet|bracelet\s*\(|strap|rubber|leather|metal\s+bracelet/i.test(text)) return 'Bracelets'
  if (/\bnecklaces?\b/.test(text)) return 'Necklaces'
  if (/\brings?\b/.test(text)) return 'Rings'
  return ''
}

function shortenCond(cond) {
  if (!cond) return null
  if (cond.toLowerCase().includes('minor')) return 'Minor wear'
  if (cond.toLowerCase().includes('major')) return 'Major wear'
  return cond.split(' ').slice(0, 2).join(' ')
}

const PLACEHOLDERS = {
  Watches: (
    <svg width="72" height="72" viewBox="0 0 80 80" fill="none">
      <rect x="30" y="6" width="20" height="13" rx="3" stroke="#C9A87A" strokeWidth="1.5"/>
      <rect x="30" y="61" width="20" height="13" rx="3" stroke="#C9A87A" strokeWidth="1.5"/>
      <circle cx="40" cy="40" r="21" stroke="#C9A87A" strokeWidth="1.5"/>
      <circle cx="40" cy="40" r="2" fill="#C9A87A"/>
      <line x1="40" y1="38" x2="40" y2="25" stroke="#C9A87A" strokeWidth="1.5" strokeLinecap="round"/>
      <line x1="40" y1="40" x2="53" y2="46" stroke="#C9A87A" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  ),
  Jewellery: (
    <svg width="72" height="72" viewBox="0 0 80 80" fill="none">
      <polygon points="40,12 58,28 51,62 29,62 22,28" stroke="#C9A87A" strokeWidth="1.5" fill="none" strokeLinejoin="round"/>
      <line x1="22" y1="28" x2="40" y2="38" stroke="#C9A87A" strokeWidth="1.2"/>
      <line x1="58" y1="28" x2="40" y2="38" stroke="#C9A87A" strokeWidth="1.2"/>
    </svg>
  ),
  Bags: (
    <svg width="72" height="72" viewBox="0 0 80 80" fill="none">
      <path d="M29 32 Q29 20 40 20 Q51 20 51 32" stroke="#C9A87A" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
      <rect x="16" y="32" width="48" height="30" rx="6" stroke="#C9A87A" strokeWidth="1.5" fill="none"/>
    </svg>
  ),
}

function CategoryPlaceholder({ category }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f2ed' }}>
      {PLACEHOLDERS[category] || PLACEHOLDERS.Watches}
    </div>
  )
}

function CardImages({ watch }) {
  const [idx, setIdx] = useState(0)
  const imgs = [...(watch.product_images || [])].sort((a, b) => a.position - b.position)
  const touchX = useRef(null)

  if (!imgs.length) return <CategoryPlaceholder category={watch.category} />

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}
      onTouchStart={e => { touchX.current = e.touches[0].clientX }}
      onTouchEnd={e => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        if (dx < -40 && idx < imgs.length - 1) setIdx(i => i + 1)
        if (dx > 40 && idx > 0) setIdx(i => i - 1)
        touchX.current = null
      }}>
      <img src={imgs[idx].url} alt={watch.model} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      {imgs.length > 1 && idx > 0 && (
        <button onClick={e => { e.stopPropagation(); setIdx(i => Math.max(i-1,0)) }}
          style={{ position:'absolute',left:4,top:'50%',transform:'translateY(-50%)',background:'rgba(0,0,0,0.35)',border:'none',color:'#fff',width:24,height:24,borderRadius:'50%',fontSize:14,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center' }}>‹</button>
      )}
      {imgs.length > 1 && idx < imgs.length - 1 && (
        <button onClick={e => { e.stopPropagation(); setIdx(i => Math.min(i+1,imgs.length-1)) }}
          style={{ position:'absolute',right:4,top:'50%',transform:'translateY(-50%)',background:'rgba(0,0,0,0.35)',border:'none',color:'#fff',width:24,height:24,borderRadius:'50%',fontSize:14,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center' }}>›</button>
      )}
      {imgs.length > 1 && (
        <div style={{ position:'absolute',bottom:6,left:0,right:0,display:'flex',justifyContent:'center',gap:4 }}>
          {imgs.map((_,i) => (
            <div key={i} onClick={e => { e.stopPropagation(); setIdx(i) }}
              style={{ width:5,height:5,borderRadius:'50%',background: i===idx?'#fff':'rgba(255,255,255,0.45)',cursor:'pointer' }} />
          ))}
        </div>
      )}
    </div>
  )
}

const PS_MIN = 1000
const PS_MAX = 150000

function PriceSlider({ minVal, maxVal, onMinChange, onMaxChange }) {
  const minPct = ((minVal - PS_MIN) / (PS_MAX - PS_MIN)) * 100
  const maxPct = ((maxVal - PS_MIN) / (PS_MAX - PS_MIN)) * 100

  function fmtLabel(v, isMax) {
    if (isMax && v >= PS_MAX) return `€ ${(PS_MAX / 1000).toFixed(0)},000+`
    return `€ ${v >= 1000 ? (v / 1000).toFixed(0) + ',000' : v}`
  }

  return (
    <div className="price-slider">
      <div className="ps-track-wrap">
        <div className="ps-track-bg" />
        <div className="ps-track-fill" style={{ left: minPct + '%', width: (maxPct - minPct) + '%' }} />
        <input type="range" className="ps-range ps-range-min"
          min={PS_MIN} max={PS_MAX} step={1000} value={minVal}
          onChange={e => { const v = Number(e.target.value); if (v < maxVal) onMinChange(v) }} />
        <input type="range" className="ps-range ps-range-max"
          min={PS_MIN} max={PS_MAX} step={1000} value={maxVal}
          onChange={e => { const v = Number(e.target.value); if (v > minVal) onMaxChange(v) }} />
      </div>
      <div className="ps-labels">
        <div className="ps-label-box">{fmtLabel(minVal, false)}</div>
        <div className="ps-label-box">{fmtLabel(maxVal, true)}</div>
      </div>
    </div>
  )
}

function SectionHeader({ label, open, onToggle, count }) {
  return (
    <div className="sidebar-acc-header" onClick={onToggle}>
      <span>{label}</span>
      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
        {count > 0 && <span className="sidebar-acc-count">{count}</span>}
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', color: 'var(--muted)' }}>
          <polyline points="2,3 5,7 8,3"/>
        </svg>
      </div>
    </div>
  )
}

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000

const SHIP_NOW = 'Available to ship'
const SHIP_LATER = 'Expect to receive'

// Jewellery shipping text, same rule as the detail page. shipIds = Odoo ids on hand in ZSOF/BGS (null = not loaded or
// Odoo not reachable: nothing is shown). Odoo pieces only: agent pre-orders show no shipping text.
function jewelleryShipping(w, shipIds) {
  if (w.category !== 'Jewellery' || w.status === 'sold' || w._isPreorder) return null
  if (w.source !== 'odoo' || !shipIds) return null
  return shipIds.has(String(w.odoo_product_id)) ? SHIP_NOW : SHIP_LATER
}

export default function DealerCatalog({ routeCategory }) {
  const navigate = useNav()
  const location = useLocation()
  const { profile } = useAuth()
  const isB2C = profile?.role === 'b2c'
  const params = new URLSearchParams(location.search)
  const urlBrand = params.get('brand') || ''
  const urlType = params.get('type') || ''
  const urlCategory = params.get('category') || ''
  const urlAgent = params.get('agent') || ''
  const urlSort = params.get('sort') || ''
  const lockedCategory = routeCategory || urlCategory

  const { currency } = useCurrency()
  const { rate } = useExchangeRate()

  const [watches, setWatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [savedIds, setSavedIds] = useState(new Set())

  // Filters
  const [filterBrand, setFilterBrand] = useState(urlBrand)
  const [filterAgent, setFilterAgent] = useState(urlAgent)
  const [filterCond, setFilterCond] = useState('')
  const [filterStatus, setFilterStatus] = useState('available')
  const [filterCategory, setFilterCategory] = useState(
    lockedCategory === 'Bags' ? (urlType || '') : lockedCategory
  )
  const [filterMetal, setFilterMetal] = useState('')
  const [filterSize, setFilterSize] = useState('')
  const [filterJewelleryType, setFilterJewelleryType] = useState(
    urlType && lockedCategory === 'Jewellery' ? urlType : ''
  )
  const [search, setSearch] = useState('')
  const [filterPriceMin, setFilterPriceMin] = useState(1000)
  const [filterPriceMax, setFilterPriceMax] = useState(150000)
  const [filterYearMin, setFilterYearMin] = useState('')
  const [filterYearMax, setFilterYearMax] = useState('')
  const isWatchesView = lockedCategory === 'Watches' || (!lockedCategory && routeCategory !== 'Bags' && routeCategory !== 'Jewellery')
  const [sortBy, setSortBy] = useState(
    lockedCategory === 'Jewellery' ? 'date_desc' :
    isWatchesView && urlSort === 'newest' ? 'date_desc' : ''
  )
  // Reset sort to the correct default whenever the category changes (e.g. navigating catalog → jewellery)
  useEffect(() => {
    setSortBy(lockedCategory === 'Jewellery' ? 'date_desc' : '')
  }, [lockedCategory])

  // When URL gains ?sort=newest (SPA navigation / shared link), apply it to state
  useEffect(() => {
    if (!isWatchesView) return
    const p = new URLSearchParams(location.search)
    if (p.get('sort') === 'newest') setSortBy('date_desc')
  }, [location.search]) // only re-run when sort changes

  // Sync sortBy back to URL (with guard to avoid infinite loop)
  useEffect(() => {
    if (!isWatchesView) return
    const current = new URLSearchParams(location.search)
    const currentParam = current.get('sort') || ''
    const desiredParam = sortBy === 'date_desc' ? 'newest' : ''
    if (currentParam === desiredParam) return // already in sync
    if (desiredParam) current.set('sort', desiredParam)
    else current.delete('sort')
    const newSearch = current.toString()
    navigate(location.pathname + (newSearch ? '?' + newSearch : ''), { replace: true })
  }, [sortBy]) // only re-run when sort changes
  const [filterSourceType, setFilterSourceType] = useState('')
  const [filterReadyToShip, setFilterReadyToShip] = useState(false)
  const [activeTab, setActiveTab] = useState('available')
  const [filterShipping, setFilterShipping] = useState('') // jewellery only
  const [shipIds, setShipIds] = useState(null)

  // One request for all jewellery, only on pages that can show jewellery
  const canShowJewellery = !lockedCategory || lockedCategory === 'Jewellery'
  useEffect(() => {
    if (!canShowJewellery) return
    let cancelled = false
    fetch('/api/jewellery-shipping?list=1')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!cancelled && Array.isArray(d?.available_to_ship)) setShipIds(new Set(d.available_to_ship.map(String))) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [canShowJewellery])

  const showShippingFilter = !!shipIds && (lockedCategory === 'Jewellery' || (!lockedCategory && filterCategory === 'Jewellery'))
  const activeShipping = showShippingFilter ? filterShipping : ''
  // "Preorders" tab, Jewellery page only: pieces posted by agents (no SKU)
  const preordersOnly = lockedCategory === 'Jewellery' && activeTab === 'preorders'

  // UI state
  const [visibleCount, setVisibleCount] = useState(40)
  const sentinelRef = useRef(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [filterNewOnly, setFilterNewOnly] = useState(false)
  const [expanded, setExpanded] = useState({ category: true, brand: true, condition: true, availability: true, price: true, jewType: true, year: true, sourceType: true })
  const [showAllConds, setShowAllConds] = useState(false)

  function toggleSec(k) { setExpanded(e => ({ ...e, [k]: !e[k] })) }

  // Availability list: the two jewellery shipping options are choices in it, so picking one replaces the others
  function selectShipping(val) {
    setFilterShipping(val); setFilterStatus('available'); setFilterNewOnly(false); setActiveTab('available')
  }

  function selectTab(tab) {
    setFilterShipping('')
    setActiveTab(tab)
    setFilterNewOnly(tab === 'new')
    if (tab === 'all') setFilterStatus('')
    else if (tab === 'available' || tab === 'preorders') setFilterStatus('available')
    else if (tab === 'reserved') setFilterStatus('reserved')
    else if (tab === 'new') setFilterStatus('')
    setVisibleCount(40)
  }

  const fetchWatches = useCallback(async () => {
    let q = supabase.from('products').select('*, product_images(url, position)').order('created_at', { ascending: false })
    q = applyBrandFilter(q, filterBrand, lockedCategory)
    // Consignment view: pieces on a Consignment sales order that is not fully invoiced (the sync only flags those). Their status is 'sold'
    // (reserved by the order), so this view ignores status.
    if (filterStatus === 'consignment') q = q.eq('is_consignment', true)
    else if (filterStatus) q = q.eq('status', filterStatus)
    else q = q.neq('status', 'sold')
    if (lockedCategory === 'Bags') {
      if (filterCategory) q = q.eq('category', filterCategory)
      else q = q.in('category', BAGS_CATEGORIES)
    } else if (lockedCategory) {
      q = q.eq('category', lockedCategory)
    } else if (filterCategory) {
      q = q.eq('category', filterCategory)
    }
    if (filterMetal) q = q.eq('metal_type', filterMetal)
    if (filterSize) q = q.eq('item_size', filterSize)

    const now = new Date().toISOString()
    let pq = supabase.from('preorders').select('*').order('created_at', { ascending: false }).limit(500)
      .or(`expires_at.is.null,expires_at.gte.${now}`)
    pq = applyBrandFilter(pq, filterBrand, lockedCategory)
    if (filterStatus === 'consignment') pq = pq.limit(0) // preorders are never consignment
    else if (filterStatus) pq = pq.eq('status', filterStatus)
    else pq = pq.neq('status', 'sold')
    if (lockedCategory === 'Bags') {
      if (filterCategory) pq = pq.eq('category', filterCategory)
      else pq = pq.in('category', BAGS_CATEGORIES)
    } else if (lockedCategory) {
      pq = pq.eq('category', lockedCategory)
    } else if (filterCategory) {
      pq = pq.eq('category', filterCategory)
    }
    if (filterMetal) pq = pq.eq('metal_type', filterMetal)
    if (filterSize) pq = pq.eq('item_size', filterSize)
    if (filterAgent) pq = pq.eq('posted_by', filterAgent)

    const [{ data: products, error: prodErr }, { data: preorderData, error: preorderErr }] = await Promise.all([q, pq])
    if (prodErr) console.error('[DealerCatalog] products query error:', prodErr)
    if (preorderErr) console.error('[DealerCatalog] preorders query error:', preorderErr)

    // Fetch main images for preorders separately (avoids lateral-join timeout).
    // Batch IDs in groups of 100 to stay within URL length limits.
    let preordersWithImages = preorderData || []
    if (preordersWithImages.length > 0) {
      const ids = preordersWithImages.map(p => p.id)
      const BATCH = 100
      const batches = []
      for (let i = 0; i < ids.length; i += BATCH) {
        batches.push(
          supabase.from('preorder_images')
            .select('preorder_id, url, position')
            .in('preorder_id', ids.slice(i, i + BATCH))
            .order('position', { ascending: true })
        )
      }
      const results = await Promise.all(batches)
      const byPreorder = {}
      for (const { data } of results) {
        for (const img of (data || [])) {
          // Keep only the lowest-position image per preorder (the thumbnail)
          if (!byPreorder[img.preorder_id]) byPreorder[img.preorder_id] = [img]
        }
      }
      preordersWithImages = preordersWithImages.map(p => ({ ...p, preorder_images: byPreorder[p.id] || [] }))
    }

    const byDate = (a, b) => new Date(b.created_at) - new Date(a.created_at)
    const merged = [
      ...(products || []).sort(byDate),
      ...preordersWithImages.map(p => ({ ...p, product_images: p.preorder_images || [], _isPreorder: true })).sort(byDate),
    ]
    setWatches(merged)
    setLoading(false)
  }, [filterBrand, filterStatus, filterCategory, filterMetal, filterSize, lockedCategory, filterAgent])

  useEffect(() => { fetchWatches() }, [fetchWatches])

  useEffect(() => {
    if (!profile?.id) return
    supabase.from('saved_items').select('product_id').eq('user_id', profile.id)
      .then(({ data }) => setSavedIds(new Set((data || []).map(r => r.product_id))))
  }, [profile?.id])

  async function toggleSave(e, productId) {
    e.stopPropagation(); e.preventDefault()
    if (!profile?.id) return
    if (savedIds.has(productId)) {
      setSavedIds(prev => { const s = new Set(prev); s.delete(productId); return s })
      await supabase.from('saved_items').delete().eq('user_id', profile.id).eq('product_id', productId)
    } else {
      setSavedIds(prev => new Set([...prev, productId]))
      await supabase.from('saved_items').insert({ user_id: profile.id, product_id: productId })
    }
  }

  useEffect(() => {
    setFilterBrand(''); setFilterCond(''); setFilterMetal('')
    setFilterSize(''); setFilterJewelleryType(''); setFilterCategory('')
    setSearch(''); setVisibleCount(40); setFilterShipping('')
    setActiveTab(t => (t === 'preorders' || (t === 'reserved' && lockedCategory === 'Jewellery') ? 'available' : t))
    if (lockedCategory === 'Jewellery') setFilterStatus(v => (v === 'reserved' ? 'available' : v))
  }, [location.pathname])

  useEffect(() => {
    const p = new URLSearchParams(location.search)
    setFilterBrand(p.get('brand') || '')
    if (lockedCategory === 'Jewellery') setFilterJewelleryType(p.get('type') || '')
    if (lockedCategory === 'Bags') setFilterCategory(p.get('type') || '')
  }, [location.search])

  useEffect(() => {
    const sub = supabase.channel('products-catalog')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, fetchWatches)
      .subscribe()
    return () => supabase.removeChannel(sub)
  }, [fetchWatches])

  const cutoff = useMemo(() => new Date(Date.now() - SEVEN_DAYS), [])

  const uniqueConditions = useMemo(() =>
    [...new Set(watches.map(w => w.condition).filter(Boolean))].sort(),
    [watches]
  )

  const filtered = watches
    .filter(w => {
      if (filterNewOnly && new Date(w.created_at) < cutoff) return false
      if (filterCond && w.condition !== filterCond) return false
      if (filterJewelleryType && inferJewelleryType(w) !== filterJewelleryType) return false
      const effectivePrice = isB2C
        ? (applyB2CMarkup(w.price_eur, { category: w.category, costEur: w.cost_eur, b2cPriceEur: w.b2c_price_eur }) || 0)
        : (dealerPriceEur(w) || 0)
      if (filterPriceMin > 1000 && effectivePrice < filterPriceMin) return false
      if (filterPriceMax < 150000 && effectivePrice > filterPriceMax) return false
      if (filterYearMin && w.year && Number(w.year) < Number(filterYearMin)) return false
      if (filterYearMax && w.year && Number(w.year) > Number(filterYearMax)) return false
      if (filterSourceType === 'express' && !w.zoho_item_id) return false
      if (filterSourceType === 'sourced' && w.zoho_item_id) return false
      if (filterReadyToShip && !w.ready_to_ship) return false
      if (preordersOnly && !w._isPreorder) return false
      if (activeShipping && jewelleryShipping(w, shipIds) !== activeShipping) return false
      if (!search) return true
      const q = search.toLowerCase()
      return w.model?.toLowerCase().includes(q) || w.reference?.toLowerCase().includes(q) || w.brand?.toLowerCase().includes(q)
    })
    .sort((a, b) => {
      const aP = isB2C ? (applyB2CMarkup(a.price_eur, { category: a.category, costEur: a.cost_eur, b2cPriceEur: a.b2c_price_eur }) || 0) : (dealerPriceEur(a) || 0)
      const bP = isB2C ? (applyB2CMarkup(b.price_eur, { category: b.category, costEur: b.cost_eur, b2cPriceEur: b.b2c_price_eur }) || 0) : (dealerPriceEur(b) || 0)
      if (sortBy === 'date_desc') return new Date(b.created_at) - new Date(a.created_at)
      if (sortBy === 'price_asc') return aP - bP
      if (sortBy === 'price_desc') return bP - aP
      if (sortBy === 'sku_asc' || sortBy === 'sku_desc') {
        const aSku = parseInt(a.reference, 10)
        const bSku = parseInt(b.reference, 10)
        const aValid = !Number.isNaN(aSku)
        const bValid = !Number.isNaN(bSku)
        if (!aValid && !bValid) return 0
        if (!aValid) return 1 // non-numeric SKUs sort last regardless of direction
        if (!bValid) return -1
        return sortBy === 'sku_asc' ? aSku - bSku : bSku - aSku
      }
      return 0
    })

  const paginated = filtered.slice(0, visibleCount)

  useEffect(() => setVisibleCount(40), [
    filterBrand, filterCond, filterStatus, search, sortBy,
    filterPriceMin, filterPriceMax, filterYearMin, filterYearMax,
    filterJewelleryType, filterMetal, filterSize, filterNewOnly, filterSourceType, filterReadyToShip, activeShipping, preordersOnly
  ])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) setVisibleCount(v => v + 40)
    }, { threshold: 0.1 })
    observer.observe(el)
    return () => observer.disconnect()
  }, [filtered.length, visibleCount])

  // Tab counts from full loaded data (before client filters)
  const allWatchesCount = watches.length
  const readyToShipCount = watches.filter(w => w.ready_to_ship).length
  const shipNowCount = showShippingFilter ? watches.filter(w => jewelleryShipping(w, shipIds) === SHIP_NOW).length : 0
  const shipLaterCount = showShippingFilter ? watches.filter(w => jewelleryShipping(w, shipIds) === SHIP_LATER).length : 0
  const availableCount = watches.filter(w => w.status === 'available').length
  const newArrivalsCount = watches.filter(w => new Date(w.created_at) > cutoff).length
  const reservedCount = watches.filter(w => w.status === 'reserved').length

  // Hero image: pick first available product with image
  const heroImgUrl = useMemo(() => {
    const w = watches.find(item => item.status === 'available' && item.product_images?.length > 0)
    if (!w) return null
    return [...(w.product_images)].sort((a,b) => a.position - b.position)[0]?.url
  }, [watches])

  function clearAllFilters() {
    if (!lockedCategory) setFilterCategory('')
    setFilterBrand(''); setFilterCond(''); setFilterMetal('')
    setFilterSize(''); setFilterJewelleryType('')
    setSearch(''); setSortBy(''); setFilterPriceMin(1000); setFilterPriceMax(150000)
    setFilterYearMin(''); setFilterYearMax('')
    setFilterNewOnly(false)
    setFilterStatus('available')
    setActiveTab('available')
    setFilterSourceType('')
    setFilterReadyToShip(false)
    setFilterShipping('')
  }

  const hasActiveFilters = filterBrand || filterCond || filterMetal || filterSize ||
    filterJewelleryType || search || sortBy || filterPriceMin > 1000 || filterPriceMax < 150000 ||
    filterYearMin || filterYearMax || filterNewOnly || (!lockedCategory && filterCategory) || filterSourceType || filterReadyToShip || activeShipping || preordersOnly

  const brandOptions = brandOptionsFor(lockedCategory)

  const TABS = [
    { key: 'all', label: 'All Inventory', count: allWatchesCount },
    { key: 'available', label: 'Available Now', count: availableCount },
    { key: 'new', label: 'New Arrivals', count: newArrivalsCount },
    // Jewellery: Preorders instead of Reserved (nothing marks jewellery as reserved; the sync marks held pieces as sold)
    lockedCategory === 'Jewellery'
      ? { key: 'preorders', label: 'Preorders', count: watches.filter(w => w._isPreorder).length }
      : { key: 'reserved', label: 'Reserved', count: reservedCount },
  ]

  return (
    <div className="page">
      <Topbar />

      {/* Full-width search bar */}
      <div className="catalog-searchbar">
        <div className="catalog-searchbar-inner">
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" className="csb-icon">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            className="csb-input"
            placeholder="Search by brand, model, reference or keyword..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button className="csb-btn">
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
            </svg>
          </button>
        </div>
        <button className="csb-wtb" onClick={() => navigate('/agent')}>
          <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M7 17L17 7M17 7H7M17 7v10"/></svg>
          Submit WTB Request
        </button>
      </div>

      {/* Mobile filter bar */}
      <div className="mobile-filter-bar">
        <button className="filter-trigger-btn" onClick={() => setDrawerOpen(true)}>
          <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><line x1="3" y1="6" x2="21" y2="6"/><line x1="7" y1="12" x2="17" y2="12"/><line x1="11" y1="18" x2="13" y2="18"/></svg>
          Filters
        </button>
        <input className="mobile-search" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        <span className="results-count"><strong>{filtered.length}</strong></span>
      </div>

      {/* Mobile filter drawer */}
      {drawerOpen && (
        <div className="filter-drawer-bg" onClick={() => setDrawerOpen(false)}>
          <div className="filter-drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-header">
              <span className="drawer-title">Filters</span>
              <button className="drawer-close" onClick={() => setDrawerOpen(false)}>✕</button>
            </div>
            <div className="drawer-section">
              <div className="drawer-label">Brand</div>
              <select value={filterBrand} onChange={e => setFilterBrand(e.target.value)}>
                <option value="">All brands</option>
                {brandOptions.map(b => <option key={b}>{b}</option>)}
              </select>
            </div>
            <div className="drawer-section">
              <div className="drawer-label">Condition</div>
              <select value={filterCond} onChange={e => setFilterCond(e.target.value)}>
                <option value="">All conditions</option>
                {uniqueConditions.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="drawer-section">
              <div className="drawer-label">Availability</div>
              <select value={preordersOnly ? 'preorders' : (activeShipping || filterStatus)} onChange={e => {
                const v = e.target.value
                if (v === 'preorders') selectTab('preorders')
                else if (v === SHIP_NOW || v === SHIP_LATER) selectShipping(v)
                else { setFilterShipping(''); setFilterStatus(v); if (preordersOnly) setActiveTab(v === 'available' || v === 'reserved' ? v : 'all') }
              }}>
                <option value="available">Available</option>
                {showShippingFilter && <option value={SHIP_NOW}>{SHIP_NOW}</option>}
                {showShippingFilter && <option value={SHIP_LATER}>{SHIP_LATER}</option>}
                {lockedCategory === 'Jewellery' && <option value="preorders">Preorders</option>}
                {lockedCategory !== 'Jewellery' && <option value="reserved">Reserved</option>}
                {!isB2C && <option value="consignment">Consignment</option>}
                <option value="">All status</option>
              </select>
            </div>
            <div className="drawer-section">
              <div className="drawer-label">Price range (EUR)</div>
              <div style={{ display:'flex', gap:8, alignItems:'center', marginTop:4 }}>
                <input type="number" placeholder="Min" value={filterPriceMin} onChange={e => setFilterPriceMin(e.target.value)} />
                <span className="price-sep">—</span>
                <input type="number" placeholder="Max" value={filterPriceMax} onChange={e => setFilterPriceMax(e.target.value)} />
              </div>
            </div>
            <div className="drawer-section">
              <div className="drawer-label">Sort</div>
              <select value={sortBy} onChange={e => setSortBy(e.target.value)}>
                <option value="">Default</option>
                <option value="date_desc">Newest First</option>
                <option value="price_asc">Price: Low → High</option>
                <option value="price_desc">Price: High → Low</option>
                <option value="sku_desc">SKU: High → Low</option>
                <option value="sku_asc">SKU: Low → High</option>
              </select>
            </div>
            {(profile?.role === 'agent' || profile?.role === 'admin') && (
              <div className="drawer-section">
                <div className="drawer-label">Listing Type</div>
                <select value={filterSourceType} onChange={e => setFilterSourceType(e.target.value)}>
                  <option value="">All Listings</option>
                  <option value="express">Express</option>
                  <option value="sourced">Sourced</option>
                </select>
              </div>
            )}
            {lockedCategory !== 'Bags' && lockedCategory !== 'Jewellery' && (
              <div className="drawer-section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div className="drawer-label" style={{ marginBottom: 0 }}>Ready to Ship</div>
                <div onClick={() => setFilterReadyToShip(v => !v)} style={{ cursor: 'pointer', width: 30, height: 16, borderRadius: 8, background: filterReadyToShip ? '#b8965a' : '#d8d4ce', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
                  <div style={{ position: 'absolute', top: 2, left: filterReadyToShip ? 14 : 2, width: 12, height: 12, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 2px rgba(0,0,0,0.2)' }} />
                </div>
              </div>
            )}
            <button className="drawer-apply" onClick={() => setDrawerOpen(false)}>Apply Filters</button>
          </div>
        </div>
      )}

      {/* Sidebar + content */}
      <div className="catalog-layout">

        {/* Sticky sidebar */}
        <aside className="catalog-sidebar">
          <div className="sidebar-header-row">
            <span className="sidebar-header-title">FILTERS</span>
            {hasActiveFilters && (
              <button className="sidebar-clear" onClick={clearAllFilters}>Clear all</button>
            )}
          </div>

          {/* Category */}
          {!lockedCategory && (
            <div className="sidebar-acc-section">
              <SectionHeader label="Category" open={expanded.category} onToggle={() => toggleSec('category')} />
              {expanded.category && (
                <div className="sidebar-acc-body">
                  <select value={filterCategory} onChange={e => { setFilterCategory(e.target.value); setFilterBrand(''); setFilterCond(''); setFilterJewelleryType('') }}>
                    <option value="">All Categories</option>
                    <option>Watches</option>
                    <option>Jewellery</option>
                    <option>Bags</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Bags sub-category */}
          {lockedCategory === 'Bags' && (
            <div className="sidebar-acc-section">
              <SectionHeader label="Type" open={expanded.category} onToggle={() => toggleSec('category')} />
              {expanded.category && (
                <div className="sidebar-acc-body">
                  <select value={filterCategory} onChange={e => { setFilterCategory(e.target.value); setFilterBrand('') }}>
                    <option value="">All</option>
                    <option>Bags</option><option>Accessories</option><option>Shoes</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Brand */}
          <div className="sidebar-acc-section">
            <SectionHeader label="Brand" open={expanded.brand} onToggle={() => toggleSec('brand')} count={filterBrand ? 1 : 0} />
            {expanded.brand && (
              <div className="sidebar-acc-body">
                <select value={filterBrand} onChange={e => setFilterBrand(e.target.value)}>
                  <option value="">All brands</option>
                  {brandOptions.map(b => <option key={b}>{b}</option>)}
                </select>
              </div>
            )}
          </div>

          {/* Listing Type — agents/admins only */}
          {(profile?.role === 'agent' || profile?.role === 'admin') && (
            <div className="sidebar-acc-section">
              <SectionHeader label="Listing Type" open={expanded.sourceType} onToggle={() => toggleSec('sourceType')} count={filterSourceType ? 1 : 0} />
              {expanded.sourceType && (
                <div className="sidebar-acc-body">
                  {[
                    { val: '', label: 'All Listings' },
                    { val: 'express', label: 'Express' },
                    { val: 'sourced', label: 'Sourced' },
                  ].map(opt => (
                    <label key={opt.val} className="sidebar-radio-row">
                      <input type="radio" name="srctype" checked={filterSourceType === opt.val} onChange={() => setFilterSourceType(opt.val)} />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Ready to Ship — watches only */}
          {lockedCategory !== 'Bags' && lockedCategory !== 'Jewellery' && (
          <div className="sidebar-acc-section">
            <div className="sidebar-acc-header" style={{ cursor: 'pointer' }} onClick={() => setFilterReadyToShip(v => !v)}>
              <span>Ready to Ship</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ width: 30, height: 16, borderRadius: 8, background: filterReadyToShip ? '#b8965a' : '#d8d4ce', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
                  <div style={{ position: 'absolute', top: 2, left: filterReadyToShip ? 14 : 2, width: 12, height: 12, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 2px rgba(0,0,0,0.2)' }} />
                </div>
              </div>
            </div>
          </div>
          )}

          {/* Condition */}
          <div className="sidebar-acc-section">
            <SectionHeader label="Condition" open={expanded.condition} onToggle={() => toggleSec('condition')} count={filterCond ? 1 : 0} />
            {expanded.condition && (
              <div className="sidebar-acc-body">
                <label className="sidebar-radio-row">
                  <input type="radio" name="cond" checked={filterCond === ''} onChange={() => setFilterCond('')} />
                  <span>All conditions</span>
                </label>
                {(showAllConds ? uniqueConditions : uniqueConditions.slice(0, 4)).map(cond => (
                  <label key={cond} className="sidebar-radio-row">
                    <input type="radio" name="cond" checked={filterCond === cond} onChange={() => setFilterCond(cond)} />
                    <span title={cond}>{cond.length > 22 ? cond.slice(0, 22) + '…' : cond}</span>
                  </label>
                ))}
                {uniqueConditions.length > 4 && (
                  <button className="sidebar-viewall-btn" onClick={() => setShowAllConds(v => !v)}>
                    {showAllConds ? 'View less' : `View all (${uniqueConditions.length})`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Jewellery type */}
          {lockedCategory === 'Jewellery' && (
            <div className="sidebar-acc-section">
              <SectionHeader label="Type" open={expanded.jewType} onToggle={() => toggleSec('jewType')} />
              {(expanded.jewType ?? true) && (
                <div className="sidebar-acc-body">
                  <select value={filterJewelleryType} onChange={e => { setFilterJewelleryType(e.target.value); setFilterSize('') }}>
                    <option value="">All types</option>
                    <option>Rings</option><option>Bracelets</option><option>Necklaces</option><option>Earrings</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Availability */}
          <div className="sidebar-acc-section">
            <SectionHeader label="Availability" open={expanded.availability} onToggle={() => toggleSec('availability')} />
            {expanded.availability && (
              <div className="sidebar-acc-body">
                {[
                  { val: 'available', label: 'Available Now', count: availableCount },
                  ...(showShippingFilter ? [
                    { ship: SHIP_NOW, label: SHIP_NOW, count: shipNowCount },
                    { ship: SHIP_LATER, label: SHIP_LATER, count: shipLaterCount },
                  ] : []),
                  { val: '', label: 'All Inventory', count: allWatchesCount },
                  ...(lockedCategory !== 'Jewellery' ? [{ val: 'reserved', label: 'Reserved', count: reservedCount }] : []),
                ].map(opt => (
                  <label key={opt.label} className="sidebar-radio-row">
                    <input type="radio" name="avail" checked={opt.ship ? activeShipping === opt.ship : (filterStatus === opt.val && !filterNewOnly && !activeShipping && !preordersOnly)}
                      onChange={() => { if (opt.ship) return selectShipping(opt.ship); setFilterShipping(''); setFilterStatus(opt.val); setFilterNewOnly(false); setActiveTab(opt.val === 'available' ? 'available' : opt.val === '' ? 'all' : 'reserved') }} />
                    <span>{opt.label}</span>
                    <span className="sidebar-check-count">{opt.count}</span>
                  </label>
                ))}
                {!isB2C && (
                  <label className="sidebar-radio-row">
                    <input type="radio" name="avail" checked={filterStatus === 'consignment'}
                      onChange={() => { setFilterShipping(''); setFilterStatus('consignment'); setFilterNewOnly(false); setActiveTab('all') }} />
                    <span>Consignment</span>
                  </label>
                )}
                <label className="sidebar-radio-row">
                  <input type="radio" name="avail" checked={filterNewOnly}
                    onChange={() => { setFilterShipping(''); setFilterNewOnly(true); setFilterStatus(''); setActiveTab('new') }} />
                  <span>New Arrivals</span>
                  <span className="sidebar-check-count">{newArrivalsCount}</span>
                </label>
              </div>
            )}
          </div>

          {/* Year */}
          <div className="sidebar-acc-section">
            <SectionHeader label="Year" open={expanded.year} onToggle={() => toggleSec('year')} count={(filterYearMin || filterYearMax) ? 1 : 0} />
            {expanded.year && (
              <div className="sidebar-acc-body">
                <div className="sidebar-year-range">
                  <input type="number" placeholder="Min" min="1900" max="2030" value={filterYearMin} onChange={e => setFilterYearMin(e.target.value)} />
                  <span className="sidebar-range-dash">—</span>
                  <input type="number" placeholder="Max" min="1900" max="2030" value={filterYearMax} onChange={e => setFilterYearMax(e.target.value)} />
                </div>
              </div>
            )}
          </div>

          {/* Price */}
          <div className="sidebar-acc-section">
            <SectionHeader label="Price (EUR)" open={expanded.price} onToggle={() => toggleSec('price')} count={(filterPriceMin > 1000 || filterPriceMax < 150000) ? 1 : 0} />
            {expanded.price && (
              <div className="sidebar-acc-body" style={{ paddingBottom: 14 }}>
                <PriceSlider
                  minVal={filterPriceMin}
                  maxVal={filterPriceMax}
                  onMinChange={setFilterPriceMin}
                  onMaxChange={setFilterPriceMax}
                />
              </div>
            )}
          </div>

          {/* Apply button */}
          <div className="sidebar-apply-wrap">
            <div className="sidebar-results-note">{filtered.length} items found</div>
            <button className="sidebar-apply-btn" onClick={() => {}}>Apply Filters</button>
          </div>
        </aside>

        {/* Main content */}
        <div className="catalog-content">

          {/* Hero */}
          {!loading && (
            <div className="catalog-hero" style={{ backgroundImage: `url(${process.env.PUBLIC_URL}/background.png)`, backgroundSize: 'cover', backgroundPosition: 'right bottom', backgroundRepeat: 'no-repeat' }}>
              <div className="hero-gradient-overlay" />
              <div className="hero-left">
                <div className="hero-eyebrow">
                  WELCOME BACK, {profile?.full_name ? profile.full_name.split(' ')[0].toUpperCase() : 'DEALER'} 👋
                </div>
                <h2 className="hero-headline">Source with confidence.</h2>
                <p className="hero-sub">
                  Access <strong>{availableCount}+</strong> pieces of authenticated luxury inventory<br />
                  from our trusted global network.
                </p>
                <div className="hero-trust-badges">
                  {TRUST_BADGES.map(b => (
                    <div key={b.label} className="hero-trust-badge">
                      <div className="hero-trust-icon">{b.icon}</div>
                      <div>
                        <div className="hero-trust-label">{b.label}</div>
                        <div className="hero-trust-sub">{b.sub}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Quick-filter tabs */}
          <div className="catalog-tabs-bar">
            <div className="catalog-tabs">
              {TABS.map(tab => (
                <button
                  key={tab.key}
                  className={`ctab ${activeTab === tab.key ? 'active' : ''}`}
                  onClick={() => selectTab(tab.key)}
                >
                  {tab.label}
                  <span className="ctab-count">{tab.count}</span>
                </button>
              ))}
            </div>
            <div className="ctab-sortby">
              <span className="ctab-sort-label">Sort by</span>
              <select value={sortBy} onChange={e => setSortBy(e.target.value)}>
                <option value="">Default</option>
                <option value="date_desc">Newest First</option>
                <option value="price_asc">Price: Low → High</option>
                <option value="price_desc">Price: High → Low</option>
                <option value="sku_desc">SKU: High → Low</option>
                <option value="sku_asc">SKU: Low → High</option>
              </select>
            </div>
          </div>

          {/* Grid */}
          {loading ? (
            <div className="watch-grid">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="watch-card-skeleton">
                  <div className="sk-img skeleton" />
                  <div className="sk-body">
                    <div className="sk-brand skeleton" />
                    <div className="sk-model skeleton" />
                    <div className="sk-ref skeleton" />
                    <div className="sk-foot">
                      <div className="sk-price skeleton" />
                      <div className="sk-badge skeleton" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state empty-state--catalog">
              <svg className="empty-state-icon" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" />
                <path d="M8.5 11h5" />
              </svg>
              <div className="empty-state-title">
                {hasActiveFilters ? 'No items match your filters' : 'No items available right now'}
              </div>
              <div className="empty-state-text">
                {hasActiveFilters
                  ? 'Try removing a filter or widening the price range.'
                  : 'New pieces are added regularly. Please check back soon.'}
              </div>
              {hasActiveFilters && (
                <button className="btn btn-dark" onClick={clearAllFilters}>
                  Clear all filters
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="watch-grid">
                {paginated.map(w => {
                  const waMsg = encodeURIComponent(`Hi, I'm interested in the ${w.brand} ${w.model}${w.reference ? ` (Ref. ${cleanRef(w.reference)})` : ''}. Is it still available?`)
                  const waNum = WA_NUMBERS[w.category] || '18488639660'
                  const shipText = jewelleryShipping(w, shipIds)
                  const shipColor = shipText === SHIP_NOW ? '#0f766e' : '#d97706' // same colors as the detail page

                  return (
                    <div className="watch-card" key={w.id}>
                      <a className="card-img-wrap" href={`/catalog/${toSlug(w)}`} onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return; e.preventDefault(); navigate(`/catalog/${toSlug(w)}`); }}>
                        <CardImages watch={w} />
                        {w.ready_to_ship && w.category !== 'Bags' && w.category !== 'Jewellery' && <span className="card-badge card-badge-ready">Ready to ship</span>}
                        <button
                          className="card-bookmark"
                          onClick={e => toggleSave(e, w.id)}
                          title={savedIds.has(w.id) ? 'Remove from saved' : 'Save'}
                          style={savedIds.has(w.id) ? { color: '#b8965a', borderColor: '#b8965a', background: '#fff' } : {}}
                        >
                          <svg width="13" height="13" fill={savedIds.has(w.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
                          </svg>
                        </button>
                      </a>
                      <a className="card-body" href={`/catalog/${toSlug(w)}`} onClick={e => { e.preventDefault(); navigate(`/catalog/${toSlug(w)}`); }}>
                        <div className="card-brand">{w.brand}</div>
                        <div className="card-model">{w.model}</div>
                        {!w._isPreorder && <div className="card-ref">{cleanRef(w.reference) ? `Ref. ${cleanRef(w.reference)}` : '—'}</div>}
                        <div className="card-meta">
                          {shortenCond(w.condition) && <span className="card-cond-pill">{shortenCond(w.condition)}</span>}
                          {w.scope_of_delivery && <span className="card-cond-pill" style={{ marginLeft: 4, background: 'var(--surface2)', color: 'var(--text-muted)', border: '1px solid var(--border-light)' }}>{w.scope_of_delivery}</span>}
                        </div>
                        {shipText && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
                            <div style={{ width: 7, height: 7, borderRadius: '50%', background: shipColor, flexShrink: 0 }} />
                            <span style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: shipColor }}>{shipText}</span>
                          </div>
                        )}
                      </a>
                      <div className="card-price-row">
                        <div className="card-price-block">
                          <div className="card-price">{fmtPrice(w, currency, rate, isB2C)}</div>
                        </div>
                        <div className="card-cta">
                          <a className="btn-wa" href={`https://wa.me/${waNum}?text=${waMsg}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>
                            {WA_SVG}
                          </a>
                          <a className="btn-inquire" href={`/catalog/${toSlug(w)}`} onClick={e => { e.preventDefault(); navigate(`/catalog/${toSlug(w)}`); }}>Inquire</a>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
              {visibleCount < filtered.length && (
                <div ref={sentinelRef} style={{ height: 60, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div className="spinner" />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom sections */}
      <div className="catalog-bottom">
        <div className="catalog-bottom-inner">
          <div className="cb-col cb-why">
            <div className="cb-title">Why Dealers Choose Us</div>
            {WHY_ITEMS.map(item => (
              <div key={item.title} className="cb-item">
                <div className="cb-item-icon">✓</div>
                <div>
                  <div className="cb-item-title">{item.title}</div>
                  <div className="cb-item-sub">{item.sub}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="cb-col cb-cta">
            <div className="cb-title">Need Something Specific?</div>
            <p className="cb-desc">
              Our global network can source rare and hard-to-find pieces for your collection or clients.
            </p>
            <button className="btn btn-dark" onClick={() => navigate('/agent')} style={{ marginTop: 16 }}>
              Submit WTB Request
              <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" style={{ marginLeft: 4 }}><path d="M7 17L17 7M17 7H7M17 7v10"/></svg>
            </button>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  )
}
