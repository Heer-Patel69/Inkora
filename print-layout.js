const crypto = require('node:crypto')
const { PDFDocument, degrees, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = require('pdf-lib')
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
  if (![1, 2, 4].includes(nup)) throw Object.assign(Error('Invalid pages per sheet (1, 2, or 4)'), { status: 400 })
  out.nup = nup
  out.nupOrder = raw?.nupOrder === 'stacked' ? 'stacked' : 'side_by_side'
  return out
}

function layoutHash(groups) {
  return crypto.createHash('sha256').update(JSON.stringify((groups || []).map(g => ({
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

// One canonical print-ready sheet artifact. Spooler/driver scaling disabled on physical agent.
async function composeA4(buffer, pages, options, landscape = false) {
  buffer = Buffer.from(buffer)
  const spec = layout(options), doc = await PDFDocument.create(), mm = 72 / 25.4
  const [W, H] = (landscape ? [297, 210] : [210, 297]).map(v => v * mm)
  const m = spec.margin * mm
  const pdf = buffer.subarray(0, 5).toString() === '%PDF-' ? await PDFDocument.load(buffer, { updateMetadata: false }) : null
  const photo = pdf ? null : await doc.embedPng(await sharp(buffer, { limitInputPixels: 40000000 }).rotate().png().toBuffer())

  const slots = spec.nup === 1
    ? [{ x0: m, y0: m, sw: W - 2 * m, sh: H - 2 * m }]
    : spec.nup === 2
      ? (spec.nupOrder === 'stacked'
        ? [
          { x0: m, y0: H / 2 + m / 2, sw: W - 2 * m, sh: H / 2 - 1.5 * m },
          { x0: m, y0: m, sw: W - 2 * m, sh: H / 2 - 1.5 * m }
        ]
        : [
          { x0: m, y0: m, sw: W / 2 - 1.5 * m, sh: H - 2 * m },
          { x0: W / 2 + m / 2, y0: m, sw: W / 2 - 1.5 * m, sh: H - 2 * m }
        ])
      : [
        { x0: m, y0: H / 2 + m / 2, sw: W / 2 - 1.5 * m, sh: H / 2 - 1.5 * m },
        { x0: W / 2 + m / 2, y0: H / 2 + m / 2, sw: W / 2 - 1.5 * m, sh: H / 2 - 1.5 * m },
        { x0: m, y0: m, sw: W / 2 - 1.5 * m, sh: H / 2 - 1.5 * m },
        { x0: W / 2 + m / 2, y0: m, sw: W / 2 - 1.5 * m, sh: H / 2 - 1.5 * m }
      ]

  for (let start = 0; start < pages.length; start += spec.nup) {
    const sheet = doc.addPage([W, H])
    for (let sIdx = 0; sIdx < spec.nup && start + sIdx < pages.length; sIdx++) {
      const index = pages[start + sIdx]
      const slot = slots[sIdx]
      const src = pdf?.getPage(index - 1)
      if (src && !src.node.Contents()) continue
      const box = src?.getCropBox()
      const image = src ? await doc.embedPage(src, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height }) : photo
      const angle = (spec.rotation + (src?.getRotation().angle || 0) + 360) % 360
      const w = image.width, h = image.height
      const cw = w * (1 - (spec.left + spec.right) / 100), ch = h * (1 - (spec.top + spec.bottom) / 100)
      const [aw, ah] = angle % 180 ? [ch, cw] : [cw, ch]
      const rx = slot.sw / aw, ry = slot.sh / ah
      const factor = (spec.fit === 'Fit' ? Math.min(rx, ry) : spec.fit === 'Fill' ? Math.max(rx, ry) : 1) * spec.scale / 100
      const fw = Math.min(aw * factor, slot.sw), fh = Math.min(ah * factor, slot.sh)
      const { dx, dy } = alignOffsets(spec.align, slot.sw, slot.sh, Math.min(aw * factor, slot.sw), Math.min(ah * factor, slot.sh))
      const cx = slot.x0 + slot.sw / 2 + dx + (spec.offsetX * slot.sw / 200)
      const cy = slot.y0 + slot.sh / 2 + dy - (spec.offsetY * slot.sh / 200)
      const x = (spec.left * w / 100 + cw / 2) * factor
      const y = (spec.bottom * h / 100 + ch / 2) * factor
      const t = angle * Math.PI / 180
      sheet.pushOperators(pushGraphicsState(), rectangle(cx - fw / 2, cy - fh / 2, fw, fh), clip(), endPath())
      const opts = { x: cx - x * Math.cos(t) - y * Math.sin(t), y: cy + x * Math.sin(t) - y * Math.cos(t), width: w * factor, height: h * factor, rotate: degrees(-angle) }
      if (src) sheet.drawPage(image, opts)
      else sheet.drawImage(image, opts)
      sheet.pushOperators(popGraphicsState())
    }
  }
  return Buffer.from(await doc.save())
}

module.exports = { layout, layoutHash, composeA4 }
