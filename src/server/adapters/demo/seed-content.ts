import { deflateSync } from "node:zlib"

/**
 * Generators for the demo seed files. Everything is produced in code so the
 * repo ships no binary fixtures, and every file is a real, previewable file.
 */

const enc = new TextEncoder()

// --- PNG -------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(enc.encode(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

/** Layered "strata" landscape: dusk sky over banded cloud layers. */
export function makeStrataPng(width = 960, height = 600): Uint8Array {
  const raw = new Uint8Array((width * 3 + 1) * height)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1)
    raw[row] = 0 // filter: none
    const t = y / height
    for (let x = 0; x < width; x++) {
      const u = x / width
      // Sky: indigo to apricot, then cloud bands that undulate gently.
      let r = lerp(28, 245, t ** 1.6)
      let g = lerp(36, 185, t ** 1.8)
      let b = lerp(92, 150, t)
      for (let band = 0; band < 4; band++) {
        const center = 0.45 + band * 0.13 + Math.sin(u * 6 + band * 1.7) * 0.025
        const d = Math.abs(t - center)
        const k = Math.max(0, 1 - d / 0.05) * (0.55 - band * 0.08)
        r = lerp(r, 230 - band * 25, k)
        g = lerp(g, 225 - band * 30, k)
        b = lerp(b, 245 - band * 20, k)
      }
      const i = row + 1 + x * 3
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
    }
  }
  const header = new Uint8Array(13)
  const hv = new DataView(header.buffer)
  hv.setUint32(0, width)
  hv.setUint32(4, height)
  header.set([8, 2, 0, 0, 0], 8) // 8-bit RGB
  return concat([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", new Uint8Array(deflateSync(raw, { level: 9 }))),
    pngChunk("IEND", new Uint8Array()),
  ])
}

// --- SVG -------------------------------------------------------------------

export function makeSunsetSvg(): Uint8Array {
  return enc.encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2b2f6b"/><stop offset=".55" stop-color="#e98a6f"/><stop offset="1" stop-color="#f7c98b"/>
    </linearGradient>
  </defs>
  <rect width="800" height="500" fill="url(#sky)"/>
  <circle cx="520" cy="300" r="70" fill="#ffd9a0" opacity=".9"/>
  <path d="M0 330 Q200 290 400 320 T800 310 V500 H0Z" fill="#b8587a" opacity=".75"/>
  <path d="M0 380 Q220 340 430 375 T800 360 V500 H0Z" fill="#7d3f6e" opacity=".85"/>
  <path d="M0 430 Q240 400 460 425 T800 415 V500 H0Z" fill="#3d2552"/>
</svg>`)
}

// --- PDF -------------------------------------------------------------------

/** Minimal single-page PDF with a title and text lines (Helvetica). */
export function makePdf(title: string, lines: string[]): Uint8Array {
  const esc = (s: string) => s.replace(/[\\()]/g, (m) => `\\${m}`)
  const content = [
    "BT /F1 26 Tf 72 720 Td",
    `(${esc(title)}) Tj`,
    "/F1 12 Tf 0 -36 Td 16 TL",
    ...lines.map((l) => `(${esc(l)}) Tj T*`),
    "ET",
  ].join("\n")
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`,
  ]
  let pdf = "%PDF-1.4\n"
  const offsets: number[] = []
  objects.forEach((obj, i) => {
    offsets.push(enc.encode(pdf).length)
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`
  })
  const xrefAt = enc.encode(pdf).length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
  return enc.encode(pdf)
}

// --- WAV -------------------------------------------------------------------

/** A soft major chord with a slow swell: 16-bit mono PCM. */
export function makeChordWav(seconds = 4, sampleRate = 22050): Uint8Array {
  const samples = Math.floor(seconds * sampleRate)
  const out = new Uint8Array(44 + samples * 2)
  const v = new DataView(out.buffer)
  const ascii = (o: number, s: string) => out.set(enc.encode(s), o)
  ascii(0, "RIFF")
  v.setUint32(4, 36 + samples * 2, true)
  ascii(8, "WAVE")
  ascii(12, "fmt ")
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  ascii(36, "data")
  v.setUint32(40, samples * 2, true)
  const freqs = [261.63, 329.63, 392.0, 523.25]
  for (let i = 0; i < samples; i++) {
    const t = i / sampleRate
    const env = Math.sin(Math.PI * (i / samples)) ** 2
    const s = freqs.reduce((acc, f) => acc + Math.sin(2 * Math.PI * f * t), 0) / freqs.length
    v.setInt16(44 + i * 2, Math.round(s * env * 0.6 * 32767), true)
  }
  return out
}

// --- ZIP -------------------------------------------------------------------

/** A stored (uncompressed) ZIP with text entries. */
export function makeZip(entries: { name: string; text: string }[]): Uint8Array {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const entry of entries) {
    const name = enc.encode(entry.name)
    const data = enc.encode(entry.text)
    const crc = crc32(data)
    const local = new Uint8Array(30 + name.length + data.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, name.length, true)
    local.set(name, 30)
    local.set(data, 30 + name.length)
    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    central.set(name, 46)
    locals.push(local)
    centrals.push(central)
    offset += local.length
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  return concat([...locals, ...centrals, end])
}

export const text = (s: string) => enc.encode(s)
