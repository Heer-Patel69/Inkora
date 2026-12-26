const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const sharp = require('sharp')
const { PDFDocument } = require('pdf-lib')

process.env.INKORA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-v33-'))
process.env.PORT = '4865'
process.env.INKORA_ADMIN = 'v33-admin-secret-key'

let clock = Date.parse('2026-12-16T06:00:00Z')
Date.now = () => clock

const { server, db } = require('../server')
const { composeGroupPdfWithMeta, formatBundleRef } = require('../print-layout')
const ownerService = require('../owner-service')
const host = 'http://127.0.0.1:4865/'

function makeClient() {
  let cookie = ''
  return {
    async raw(url, opts = {}) {
      const r = await fetch(host.replace(/\/$/, '') + url, { ...opts, headers: { cookie, 'X-InkOra': '1', ...(opts.headers || {}) } })
      if (r.headers.has('set-cookie')) cookie = r.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
      return r
    },
    async api(action = 'state', obj = {}, expected = 200, shopHeader = 'campus') {
      const r = await this.raw('/api/' + action, {
        method: 'POST',
        headers: { 'X-InkOra-Shop': shopHeader, 'Content-Type': 'application/json' },
        body: action === 'upload' ? obj : JSON.stringify(obj)
      })
      const body = await r.json()
      if (expected !== null) assert.equal(r.status, expected, `${action}: ${body?.error}`)
      return { status: r.status, body }
    },
    async v1(url, method = 'GET', bodyObj = null, expected = 200) {
      const opts = { method, headers: {} }
      if (bodyObj !== null) {
        opts.headers['Content-Type'] = 'application/json'
        opts.body = JSON.stringify(bodyObj)
      }
      const r = await this.raw(url, opts)
      const txt = await r.text()
      const data = r.headers.get('content-type')?.includes('application/json') ? JSON.parse(txt) : txt
      if (expected !== null) assert.equal(r.status, expected, `${method} ${url}: ${data?.error || txt}`)
      return data
    }
  }
}

async function pdfBytes(pages = 1) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage().drawText(`PrintFlix P${i + 1}`)
  return Buffer.from(await doc.save())
}

async function pngBytes() {
  return sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 190, b: 232 } } }).png().toBuffer()
}

async function loginOtp(c, login) {
  const { body } = await c.api('otp', { login })
  await c.api('verify', { code: body.code })
}

test.after(() => { server.close(); db.close() })

