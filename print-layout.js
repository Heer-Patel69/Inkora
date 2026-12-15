const crypto = require('node:crypto')
const { PDFDocument, StandardFonts, rgb, degrees, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = require('pdf-lib')
const sharp = require('sharp')

const VALID_ALIGNS = ['center', 'top', 'bottom', 'left', 'right', 'tl', 'tr', 'bl', 'br']

function layout(raw = {}) {
  const out = {}
  for (const [k, min, max, d] of [['scale', 25, 200, 100], ['margin', 0, 35, 5], ['left', 0, 45, 0], ['top', 0, 45, 0], ['right', 0, 45, 0], ['bottom', 0, 45, 0], ['rotation', 0, 270, 0], ['offsetX', -100, 100, 0], ['offsetY', -100, 100, 0]]) {
    const n = Number(raw?.[k] ?? d)
    if (!Number.isInteger(n) || n < min || n > max || (k === 'rotation' && n % 90)) {
      throw Object.assign(Error('Invalid layout setting: ' + k), { status: 400 })
    }
    out[k] = n
  }
  out.fit = raw?.fit ?? 'Fit'
  if (!['Fit', 'Fill', 'Actual size'].includes(out.fit)) throw Object.assign(Error('Invalid fit mode'), { status: 400 })
  out.align = raw?.align ?? 'center'
  if (!VALID_ALIGNS.includes(out.align)) throw Object.assign(Error('Invalid alignment setting'), { status: 400 })
  const nup = Number(raw?.nup ?? 1)
  if (![1, 2, 4, 8].includes(nup)) throw Object.assign(Error('Invalid pages per sheet (1, 2, 4, or 8)'), { status: 400 })
  out.nup = nup
  out.nupOrder = raw?.nupOrder === 'stacked' ? 'stacked' : 'side_by_side'
  out.arrangement = raw?.arrangement === 'REPEAT_PAGE' ? 'REPEAT_PAGE' : 'ORDER'
  const repCount = Number(raw?.repeatCount ?? 1)
  if (!Number.isInteger(repCount) || repCount < 1 || repCount > 10000) {
    throw Object.assign(Error('Repeat count must be between 1 and 10000'), { status: 400 })
  }
  out.repeatCount = repCount
  out.repeatFileIndex = Math.max(0, Number.isInteger(Number(raw?.repeatFileIndex)) ? Number(raw.repeatFileIndex) : 0)
  out.repeatPage = Math.max(1, Number.isInteger(Number(raw?.repeatPage)) ? Number(raw.repeatPage) : 1)
  out.bindingEdge = raw?.bindingEdge === 'SHORT_EDGE' ? 'SHORT_EDGE' : raw?.bindingEdge === 'LONG_EDGE' ? 'LONG_EDGE' : null
  out.paperSize = 'A4'
  if (raw?.paperSize && raw.paperSize !== 'A4') {
    throw Object.assign(Error('Unsupported paper size. Only A4 is supported currently.'), { status: 422 })
  }
  if (out.left + out.right >= 95 || out.top + out.bottom >= 95) {
    throw Object.assign(Error('Crop margins cannot exceed 95% of source page.'), { status: 400 })
  }
  return out
}

function computeGroupManifest(group = {}) {
  const spec = layout(group.layout || {})
  const copies = Number(group.copies ?? 1)
  if (!Number.isInteger(copies) || copies < 1 || copies > 999) {
    throw Object.assign(Error('Copies must be an integer between 1 and 999.'), { status: 400 })
  }
  const refs = []
  for (const [fileIdx, f] of (group.files || []).entries()) {
    const colorSet = new Set(f.colors || [])
    const pagesArr = Array.isArray(f.pages) && f.pages.length
      ? f.pages
      : Array.from({ length: Math.max(1, Number(f.pageCount || 1)) }, (_, i) => i + 1)
    for (const pg of pagesArr) {
      refs.push({ fileIdx, fileId: f.id, page: pg, color: colorSet.has(pg) })
    }
  }
  if (!refs.length) throw Object.assign(Error('Group must have at least one source page.'), { status: 400 })

  let placementsPerCopy = refs
  if (spec.arrangement === 'REPEAT_PAGE') {
    const chosen = refs.find(r => r.fileIdx === spec.repeatFileIndex && r.page === spec.repeatPage)
      || refs.find(r => r.fileIdx === spec.repeatFileIndex)
      || refs[0]
    placementsPerCopy = Array.from({ length: spec.repeatCount }, () => chosen)
  }

  const totalPlacements = placementsPerCopy.length * copies
  if (totalPlacements > 10000) {
    throw Object.assign(Error('Group exceeds 10,000 placements per group limit.'), { status: 400 })
  }
  const sidesPerCopy = Math.ceil(placementsPerCopy.length / spec.nup)
  const duplex = !!group.duplex
  const sheetsPerCopy = duplex ? Math.ceil(sidesPerCopy / 2) : sidesPerCopy
  const perCopySideColors = []
  for (let s = 0; s < sidesPerCopy; s++) {
    const slice = placementsPerCopy.slice(s * spec.nup, (s + 1) * spec.nup)
    perCopySideColors.push(slice.some(p => p.color))
  }
  const colorSidesPerCopy = perCopySideColors.filter(Boolean).length
  const bwSidesPerCopy = sidesPerCopy - colorSidesPerCopy
  const materializeCopies = duplex && (sidesPerCopy % 2 === 1) && copies > 1
  const sideColors = materializeCopies
    ? Array.from({ length: copies }, () => [...perCopySideColors, false]).flat()
    : perCopySideColors

  return {
    layoutVersion: 2,
    spec,
    nup: spec.nup,
    arrangement: spec.arrangement,
    repeatCount: spec.repeatCount,
    repeatFileIndex: spec.repeatFileIndex,
    repeatPage: spec.repeatPage,
    copies,
    duplex,
    bindingEdge: duplex ? (spec.bindingEdge || 'LONG_EDGE') : null,
    paperSize: spec.paperSize,
    sourcePages: refs.length,
    placements: totalPlacements,
    printedSides: sidesPerCopy * copies,
    plannedSheets: sheetsPerCopy * copies,
    physicalSheetsPlanned: sheetsPerCopy * copies,
    colorSides: colorSidesPerCopy * copies,
    bwSides: bwSidesPerCopy * copies,
    sidesPerCopy,
    sheetsPerCopy,
    perCopySideColors,
    placementsPerCopy,
    driverCopies: materializeCopies ? 1 : copies,
    driverNup: 1,
    materializeCopies,
    sideColors
  }
}

function layoutHash(groups) {
  return crypto.createHash('sha256').update(JSON.stringify((groups || []).map(g => ({
    layoutVersion: 2,
    layout: layout(g.layout || {}),
    orientation: g.orientation || 'Portrait',
    duplex: !!g.duplex,
    copies: g.copies || 1,
    files: (g.files || []).map(f => ({ id: f.id, pages: f.pages, colors: f.colors }))
  })))).digest('hex')
}

function alignOffsets(align, boxW, boxH, drawW, drawH) {
  let dx = 0, dy = 0
  if (align.includes('l') && align !== 'center') dx = -(boxW - drawW) / 2
  else if (align.includes('r') && align !== 'center') dx = (boxW - drawW) / 2
  if (align.startsWith('t') || align === 'top') dy = (boxH - drawH) / 2
  else if (align.startsWith('b') || align === 'bottom') dy = -(boxH - drawH) / 2
  return { dx, dy }
}

function buildSlots(nup, nupOrder, W, H, m, landscape) {
  let cols = 1, rows = 1
  if (nup === 2) {
    if (nupOrder === 'stacked') { cols = 1; rows = 2 }
    else { cols = 2; rows = 1 }
  } else if (nup === 4) {
    cols = 2; rows = 2
  } else if (nup === 8) {
    if (landscape) { cols = 4; rows = 2 }
    else { cols = 2; rows = 4 }
  }
  const sw = (W - (cols + 1) * m) / cols
  const sh = (H - (rows + 1) * m) / rows
  const out = []
  for (let r = 0; r < rows; r++) {
    const y0 = H - m - (r + 1) * sh - r * m
    for (let c = 0; c < cols; c++) {
      out.push({ x0: m + c * (sw + m), y0, sw, sh })
    }
  }
  return out
}

async function drawPlacement(doc, sheet, slot, asset, pageNum, spec) {
  const src = asset.pdf?.getPage(pageNum - 1)
  if (src && !src.node.Contents()) return
  const box = src?.getCropBox()
  const image = src
    ? await doc.embedPage(src, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height })
    : asset.photo
  const angle = (spec.rotation + (src?.getRotation().angle || 0) + 360) % 360
  const w = image.width, h = image.height
  const cw = w * (1 - (spec.left + spec.right) / 100), ch = h * (1 - (spec.top + spec.bottom) / 100)
  const [aw, ah] = angle % 180 ? [ch, cw] : [cw, ch]
  const rx = slot.sw / aw, ry = slot.sh / ah
  const factor = (spec.fit === 'Fit' ? Math.min(rx, ry) : spec.fit === 'Fill' ? Math.max(rx, ry) : 1) * spec.scale / 100
  const drawW = aw * factor, drawH = ah * factor
  const { dx, dy } = alignOffsets(spec.align, slot.sw, slot.sh, drawW, drawH)
  const cx = slot.x0 + slot.sw / 2 + dx + (spec.offsetX * slot.sw / 200)
  const cy = slot.y0 + slot.sh / 2 + dy - (spec.offsetY * slot.sh / 200)
  const x = (spec.left * w / 100 + cw / 2) * factor
  const y = (spec.bottom * h / 100 + ch / 2) * factor
  const t = angle * Math.PI / 180
  sheet.pushOperators(pushGraphicsState(), rectangle(slot.x0, slot.y0, slot.sw, slot.sh), clip(), endPath())
  const opts = { x: cx - x * Math.cos(t) - y * Math.sin(t), y: cy + x * Math.sin(t) - y * Math.cos(t), width: w * factor, height: h * factor, rotate: degrees(-angle) }
  if (src) sheet.drawPage(image, opts)
  else sheet.drawImage(image, opts)
  sheet.pushOperators(popGraphicsState())
}

