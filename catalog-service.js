const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const { withTx, recordAudit, emitEvent } = require('./migrations')

const MAX_PUBLISHED_SKUS = 5
const MAX_SKU_QTY = 20
const MAX_ORDER_ITEMS = 50
const VALID_CATEGORIES = ['pen_pencil', 'notebook', 'folder_file', 'stationery_accessory', 'other']

const err = (msg, status = 400, code = 'BAD_REQUEST') => Object.assign(new Error(msg), { status, code })
const check = (ok, msg, status = 400, code = 'BAD_REQUEST') => { if (!ok) throw err(msg, status, code) }

function mediaDir() {
  const dir = path.join(process.env.INKORA_DATA || path.join(__dirname, 'local-data'), 'product-media')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function getCatalogFlags() {
  const env = String(process.env.INKORA_ENV || process.env.NODE_ENV || 'development').toLowerCase()
  const catalogEnabled = process.env.INKORA_STATIONERY_CATALOG !== '0'
  const recommendationsEnabled = catalogEnabled && process.env.INKORA_STATIONERY_RECOMMENDATIONS !== '0'
  const checkoutEnabled = env === 'production'
    ? (catalogEnabled && process.env.INKORA_STATIONERY_CHECKOUT_LIVE === '1')
    : (catalogEnabled && process.env.INKORA_STATIONERY_CHECKOUT !== '0')
  return { catalogEnabled, recommendationsEnabled, checkoutEnabled, maxPublished: MAX_PUBLISHED_SKUS, env }
}

function getShopMerchConfig(db, shopId) {
  const row = db.prepare('SELECT * FROM shop_merchandise_config WHERE shop_id=?').get(shopId)
  return {
    shopId,
    suggestionsEnabled: row ? !!row.suggestions_enabled : true,
    catalogRevision: row ? Number(row.catalog_revision || 1) : 1,
    version: row ? Number(row.version || 1) : 1,
    maxPublished: MAX_PUBLISHED_SKUS
  }
}

function setShopSuggestionsEnabled(db, shopId, enabled, actorCtx, nowFn = Date.now) {
  const cfg = getShopMerchConfig(db, shopId)
  const t = nowFn()
  const nextVer = cfg.version + 1
  const nextCatRev = cfg.catalogRevision + 1
  db.prepare(`
    INSERT INTO shop_merchandise_config(shop_id,suggestions_enabled,catalog_revision,updated_by,updated_at,version)
    VALUES(?,?,?,?,?,?)
    ON CONFLICT(shop_id) DO UPDATE SET
      suggestions_enabled=excluded.suggestions_enabled,
      catalog_revision=excluded.catalog_revision,
      updated_by=excluded.updated_by,
      updated_at=excluded.updated_at,
      version=excluded.version
  `).run(shopId, enabled ? 1 : 0, nextCatRev, actorCtx?.actor || 'owner', t, nextVer)
  return getShopMerchConfig(db, shopId)
}

function normalizeCategory(cat) {
  const v = String(cat || 'other').trim().toLowerCase()
  if (v === 'pen' || v === 'pencil') return 'pen_pencil'
  if (v === 'folder' || v === 'file') return 'folder_file'
  return VALID_CATEGORIES.includes(v) ? v : 'other'
}

function bumpCatalogRevision(db, shopId, actor = 'owner', nowFn = Date.now) {
  const t = nowFn()
  const cfg = getShopMerchConfig(db, shopId)
  db.prepare(`
    INSERT INTO shop_merchandise_config(shop_id,suggestions_enabled,catalog_revision,updated_by,updated_at,version)
    VALUES(?,?,?,?,?,?)
    ON CONFLICT(shop_id) DO UPDATE SET
      catalog_revision=catalog_revision+1, updated_by=?, updated_at=?, version=version+1
  `).run(shopId, cfg.suggestionsEnabled ? 1 : 0, cfg.catalogRevision + 1, actor, t, cfg.version + 1, actor, t)
}

function mapProductRow(p, st, includePrivate = false) {
  const onHand = Number(st?.on_hand || 0)
  const reserved = Number(st?.reserved || 0)
  const allocated = Number(st?.allocated || 0)
  const available = Math.max(0, onHand - reserved - allocated)
  const base = {
    id: p.id,
    shopId: p.shop_id,
    sku: p.sku || '',
    name: p.name,
    description: p.description || '',
    category: p.category,
    unitLabel: p.unit_label || 'per piece',
    imageAssetId: p.image_asset_id || '',
    imageUrl: p.image_asset_id ? `/v1/product-media/${encodeURIComponent(p.image_asset_id)}` : '',
    pricePaise: Number(p.price_paise),
    status: p.status,
    suggestionEnabled: !!p.suggestion_enabled,
    displayRank: Number(p.display_rank || 0),
    productRevision: Number(p.product_revision || 1),
    availableQty: available,
    soldOut: available <= 0,
    maxPerOrder: Math.min(MAX_SKU_QTY, available)
  }
  if (includePrivate) {
    return {
      ...base,
      costPaise: p.cost_paise !== null && p.cost_paise !== undefined ? Number(p.cost_paise) : null,
      stock: { onHand, reserved, allocated, available, version: Number(st?.version || 1), lowStock: available > 0 && available <= 2 },
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      archivedAt: p.archived_at || null
    }
  }
  return base
}

function listPublicShopProducts(db, shop) {
  const flags = getCatalogFlags()
  if (!flags.catalogEnabled || !flags.recommendationsEnabled || !shop || shop.banned) {
    return { catalogRevision: 0, suggestionsEnabled: false, products: [] }
  }
  const cfg = getShopMerchConfig(db, shop.id)
  if (!cfg.suggestionsEnabled) {
    return { catalogRevision: cfg.catalogRevision, suggestionsEnabled: false, products: [] }
  }
  const rows = db.prepare(`
    SELECT p.*, st.on_hand, st.reserved, st.allocated, st.version AS st_ver
    FROM shop_products p
    LEFT JOIN shop_product_stock st ON st.product_id=p.id
    WHERE p.shop_id=? AND p.status='Published' AND p.suggestion_enabled=1
    ORDER BY p.display_rank ASC, p.created_at ASC
    LIMIT ?
  `).all(shop.id, MAX_PUBLISHED_SKUS)
  const products = rows
    .map(r => mapProductRow(r, r, false))
    .filter(x => x.availableQty > 0)
  return { catalogRevision: cfg.catalogRevision, suggestionsEnabled: true, products }
}

function listOwnerProducts(db, shopId) {
  const cfg = getShopMerchConfig(db, shopId)
  const rows = db.prepare(`
    SELECT p.*, st.on_hand, st.reserved, st.allocated, st.version
    FROM shop_products p
    LEFT JOIN shop_product_stock st ON st.product_id=p.id
    WHERE p.shop_id=?
    ORDER BY CASE p.status WHEN 'Published' THEN 0 WHEN 'Draft' THEN 1 ELSE 2 END, p.display_rank ASC, p.created_at DESC
  `).all(shopId)
  const items = rows.map(r => mapProductRow(r, r, true))
  const publishedCount = items.filter(x => x.status === 'Published').length
  return { config: cfg, publishedCount, maxPublished: MAX_PUBLISHED_SKUS, products: items }
}

function createProduct(db, shopId, actorCtx, payload, nowFn = Date.now) {
  const flags = getCatalogFlags()
  check(flags.catalogEnabled, 'Stationery catalog disabled.', 503, 'CATALOG_UNAVAILABLE')
  const name = String(payload?.name || '').trim().replace(/\s+/g, ' ')
  check(name.length >= 2 && name.length <= 80, 'Product name must be 2–80 characters.', 422, 'ITEM_NOT_ALLOWED')
  const desc = String(payload?.description || '').trim().slice(0, 300)
  check(!/[<>]/.test(desc) && !/https?:\/\//i.test(desc), 'Description must be plain text without HTML or URLs.', 422, 'ITEM_NOT_ALLOWED')
  const category = normalizeCategory(payload?.category)
  const unitLabel = String(payload?.unitLabel || 'per piece').trim().slice(0, 32) || 'per piece'
  const pricePaise = Number(payload?.pricePaise)
  check(Number.isInteger(pricePaise) && pricePaise >= 1 && pricePaise <= 1000000, 'Price must be an integer between ₹0.01 and ₹10,000.', 422, 'ITEM_NOT_ALLOWED')
  const costPaise = payload?.costPaise !== undefined && payload?.costPaise !== null && payload?.costPaise !== '' ? Number(payload.costPaise) : null
  if (costPaise !== null) check(Number.isInteger(costPaise) && costPaise >= 0 && costPaise <= 1000000, 'Invalid cost price.', 422)
  const initialStock = Number(payload?.stock ?? payload?.onHand ?? 0)
  check(Number.isInteger(initialStock) && initialStock >= 0 && initialStock <= 9999, 'Initial stock must be 0–9,999.', 422)
  const sku = String(payload?.sku || '').trim().slice(0, 32)
  const status = payload?.publish ? 'Published' : 'Draft'
  const imageAssetId = String(payload?.imageAssetId || '').trim()
  if (imageAssetId) {
    const imgRow = db.prepare("SELECT id FROM product_media WHERE id=? AND shop_id=? AND status='ACTIVE'").get(imageAssetId, shopId)
    check(imgRow, 'Image asset not found for this shop.', 404)
  }

  return withTx(db, () => {
    const t = nowFn()
    if (status === 'Published') {
      const pubCnt = Number(db.prepare("SELECT COUNT(*) AS c FROM shop_products WHERE shop_id=? AND status='Published'").get(shopId)?.c || 0)
      check(pubCnt < MAX_PUBLISHED_SKUS, `Maximum ${MAX_PUBLISHED_SKUS} published products allowed per shop.`, 409, 'PUBLISHED_LIMIT')
    }
    const id = 'prd_' + crypto.randomBytes(6).toString('hex')
    const rankRow = db.prepare('SELECT COALESCE(MAX(display_rank),0) AS mx FROM shop_products WHERE shop_id=?').get(shopId)
    const rank = Number(rankRow?.mx || 0) + 1
    db.prepare(`
      INSERT INTO shop_products(id,shop_id,sku,name,description,category,unit_label,image_asset_id,price_paise,cost_paise,status,suggestion_enabled,display_rank,product_revision,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)
    `).run(id, shopId, sku, name, desc, category, unitLabel, imageAssetId, pricePaise, costPaise, status, payload?.suggestionEnabled === false ? 0 : 1, rank, t, t)
    db.prepare(`
      INSERT INTO shop_product_stock(shop_id,product_id,on_hand,reserved,allocated,version,updated_at)
      VALUES(?,?,?,0,0,1,?)
    `).run(shopId, id, initialStock, t)
    if (initialStock > 0) {
      db.prepare(`
        INSERT INTO stock_movements(id,shop_id,product_id,kind,delta_on_hand,delta_reserved,delta_allocated,ref_type,ref_id,actor,reason,idempotency_key,prior_version,new_version,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run('mov_' + crypto.randomBytes(8).toString('hex'), shopId, id, 'INITIAL_STOCK', initialStock, 0, 0, 'product', id, actorCtx?.actor || 'owner', 'Initial stock', `init:${id}`, 1, 1, t)
    }
    bumpCatalogRevision(db, shopId, actorCtx?.actor, () => t)
    recordAudit(db, { role: actorCtx?.role || 'owner', actor: actorCtx?.actor || 'owner', action: 'product_create', targetType: 'product', targetId: id, shopId, detail: { name, status, pricePaise, initialStock }, createdAt: t })
    return listOwnerProducts(db, shopId).products.find(x => x.id === id)
  })
}

function updateProduct(db, shopId, productId, actorCtx, payload, nowFn = Date.now) {
  return withTx(db, () => {
    const t = nowFn()
    const cur = db.prepare('SELECT * FROM shop_products WHERE id=? AND shop_id=?').get(productId, shopId)
    check(cur, 'Product not found.', 404)
    if (payload?.expectedRevision !== undefined) {
      check(Number(payload.expectedRevision) === Number(cur.product_revision), 'Product modified elsewhere. Reload.', 409, 'VERSION_CONFLICT')
    }
    const nextStatus = ['Draft', 'Published', 'Archived'].includes(payload?.status) ? payload.status : cur.status
    if (nextStatus === 'Published' && cur.status !== 'Published') {
      const pubCnt = Number(db.prepare("SELECT COUNT(*) AS c FROM shop_products WHERE shop_id=? AND status='Published' AND id!=?").get(shopId, productId)?.c || 0)
      check(pubCnt < MAX_PUBLISHED_SKUS, `Maximum ${MAX_PUBLISHED_SKUS} published products allowed per shop.`, 409, 'PUBLISHED_LIMIT')
    }
    const name = payload?.name !== undefined ? String(payload.name).trim().replace(/\s+/g, ' ') : cur.name
    check(name.length >= 2 && name.length <= 80, 'Product name must be 2–80 characters.', 422, 'ITEM_NOT_ALLOWED')
    const desc = payload?.description !== undefined ? String(payload.description).trim().slice(0, 300) : cur.description
    check(!/[<>]/.test(desc) && !/https?:\/\//i.test(desc), 'Description must be plain text.', 422, 'ITEM_NOT_ALLOWED')
    const pricePaise = payload?.pricePaise !== undefined ? Number(payload.pricePaise) : Number(cur.price_paise)
    check(Number.isInteger(pricePaise) && pricePaise >= 1 && pricePaise <= 1000000, 'Invalid price.', 422, 'ITEM_NOT_ALLOWED')
    const costPaise = payload?.costPaise !== undefined ? (payload.costPaise === null || payload.costPaise === '' ? null : Number(payload.costPaise)) : cur.cost_paise
    const suggestionEnabled = payload?.suggestionEnabled !== undefined ? (payload.suggestionEnabled ? 1 : 0) : cur.suggestion_enabled
    const unitLabel = payload?.unitLabel !== undefined ? String(payload.unitLabel).trim().slice(0, 32) : cur.unit_label
    const category = payload?.category !== undefined ? normalizeCategory(payload.category) : cur.category
    let imageAssetId = cur.image_asset_id
    if (payload?.imageAssetId !== undefined) {
      imageAssetId = String(payload.imageAssetId || '').trim()
      if (imageAssetId) {
        check(db.prepare("SELECT id FROM product_media WHERE id=? AND shop_id=? AND status='ACTIVE'").get(imageAssetId, shopId), 'Image asset not found.', 404)
      }
    }
    const nextRev = Number(cur.product_revision) + 1
    const archivedAt = nextStatus === 'Archived' ? (cur.archived_at || t) : null
    db.prepare(`
      UPDATE shop_products SET name=?,description=?,category=?,unit_label=?,image_asset_id=?,price_paise=?,cost_paise=?,status=?,suggestion_enabled=?,product_revision=?,updated_at=?,archived_at=?
      WHERE id=? AND shop_id=?
    `).run(name, desc, category, unitLabel, imageAssetId, pricePaise, costPaise, nextStatus, suggestionEnabled, nextRev, t, archivedAt, productId, shopId)
    bumpCatalogRevision(db, shopId, actorCtx?.actor, () => t)
    recordAudit(db, { role: actorCtx?.role || 'owner', actor: actorCtx?.actor || 'owner', action: 'product_update', targetType: 'product', targetId: productId, shopId, detail: { nextStatus, pricePaise, rev: nextRev }, createdAt: t })
    return listOwnerProducts(db, shopId).products.find(x => x.id === productId)
  })
}

function reorderProducts(db, shopId, actorCtx, orderedIds, nowFn = Date.now) {
  return withTx(db, () => {
    check(Array.isArray(orderedIds), 'orderedIds array required.')
    const stmt = db.prepare('UPDATE shop_products SET display_rank=?, updated_at=? WHERE id=? AND shop_id=?')
    const t = nowFn()
    orderedIds.forEach((id, i) => stmt.run(i + 1, t, String(id), shopId))
    bumpCatalogRevision(db, shopId, actorCtx?.actor, () => t)
    return listOwnerProducts(db, shopId)
  })
}

function adjustProductStock(db, shopId, productId, actorCtx, payload, nowFn = Date.now) {
  const delta = Number(payload?.delta)
  check(Number.isInteger(delta) && delta !== 0 && Math.abs(delta) <= 9999, 'Stock adjustment delta must be a non-zero integer.', 400)
  const reason = String(payload?.reason || 'Restock').trim().slice(0, 120)
  check(reason.length >= 2, 'Adjustment reason is required.')
  const idemKey = String(payload?.idempotencyKey || ('adj_' + crypto.randomBytes(8).toString('hex')))

  return withTx(db, () => {
    const existingMov = db.prepare('SELECT * FROM stock_movements WHERE idempotency_key=?').get(idemKey)
    if (existingMov) return listOwnerProducts(db, shopId).products.find(x => x.id === productId)

    const st = db.prepare('SELECT * FROM shop_product_stock WHERE shop_id=? AND product_id=?').get(shopId, productId)
    check(st, 'Product stock record not found.', 404)
    if (payload?.expectedVersion !== undefined) {
      check(Number(payload.expectedVersion) === Number(st.version), 'Stock modified elsewhere. Reload.', 409, 'VERSION_CONFLICT')
    }
    const nextOnHand = Number(st.on_hand) + delta
    const locked = Number(st.reserved) + Number(st.allocated)
    check(nextOnHand >= 0 && nextOnHand <= 9999, 'Stock cannot go negative or exceed 9,999.', 409, 'INSUFFICIENT_STOCK')
    check(nextOnHand >= locked, `Cannot reduce stock below ${locked} reserved/allocated units without resolving orders.`, 409, 'INSUFFICIENT_STOCK')

    const t = nowFn()
    const nextVer = Number(st.version) + 1
    db.prepare('UPDATE shop_product_stock SET on_hand=?, version=?, updated_at=? WHERE shop_id=? AND product_id=?')
      .run(nextOnHand, nextVer, t, shopId, productId)
    const kind = String(payload?.kind || (delta > 0 ? 'RESTOCK' : 'COUNTER_SALE'))
    db.prepare(`
      INSERT INTO stock_movements(id,shop_id,product_id,kind,delta_on_hand,delta_reserved,delta_allocated,ref_type,ref_id,actor,reason,idempotency_key,prior_version,new_version,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run('mov_' + crypto.randomBytes(8).toString('hex'), shopId, productId, kind, delta, 0, 0, 'manual', productId, actorCtx?.actor || 'owner', reason, idemKey, st.version, nextVer, t)
    bumpCatalogRevision(db, shopId, actorCtx?.actor, () => t)
    return listOwnerProducts(db, shopId).products.find(x => x.id === productId)
  })
}

async function saveProductMedia(db, shopId, buffer, mime, nowFn = Date.now) {
  check(Buffer.isBuffer(buffer) && buffer.length > 0 && buffer.length <= 2 * 1024 * 1024, 'Product image must be 2 MB or less.', 413)
  const rawStr = buffer.subarray(0, 512).toString('utf8').toLowerCase()
  check(!rawStr.includes('<svg') && !rawStr.includes('<script') && !rawStr.includes('<?xml'), 'SVG/script images are disallowed.', 422, 'ITEM_NOT_ALLOWED')
  const img = sharp(buffer, { limitInputPixels: 12000000, failOn: 'warning' })
  const meta = await img.metadata()
  check(['jpeg', 'jpg', 'png', 'webp'].includes(meta.format), 'Use JPG, PNG, or WebP images only.', 422, 'ITEM_NOT_ALLOWED')
  const processed = await img.rotate().resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer()
  const outMeta = await sharp(processed).metadata()
  const id = 'pimg_' + crypto.randomBytes(8).toString('hex')
  const key = id + '.webp'
  fs.writeFileSync(path.join(mediaDir(), key), processed)
  const sha = crypto.createHash('sha256').update(processed).digest('hex')
  db.prepare(`
    INSERT INTO product_media(id,shop_id,storage_key,mime,width,height,size_bytes,sha256,status,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)
  `).run(id, shopId, key, 'image/webp', outMeta.width || 0, outMeta.height || 0, processed.length, sha, 'ACTIVE', nowFn())
  return { id, imageAssetId: id, imageUrl: '/v1/product-media/' + id, mime: 'image/webp', width: outMeta.width, height: outMeta.height, sizeBytes: processed.length }
}

function readProductMedia(db, mediaId) {
  const row = db.prepare("SELECT * FROM product_media WHERE id=? AND status='ACTIVE'").get(mediaId)
  check(row, 'Media not found.', 404)
  const filePath = path.join(mediaDir(), row.storage_key)
  check(fs.existsSync(filePath), 'Media bytes missing.', 404)
  return { mime: row.mime, bytes: fs.readFileSync(filePath) }
}

function validateAndPriceMerchandiseItems(db, shopId, rawItems = []) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { items: [], merchandiseSubtotalPaise: 0, totalQty: 0, catalogRevision: getShopMerchConfig(db, shopId).catalogRevision }
  }
  const flags = getCatalogFlags()
  check(flags.catalogEnabled && flags.checkoutEnabled, 'Stationery checkout is currently disabled.', 503, 'CATALOG_UNAVAILABLE')

  const merged = new Map()
  let totalQty = 0
  for (const entry of rawItems) {
    const pid = String(entry?.productId || '').trim()
    const qty = Number(entry?.quantity)
    check(pid && Number.isInteger(qty) && qty >= 1 && qty <= MAX_SKU_QTY, `Item quantity must be between 1 and ${MAX_SKU_QTY}.`, 422, 'ITEM_NOT_ALLOWED')
    const prev = merged.get(pid) || 0
    const combined = prev + qty
    check(combined <= MAX_SKU_QTY, `Maximum ${MAX_SKU_QTY} units per SKU.`, 422, 'ITEM_NOT_ALLOWED')
    merged.set(pid, combined)
    totalQty += qty
  }
  check(totalQty <= MAX_ORDER_ITEMS, `Maximum ${MAX_ORDER_ITEMS} stationery items per order.`, 422, 'ITEM_NOT_ALLOWED')

  const lines = []
  let merchandiseSubtotalPaise = 0
  for (const [productId, quantity] of merged.entries()) {
    const row = db.prepare(`
      SELECT p.*, st.on_hand, st.reserved, st.allocated
      FROM shop_products p
      JOIN shop_product_stock st ON st.product_id=p.id
      WHERE p.id=? AND p.shop_id=?
    `).get(productId, shopId)
    check(row && row.status === 'Published', 'One or more stationery items are unavailable from this shop.', 409, 'PRODUCT_CHANGED')
    const available = Math.max(0, Number(row.on_hand) - Number(row.reserved) - Number(row.allocated))
    check(available >= quantity, `Insufficient stock for ${row.name} (${available} available).`, 409, 'INSUFFICIENT_STOCK')
    const unitPricePaise = Number(row.price_paise)
    const lineTotalPaise = unitPricePaise * quantity
    merchandiseSubtotalPaise += lineTotalPaise
    lines.push({
      productId,
      skuSnapshot: row.sku || '',
      nameSnapshot: row.name,
      unitSnapshot: row.unit_label || 'per piece',
      unitPricePaise,
      productRevision: Number(row.product_revision),
      quantity,
      lineTotalPaise
    })
  }
  return {
    items: lines,
    merchandiseSubtotalPaise,
    totalQty,
    catalogRevision: getShopMerchConfig(db, shopId).catalogRevision
  }
}

function reserveItemsForOrder(db, shopId, orderId, attemptId, items, expiresAt, nowFn = Date.now) {
  if (!Array.isArray(items) || !items.length) return []
  const t = nowFn()
  const lines = []
  for (const item of items) {
    const st = db.prepare('SELECT * FROM shop_product_stock WHERE shop_id=? AND product_id=?').get(shopId, item.productId)
    check(st, 'Product stock not found.', 404)
    const available = Number(st.on_hand) - Number(st.reserved) - Number(st.allocated)
    check(available >= item.quantity, `Insufficient stock for ${item.nameSnapshot} (${Math.max(0, available)} left).`, 409, 'INSUFFICIENT_STOCK')

    const nextVer = Number(st.version) + 1
    db.prepare('UPDATE shop_product_stock SET reserved=reserved+?, version=?, updated_at=? WHERE shop_id=? AND product_id=?')
      .run(item.quantity, nextVer, t, shopId, item.productId)
    const resId = 'mres_' + crypto.randomBytes(6).toString('hex')
    db.prepare(`
      INSERT INTO merchandise_reservations(id,shop_id,order_id,checkout_attempt_id,product_id,quantity,state,expires_at,fencing_version,created_at)
      VALUES(?,?,?,?,?,?,?,?,1,?)
    `).run(resId, shopId, orderId, attemptId, item.productId, item.quantity, 'HELD', expiresAt, t)
    db.prepare(`
      INSERT INTO stock_movements(id,shop_id,product_id,kind,delta_on_hand,delta_reserved,delta_allocated,ref_type,ref_id,actor,reason,idempotency_key,prior_version,new_version,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run('mov_' + crypto.randomBytes(8).toString('hex'), shopId, item.productId, 'RESERVE', 0, item.quantity, 0, 'order', orderId, 'customer', 'Checkout hold', `res:${attemptId}:${item.productId}`, st.version, nextVer, t)

    const lineId = 'oml_' + crypto.randomBytes(6).toString('hex')
    db.prepare(`
      INSERT INTO order_merchandise_lines(id,shop_id,order_id,product_id,sku_snapshot,name_snapshot,unit_snapshot,unit_price_paise,quantity,line_total_paise,allocated_qty,packed_qty,collected_qty,refunded_qty,refunded_paise,fulfillment_state,shortage_reason,version,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,0,0,0,0,0,'PENDING_PACK','',1,?,?)
    `).run(lineId, shopId, orderId, item.productId, item.skuSnapshot || '', item.nameSnapshot, item.unitSnapshot || 'per piece', item.unitPricePaise, item.quantity, item.lineTotalPaise, t, t)
    lines.push({ id: lineId, ...item, fulfillmentState: 'PENDING_PACK' })
  }
  return lines
}

function confirmPaidAllocation(db, shopId, orderId, nowFn = Date.now) {
  const heldRows = db.prepare("SELECT * FROM merchandise_reservations WHERE shop_id=? AND order_id=? AND state='HELD'").all(shopId, orderId)
  if (!heldRows.length) return
  const t = nowFn()
  for (const r of heldRows) {
    const idem = `alloc:${orderId}:${r.product_id}`
    if (db.prepare('SELECT 1 FROM stock_movements WHERE idempotency_key=?').get(idem)) continue
    const st = db.prepare('SELECT * FROM shop_product_stock WHERE shop_id=? AND product_id=?').get(shopId, r.product_id)
    if (!st) continue
    const nextVer = Number(st.version) + 1
    db.prepare('UPDATE shop_product_stock SET reserved=MAX(0,reserved-?), allocated=allocated+?, version=?, updated_at=? WHERE shop_id=? AND product_id=?')
      .run(r.quantity, r.quantity, nextVer, t, shopId, r.product_id)
    db.prepare("UPDATE merchandise_reservations SET state='ALLOCATED', converted_at=? WHERE id=?").run(t, r.id)
    db.prepare('UPDATE order_merchandise_lines SET allocated_qty=?, updated_at=? WHERE shop_id=? AND order_id=? AND product_id=?')
      .run(r.quantity, t, shopId, orderId, r.product_id)
    db.prepare(`
      INSERT INTO stock_movements(id,shop_id,product_id,kind,delta_on_hand,delta_reserved,delta_allocated,ref_type,ref_id,actor,reason,idempotency_key,prior_version,new_version,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run('mov_' + crypto.randomBytes(8).toString('hex'), shopId, r.product_id, 'ALLOCATE_PAID', 0, -r.quantity, r.quantity, 'order', orderId, 'system', 'Payment confirmed', idem, st.version, nextVer, t)
  }
}

function releaseOrderStock(db, shopId, orderId, reason = 'Order released', nowFn = Date.now) {
  const active = db.prepare("SELECT * FROM merchandise_reservations WHERE shop_id=? AND order_id=? AND state IN ('HELD','ALLOCATED')").all(shopId, orderId)
  if (!active.length) return
  const t = nowFn()
  for (const r of active) {
    const idem = `rel:${orderId}:${r.product_id}:${r.state}`
    if (db.prepare('SELECT 1 FROM stock_movements WHERE idempotency_key=?').get(idem)) continue
    const st = db.prepare('SELECT * FROM shop_product_stock WHERE shop_id=? AND product_id=?').get(shopId, r.product_id)
    if (!st) continue
    const nextVer = Number(st.version) + 1
    const dRes = r.state === 'HELD' ? -r.quantity : 0
    const dAlloc = r.state === 'ALLOCATED' ? -r.quantity : 0
    db.prepare('UPDATE shop_product_stock SET reserved=MAX(0,reserved+?), allocated=MAX(0,allocated+?), version=?, updated_at=? WHERE shop_id=? AND product_id=?')
      .run(dRes, dAlloc, nextVer, t, shopId, r.product_id)
    db.prepare("UPDATE merchandise_reservations SET state='RELEASED', released_at=? WHERE id=?").run(t, r.id)
    db.prepare("UPDATE order_merchandise_lines SET allocated_qty=0, fulfillment_state='CANCELLED', updated_at=? WHERE shop_id=? AND order_id=? AND product_id=?")
      .run(t, shopId, orderId, r.product_id)
    db.prepare(`
      INSERT INTO stock_movements(id,shop_id,product_id,kind,delta_on_hand,delta_reserved,delta_allocated,ref_type,ref_id,actor,reason,idempotency_key,prior_version,new_version,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run('mov_' + crypto.randomBytes(8).toString('hex'), shopId, r.product_id, 'RELEASE', 0, dRes, dAlloc, 'order', orderId, 'system', reason, idem, st.version, nextVer, t)
  }
}

function listOrderMerchandiseLines(db, shopId, orderId) {
  return db.prepare('SELECT * FROM order_merchandise_lines WHERE shop_id=? AND order_id=? ORDER BY created_at ASC').all(shopId, orderId).map(r => ({
    id: r.id,
    shopId: r.shop_id,
    orderId: r.order_id,
    productId: r.product_id,
    skuSnapshot: r.sku_snapshot,
    nameSnapshot: r.name_snapshot,
    unitSnapshot: r.unit_snapshot,
    unitPricePaise: Number(r.unit_price_paise),
    quantity: Number(r.quantity),
    lineTotalPaise: Number(r.line_total_paise),
    allocatedQty: Number(r.allocated_qty),
    packedQty: Number(r.packed_qty),
    collectedQty: Number(r.collected_qty),
    refundedQty: Number(r.refunded_qty),
    refundedPaise: Number(r.refunded_paise),
    fulfillmentState: r.fulfillment_state,
    shortageReason: r.shortage_reason || '',
    version: Number(r.version)
  }))
}

function areOrderItemsReady(db, shopId, orderId) {
  const lines = db.prepare('SELECT fulfillment_state FROM order_merchandise_lines WHERE shop_id=? AND order_id=?').all(shopId, orderId)
  if (!lines.length) return true
  return lines.every(l => ['PACKED', 'SHORTAGE_REFUNDED', 'CANCELLED', 'COLLECTED'].includes(l.fulfillment_state))
}

function packOrderLine(db, shopId, orderId, lineId, actorCtx, payload, nowFn = Date.now) {
  return withTx(db, () => {
    const line = db.prepare('SELECT * FROM order_merchandise_lines WHERE id=? AND shop_id=? AND order_id=?').get(lineId, shopId, orderId)
    check(line, 'Order merchandise line not found.', 404)
    if (payload?.expectedVersion !== undefined) {
      check(Number(payload.expectedVersion) === Number(line.version), 'Item line modified elsewhere. Reload.', 409, 'VERSION_CONFLICT')
    }
    check(line.fulfillment_state !== 'COLLECTED', 'Already collected.', 409)
    const action = String(payload?.action || 'PACK').toUpperCase()
    const t = nowFn()
    const nextVer = Number(line.version) + 1
    if (action === 'PACK') {
      db.prepare("UPDATE order_merchandise_lines SET fulfillment_state='PACKED', packed_qty=?, shortage_reason='', version=?, updated_at=? WHERE id=?")
        .run(line.quantity, nextVer, t, line.id)
      emitEvent(db, { aggregateType: 'order', aggregateId: orderId, eventType: 'order.items_packed', shopId, payload: { lineId, productId: line.product_id }, createdAt: t })
    } else if (action === 'UNDO_PACK') {
      db.prepare("UPDATE order_merchandise_lines SET fulfillment_state='PENDING_PACK', packed_qty=0, version=?, updated_at=? WHERE id=?")
        .run(nextVer, t, line.id)
    } else if (action === 'REPORT_SHORTAGE') {
      const reason = String(payload?.reason || 'Item unavailable').trim().slice(0, 120)
      db.prepare("UPDATE order_merchandise_lines SET fulfillment_state='SHORTAGE', shortage_reason=?, version=?, updated_at=? WHERE id=?")
        .run(reason, nextVer, t, line.id)
      emitEvent(db, { aggregateType: 'order', aggregateId: orderId, eventType: 'order.item_shortage', shopId, payload: { lineId, reason }, createdAt: t })
    } else {
      throw err('Invalid packing action.')
    }
    return listOrderMerchandiseLines(db, shopId, orderId).find(l => l.id === lineId)
  })
}

function collectOrderMerchandise(db, shopId, orderId, nowFn = Date.now) {
  const lines = db.prepare("SELECT * FROM order_merchandise_lines WHERE shop_id=? AND order_id=? AND fulfillment_state IN ('PACKED','PENDING_PACK')").all(shopId, orderId)
  if (!lines.length) return
  const t = nowFn()
  for (const l of lines) {
    const qty = Number(l.allocated_qty || l.quantity)
    const idem = `col:${orderId}:${l.product_id}`
    if (db.prepare('SELECT 1 FROM stock_movements WHERE idempotency_key=?').get(idem)) continue
    const st = db.prepare('SELECT * FROM shop_product_stock WHERE shop_id=? AND product_id=?').get(shopId, l.product_id)
    if (st) {
      const nextVer = Number(st.version) + 1
      db.prepare('UPDATE shop_product_stock SET on_hand=MAX(0,on_hand-?), allocated=MAX(0,allocated-?), version=?, updated_at=? WHERE shop_id=? AND product_id=?')
        .run(qty, qty, nextVer, t, shopId, l.product_id)
      db.prepare(`
        INSERT INTO stock_movements(id,shop_id,product_id,kind,delta_on_hand,delta_reserved,delta_allocated,ref_type,ref_id,actor,reason,idempotency_key,prior_version,new_version,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run('mov_' + crypto.randomBytes(8).toString('hex'), shopId, l.product_id, 'COLLECT', -qty, 0, -qty, 'order', orderId, 'system', 'Picked up by customer', idem, st.version, nextVer, t)
    }
    db.prepare("UPDATE order_merchandise_lines SET fulfillment_state='COLLECTED', collected_qty=?, allocated_qty=0, updated_at=? WHERE id=?").run(qty, t, l.id)
    db.prepare("UPDATE merchandise_reservations SET state='COLLECTED' WHERE shop_id=? AND order_id=? AND product_id=?").run(shopId, orderId, l.product_id)
  }
}

module.exports = {
  MAX_PUBLISHED_SKUS,
  MAX_SKU_QTY,
  getCatalogFlags,
  getShopMerchConfig,
  setShopSuggestionsEnabled,
  listPublicShopProducts,
  listOwnerProducts,
  createProduct,
  updateProduct,
  reorderProducts,
  adjustProductStock,
  saveProductMedia,
  readProductMedia,
  validateAndPriceMerchandiseItems,
  reserveItemsForOrder,
  confirmPaidAllocation,
  releaseOrderStock,
  listOrderMerchandiseLines,
  areOrderItemsReady,
  packOrderLine,
  collectOrderMerchandise
}