test('SM-01..SM-12: SmartMark zero-extra-sheet overlay, display numbers, SmartGap 0-60s & bundle sorting', async () => {
  const owner = makeClient(), buyer = makeClient()
  await loginOtp(owner, 'campus@demo.local')
  await loginOtp(buyer, '9898012345')

  // Reject identification cover sheet attempts
  await owner.v1('/v1/shops/campus/sorting-settings', 'PUT', { identificationSheet: true }, 400)
  await assert.rejects(() => composeGroupPdfWithMeta(async () => pdfBytes(1), { files: [{ id: 'a', pages: [1] }], identificationSheet: true }), { status: 400 })

  // SmartGap 0..60s limit
  await owner.v1('/v1/shops/campus/printers/0/settings', 'PATCH', { postJobDelaySeconds: 65 }, 400)
  const p0 = await owner.v1('/v1/shops/campus/printers/0/settings', 'PATCH', { postJobDelaySeconds: 10 })
  assert.equal(p0.postJobDelaySeconds, 10)

  // Bundle ref suffixes A..Z..AA
  assert.equal(formatBundleRef('0001', 0, 1), '0001')
  assert.equal(formatBundleRef('0001', 0, 4), '0001-A')
  assert.equal(formatBundleRef('0001', 3, 4), '0001-D')
  assert.equal(formatBundleRef('0001', 26, 27), '0001-AA')

  // Transactional displayNumber 9999 -> 10000 wrap-free sequence
  db.prepare('INSERT OR REPLACE INTO shop_display_sequences(shop_id,next_number,updated_at) VALUES(?,?,?)').run('seqtest', 9999, clock)
  assert.equal(ownerService.allocateDisplayNumber(db, 'seqtest'), '9999')
  assert.equal(ownerService.allocateDisplayNumber(db, 'seqtest'), '10000')

  // SmartMark overlay checks: single side (S), multi side (F & L), clean default, no-safe-margin skip
  const f1 = await pdfBytes(1), f3 = await pdfBytes(3)
  const cleanRes = await composeGroupPdfWithMeta(async () => f1, { files: [{ id: 'f1', pages: [1] }], layout: { margin: 5 } }, null, { enabled: true, consent: false, groupRef: '0001-A' })
  assert.equal(cleanRes.markStatus, 'SKIPPED_CLEAN')

  const singleRes = await composeGroupPdfWithMeta(async () => f1, { files: [{ id: 'f1', pages: [1] }], layout: { nup: 8, arrangement: 'REPEAT_PAGE', repeatCount: 8, margin: 5 } }, null, { enabled: true, consent: true, groupRef: '0001-C' })
  assert.equal(singleRes.markStatus, 'APPLIED')
  assert.deepEqual(singleRes.targetSideIndices, [0])
  assert.equal((await PDFDocument.load(singleRes.buffer)).getPageCount(), 1)

  const multiRes = await composeGroupPdfWithMeta(async () => f3, { files: [{ id: 'f3', pages: [1, 2, 3] }], duplex: true, copies: 2, layout: { nup: 1, margin: 5 } }, null, { enabled: true, consent: true, groupRef: '0001-D' })
  assert.equal(multiRes.markStatus, 'APPLIED')
  // 3 content sides * 2 copies + 2 blank duplex backs = 8 total PDF pages; F on side 0, L on content side 5
  assert.equal((await PDFDocument.load(multiRes.buffer)).getPageCount(), 8)
  assert.deepEqual(multiRes.targetSideIndices, [0, 5])

  const noMarginRes = await composeGroupPdfWithMeta(async () => f1, { files: [{ id: 'f1', pages: [1] }], layout: { fit: 'Fill', margin: 0 } }, null, { enabled: true, consent: true, groupRef: '0001-A' })
  assert.equal(noMarginRes.markStatus, 'SKIPPED_NO_SAFE_MARGIN')

  // Order creation allocates displayNumber & bundles, owner confirms sorted & assigns bin
  const upA = await buyer.api('upload', f1), upB = await buyer.api('upload', f3)
  const res = await buyer.api('reserve', {
    shop: 'campus', request: 'sm_ord_1', markConsent: true,
    groups: [
      { name: 'G1', mode: 'B&W', copies: 1, files: [{ id: upA.body.id }] },
      { name: 'G2', mode: 'B&W', copies: 1, files: [{ id: upB.body.id }] }
    ]
  })
  assert.match(res.body.displayNumber, /^\d{4,}$/)
  await buyer.api('pay', { id: res.body.id })

  const bList = await owner.v1(`/v1/shops/campus/orders/${res.body.id}/bundles`)
  assert.equal(bList.bundles.length, 2)
  assert.equal(bList.bundles[0].groupRef, `${res.body.displayNumber}-A`)
  assert.equal(bList.bundles[1].groupRef, `${res.body.displayNumber}-B`)

  const binRes = await owner.v1(`/v1/shops/campus/bundles/${bList.bundles[0].bundleId}/assign-bin`, 'POST', { binId: 'Bin-A2' })
  assert.equal(binRes.binId, 'Bin-A2')
  const confRes = await owner.v1(`/v1/shops/campus/bundles/${bList.bundles[0].bundleId}/confirm`, 'POST', { expectedVersion: binRes.version })
  assert.equal(confRes.sortStatus, 'SORTED')
  await buyer.api('cancel', { id: res.body.id })
})