function groupOrdinalSuffix(idx) {
  let n = Number(idx || 0) + 1
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function formatBundleRef(displayNumber, idx, totalGroups = 1) {
  const dn = String(displayNumber || '0000')
  return Number(totalGroups) <= 1 ? dn : `${dn}-${groupOrdinalSuffix(idx)}`
}

// One canonical print-ready sheet artifact across all files in a group. Spooler/driver scaling disabled on physical agent.
async function composeGroupPdfWithMeta(readFileFn, group, layoutOverride = null, markOpts = null) {
  const merged = layoutOverride ? { ...group, layout: layoutOverride } : group
  if (merged?.coverSheet || merged?.identificationSheet || markOpts?.identificationSheet) {
    throw Object.assign(Error('Identification cover sheets are disabled; zero extra paper sheets are allowed.'), { status: 400 })
  }
  const manifest = computeGroupManifest(merged)
  const spec = manifest.spec
  const landscape = merged.orientation === 'Landscape'
  const doc = await PDFDocument.create(), mm = 72 / 25.4
  const [W, H] = (landscape ? [297, 210] : [210, 297]).map(v => v * mm)
  const m = spec.margin * mm
  const slots = buildSlots(spec.nup, spec.nupOrder, W, H, m, landscape)

  const assetCache = new Map()
  for (const p of manifest.placementsPerCopy) {
    if (assetCache.has(p.fileId)) continue
    const buf = Buffer.from(await readFileFn(p.fileId))
    const isPdf = buf.subarray(0, 5).toString() === '%PDF-'
    assetCache.set(p.fileId, isPdf
      ? { pdf: await PDFDocument.load(buf, { updateMetadata: false }), photo: null }
      : { pdf: null, photo: await doc.embedPng(await sharp(buf, { limitInputPixels: 40000000 }).rotate().png().toBuffer()) })
  }

  const contentPages = []
  const copyLoops = manifest.materializeCopies ? manifest.copies : 1
  for (let cIdx = 0; cIdx < copyLoops; cIdx++) {
    for (let start = 0; start < manifest.placementsPerCopy.length; start += spec.nup) {
      const sheet = doc.addPage([W, H])
      contentPages.push(sheet)
      for (let sIdx = 0; sIdx < spec.nup && start + sIdx < manifest.placementsPerCopy.length; sIdx++) {
        const ref = manifest.placementsPerCopy[start + sIdx]
        await drawPlacement(doc, sheet, slots[sIdx], assetCache.get(ref.fileId), ref.page, spec)
      }
    }
    if (manifest.materializeCopies && manifest.duplex && manifest.sidesPerCopy % 2 === 1) {
      // Preserve clean copy boundary on duplex printers: odd copy leaves blank reverse instead of bleeding next copy onto back
      doc.addPage([W, H])
    }
  }

  let markStatus = 'SKIPPED_CLEAN'
  let markReason = 'CLEAN_DEFAULT'
  const targetSideIndices = []
  const wantMark = !!(markOpts && markOpts.enabled && markOpts.consent && markOpts.groupRef && !merged.cleanPrint)
  if (!wantMark) {
    if (markOpts?.enabled === false) markStatus = 'SKIPPED_POLICY'
    else if (merged.cleanPrint || markOpts?.consent === false) markStatus = 'SKIPPED_CLEAN'
  } else {
    // Check bottom-right safe empty printable margin (must leave >=4mm margin and non-fill content)
    const minSafePts = 4 * mm
    if (m < minSafePts || spec.fit === 'Fill' || spec.scale > 105) {
      markStatus = 'SKIPPED_NO_SAFE_MARGIN'
      markReason = 'NO_SAFE_MARGIN'
    } else if (contentPages.length > 0) {
      const font = await doc.embedFont(StandardFonts.Helvetica)
      const targets = contentPages.length === 1
        ? [[0, `S-${markOpts.groupRef}`]]
        : [[0, `F-${markOpts.groupRef}`], [contentPages.length - 1, `L-${markOpts.groupRef}`]]
      const gray = rgb(0.502, 0.502, 0.502) // #808080 neutral grayscale
      for (const [idx, label] of targets) {
        const pg = contentPages[idx]
        const tw = font.widthOfTextAtSize(label, 7)
        const tx = Math.max(8, W - tw - 8)
        const ty = 6
        if (m < 11 || ty + 8 > m) {
          markStatus = 'SKIPPED_NO_SAFE_MARGIN'
          markReason = 'NO_SAFE_MARGIN'
          targetSideIndices.length = 0
          break
        }
        pg.drawText(label, { x: tx, y: ty, size: 7, font, color: gray, opacity: 0.6 })
        targetSideIndices.push(idx)
      }
      if (targetSideIndices.length) {
        markStatus = 'APPLIED'
        markReason = ''
      }
    }
  }

  return {
    buffer: Buffer.from(await doc.save()),
    markStatus,
    markReason,
    targetSideIndices,
    expectedSides: manifest.printedSides,
    expectedSheets: manifest.physicalSheetsPlanned
  }
}

async function composeGroupPdf(readFileFn, group, layoutOverride = null, markOpts = null) {
  const res = await composeGroupPdfWithMeta(readFileFn, group, layoutOverride, markOpts)
  return res.buffer
}

async function composeA4(buffer, pages, options, landscape = false) {
  return composeGroupPdf(async () => buffer, {
    orientation: landscape ? 'Landscape' : 'Portrait',
    duplex: false,
    copies: 1,
    layout: options,
    files: [{ id: 'single', pages, colors: [] }]
  })
}

module.exports = { layout, layoutHash, computeGroupManifest, composeGroupPdf, composeGroupPdfWithMeta, composeA4, groupOrdinalSuffix, formatBundleRef }