test('CAT-01..CAT-19: Shop 5-SKU stationery catalog, media sanitization, atomic stock reservation, packing, pickup & production gate', async () => {
  const owner = makeClient(), b1 = makeClient(), b2 = makeClient()
  await loginOtp(owner, 'campus@demo.local')
  await loginOtp(b1, '9898100001')
  await loginOtp(b2, '9898100002')

  // Malicious SVG rejected cleanly
  await owner.v1('/v1/shops/campus/product-media', 'POST', {
    mime: 'image/png',
    contentBase64: Buffer.from('<svg onload="alert(1)"></svg>').toString('base64')
  }, 422)

  // Valid PNG stripped & saved
  const imgBuf = await pngBytes()
  const med = await owner.v1('/v1/shops/campus/product-media', 'POST', {
    mime: 'image/png', contentBase64: imgBuf.toString('base64')
  })
  assert.ok(med.imageAssetId.startsWith('pimg_'))
  const medGet = await owner.raw(med.imageUrl)
  assert.equal(medGet.status, 200)

  // Publish 5 SKUs -> 6th publish rejected with 409 PUBLISHED_LIMIT
  const createdIds = []
  for (let i = 1; i <= 5; i++) {
    const p = await owner.v1('/v1/shops/campus/products', 'POST', {
      name: `Stationery Item ${i}`, category: 'pen_pencil', unitLabel: '1 piece',
      description: 'Blue ink gel pen', pricePaise: 1500, costPaise: 900, stock: i === 1 ? 3 : 10, imageAssetId: i === 1 ? med.imageAssetId : '', publish: true
    })
    createdIds.push(p.id)
  }
  await owner.v1('/v1/shops/campus/products', 'POST', {
    name: 'Sixth Overflow Product', pricePaise: 1000, stock: 5, publish: true
  }, 409)

  // Public slider hides costPaise and shows up to 5 items
  const pubCat = await b1.v1('/v1/public/shops/campus/products')
  assert.equal(pubCat.products.length, 5)
  assert.equal(pubCat.products[0].costPaise, undefined)

  // Stock adjustment & negative stock protection
  const p1Id = createdIds[0]
  const adj = await owner.v1(`/v1/shops/campus/products/${p1Id}/stock-adjustments`, 'POST', { delta: -1, reason: 'Counter sale' })
  assert.equal(adj.stock.available, 2)
  await owner.v1(`/v1/shops/campus/products/${p1Id}/stock-adjustments`, 'POST', { delta: -10, reason: 'Bad' }, 409)

  // Concurrent buyer reservation: b1 buys 2 of remaining 2 -> b2 trying to buy 1 gets 409!
  const pdf = await pdfBytes(2)
  const f1 = await b1.api('upload', pdf), f2 = await b2.api('upload', pdf)
  const est = await b1.api('estimate', { shop: 'campus', groups: [{ mode: 'B&W', copies: 1, files: [{ id: f1.body.id }] }], items: [{ productId: p1Id, quantity: 2 }] })
  assert.equal(est.body.merchandiseSubtotal, 3000)

  const ord1 = await b1.api('reserve', { shop: 'campus', request: 'cat_r1', groups: [{ mode: 'B&W', copies: 1, files: [{ id: f1.body.id }] }], items: [{ productId: p1Id, quantity: 2 }] })
  assert.equal(ord1.body.merchandiseSubtotal, 3000)
  await b2.api('reserve', { shop: 'campus', request: 'cat_r2', groups: [{ mode: 'B&W', copies: 1, files: [{ id: f2.body.id }] }], items: [{ productId: p1Id, quantity: 1 }] }, 409)

  // Print-only still succeeds for b2 while item is sold out!
  const b2PrintOnly = await b2.api('reserve', { shop: 'campus', request: 'cat_p2', groups: [{ mode: 'B&W', copies: 1, files: [{ id: f2.body.id }] }] })
  assert.equal(b2PrintOnly.body.merchandiseSubtotal || 0, 0)
  await b2.api('cancel', { id: b2PrintOnly.body.id })

  // Pay ord1 -> print group finishes -> order waits for item packing before Ready!
  await b1.api('pay', { id: ord1.body.id })
  await owner.api('next', { id: ord1.body.id })
  await owner.api('state') // tick 1 claims printer
  clock += 25000 // let tick 2 finish printing 2 pages
  await owner.api('state')
  const oMid = (await owner.api('state')).body.queue.find(o => o.id === ord1.body.id)
  assert.equal(oMid.groups[0].done, true)
  assert.notEqual(oMid.status, 'Ready') // aggregate readiness holds Ready until items packed!

  // Pack the item -> immediately Ready -> pickup decrements onHand cleanly
  const lineId = oMid.items[0].id
  await owner.v1(`/v1/shops/campus/orders/${ord1.body.id}/items/${lineId}/packing`, 'PATCH', { action: 'PACK' })
  const oReady = (await owner.api('state')).body.queue.find(o => o.id === ord1.body.id)
  assert.equal(oReady.status, 'Ready')
  const custOrd = (await b1.api('state')).body.orders.find(o => o.id === ord1.body.id)
  await owner.api('pickup', { id: ord1.body.id, code: custOrd.code })

  const afterList = await owner.v1('/v1/shops/campus/products')
  const afterP1 = afterList.products.find(x => x.id === p1Id)
  assert.equal(afterP1.stock.onHand, 0)
  assert.equal(afterP1.stock.allocated, 0)

  // Live production gate: INKORA_ENV=production without live checkout flag refuses goods checkout (503)
  const prevEnv = process.env.INKORA_ENV
  try {
    const f4 = await b2.api('upload', pdf)
    process.env.INKORA_ENV = 'production'
    await b2.api('reserve', { shop: 'campus', request: 'cat_prod2', groups: [{ mode: 'B&W', copies: 1, files: [{ id: f4.body.id }] }], items: [{ productId: createdIds[1], quantity: 1 }] }, 503)
  } finally {
    process.env.INKORA_ENV = prevEnv
  }

  // Archive unused products cleanly so subsequent shops/tests stay clean
  for (const pid of createdIds) {
    const cur = (await owner.v1('/v1/shops/campus/products')).products.find(x => x.id === pid)
    if (cur && cur.status !== 'Archived') await owner.v1(`/v1/shops/campus/products/${pid}`, 'PATCH', { status: 'Archived', expectedRevision: cur.productRevision })
  }
})

test('MAP-01..MAP-12 & PC-01..PC-07: OSM Referrer-Policy, coord clearing, partial-tile notice, stationery slider & non-blocking Partner CTA in VM', async () => {
  const owner = makeClient()
  await loginOtp(owner, 'campus@demo.local')

  // Referrer-Policy permits OSM raster tile loading (strict-origin-when-cross-origin)
  const homeRes = await owner.raw('/')
  assert.equal(homeRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin')

  // Reject (0,0) and out-of-range coords, allow clearing coords cleanly
  await owner.api('settings', { name: 'Campus Prints', address: 'Gota, Ahmedabad', pin: '382481', lat: 0, lon: 0, bw: 150, color: 800 }, 400)
  await owner.api('settings', { name: 'Campus Prints', address: 'Gota, Ahmedabad', pin: '382481', lat: '', lon: '', bw: 150, color: 800 })
  const clearedShop = await owner.v1('/v1/public/shops/campus')
  assert.equal(clearedShop.lat, null)
  // Restore valid coords
  await owner.api('settings', { name: 'Campus Prints', address: 'Gota, Ahmedabad', pin: '382481', lat: 23.102, lon: 72.548, bw: 150, color: 800 })

  // VM verification: MAP partial failure never hidden by 1 loaded tile, Partner CTA rules, Stationery Slider
  const nodes = {}
  const el = id => nodes[id] ??= {
    id, innerHTML: '', value: '', checked: false, hidden: false, className: '', style: {}, dataset: {},
    clientWidth: 0, clientHeight: 0, isConnected: true, children: [],
    classList: { add() {}, remove() {}, toggle() { return false } }, addEventListener() {},
    querySelector: s => el(id + ':' + s), querySelectorAll: () => [], append(c) { this.children.push(c) }, remove() {},
    scrollIntoView() {}, focus() {}, insertAdjacentHTML(_, v) { this.innerHTML += v }, setAttribute() {}
  }
  const imgs = []
  function FakeImage(w, h) {
    const im = { width: w, height: h, dataset: {}, id: '', style: {}, hidden: false, isConnected: true, remove() {} }
    imgs.push(im)
    return im
  }
  const ctx = vm.createContext({
    URL, URLSearchParams, File, Image: FakeImage, console, Math, Date, JSON, Number, String, Array, Object, Set, Map, RegExp, Error, Promise, encodeURIComponent,
    document: { documentElement: { lang: 'en' }, body: el('body'), getElementById: id => imgs.find(x => x.id === id) || null, querySelector: el, querySelectorAll: () => [], createElement: () => el('div'), addEventListener() {}, removeEventListener() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { pathname: '/', search: '', origin: host.replace(/\/$/, ''), host: '127.0.0.1:4865', hostname: '127.0.0.1' },
    matchMedia: () => ({ matches: false }),
    BroadcastChannel: function () { this.postMessage = () => {} },
    navigator: { clipboard: { writeText: async () => {} } },
    history: { pushState() {}, replaceState() {} },
    setInterval: () => 0, setTimeout, clearTimeout, requestAnimationFrame: () => 0,
    fetch: (p, options) => fetch((String(p).startsWith('http') ? '' : host.replace(/\/$/, '')) + p, options)
  })
  ctx.window = ctx; ctx.globalThis = ctx
  vm.runInContext(await (await fetch(host + 'icons.js')).text(), ctx)
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8').split('run(async()=>{await sync();render()})')[0], ctx)
  await vm.runInContext('sync()', ctx)

  // Zero-width #atlas container should NOT drop to ocean zoom z=1
  vm.runInContext("mapView=true;cards()", ctx)
  assert.ok(vm.runInContext('viewport.z', ctx) >= 12)
  assert.ok(imgs.length >= 2)
  // Simulate 1 tile failure + 1 tile success -> notice MUST remain visible (Map partially unavailable)
  imgs[0].onerror()
  imgs[1].onload()
  assert.equal(nodes['#mapnotice'].hidden, false)
  assert.ok(nodes['#mapnotice:span']?.textContent?.includes('partially'))

  // Appendix C: Partner CTA visibility across order states
  vm.runInContext("data.phone='9898012345';data.orders=[{id:'O_PEND',shop:'campus',status:'Reserved',amount:200,expires:Date.now()+60000,groups:[{name:'G1',pages:1,colour:0,copies:1,files:[]}]},{id:'O_PAID',shop:'campus',status:'Queued',paid:Date.now(),amount:200,code:'1234',groups:[{name:'G1',pages:1,colour:0,copies:1,files:[]}]}];shops=[{id:'campus',name:'Campus',address:'Gota',pin:'382481',online:true,bw:150,color:800,colour:true,printers:[]}]", ctx)
  vm.runInContext("orders('O_PEND')", ctx)
  assert.equal(nodes.main.innerHTML.includes('Explore Partner Program'), false)
  vm.runInContext("orders('O_PAID')", ctx)
  assert.ok(nodes.main.innerHTML.includes('Know a Xerox shop? Turn that connection into an opportunity.'))

  // Checkout summary passive link (hidden in MANUAL mode, visible in AUTO mode)
  vm.runInContext("selected={...shops[0],automationMode:'AUTO'};step='summary';groups=[{name:'G1',copies:1,mode:'B&W',files:[{id:'f1',pages:2,range:'',colors:''}]}];quote()", ctx)
  assert.ok(nodes['#quote'].innerHTML.includes('Refer a shop. Earn rewards. Explore the Partner Program.'))
  vm.runInContext("selected.automationMode='MANUAL';quote()", ctx)
  assert.equal(nodes['#quote'].innerHTML.includes('partnerPassiveLink'), false)
})
