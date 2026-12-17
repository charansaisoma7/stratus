/**
 * Records the README demo against the seeded demo account:
 *   docs/assets/demo.gif          animated walkthrough (shown in the README)
 *   docs/assets/demo.webm         the same walkthrough as video
 *   docs/assets/screenshots/*.png still screenshots, dark and light
 *
 *   npm run build && npm run record:demo
 *
 * If nothing answers at DEMO_URL (default http://localhost:3000) the script
 * starts `next start` itself in demo mode and stops it afterwards.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { mkdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"

import { chromium, type Page } from "@playwright/test"
import { GIFEncoder, applyPalette, quantize } from "gifenc"
import { PNG } from "pngjs"

const ROOT = path.resolve(import.meta.dirname, "..")
const OUT = path.join(ROOT, "docs", "assets")
const SHOTS = path.join(OUT, "screenshots")
const PORT = Number(process.env.DEMO_PORT ?? 3000)
const BASE = process.env.DEMO_URL ?? `http://localhost:${PORT}`
const VIEWPORT = { width: 1200, height: 750 }
const FRAME_MS = 100 // capture interval for the GIF

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Stops the server and its children (on Windows `kill()` only ends the shell). */
function stopServer(child: ChildProcess) {
  if (process.platform === "win32" && child.pid) {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" })
  } else {
    child.kill()
  }
}

async function reachable(url: string) {
  try {
    return (await fetch(url, { redirect: "manual" })).status < 500
  } catch {
    return false
  }
}

async function ensureServer(): Promise<ChildProcess | null> {
  if (await reachable(`${BASE}/sign-in`)) return null
  console.log(`Starting the app in demo mode on ${BASE} …`)
  const child = spawn(`npx next start -p ${PORT}`, {
    cwd: ROOT,
    shell: true,
    stdio: "ignore",
    env: {
      ...process.env,
      STRATUS_DEMO_MODE: "true",
      // The seeded files total ~245 KB; a small quota gives the storage chart
      // something to show (against the default 2 GB it reads "<1%").
      STORAGE_QUOTA_BYTES: process.env.STORAGE_QUOTA_BYTES ?? String(400 * 1024),
      // Throwaway value for this local recording only.
      STRATUS_SIGNING_SECRET:
        process.env.STRATUS_SIGNING_SECRET ?? "record-demo-signing-secret-local-only-0000",
    },
  })
  for (let i = 0; i < 120; i++) {
    if (await reachable(`${BASE}/sign-in`)) return child
    await pause(500)
  }
  stopServer(child)
  throw new Error(`The app did not start on ${BASE}. Did you run \`npm run build\`?`)
}

/** Screenshots the page every FRAME_MS until stopped; drops repeated frames. */
function startCapture(page: Page) {
  const frames: { png: Buffer; ms: number }[] = []
  let running = true
  const loop = (async () => {
    let last = Date.now()
    while (running) {
      const png = await page.screenshot({ animations: "allow" }).catch(() => null)
      const now = Date.now()
      if (png) {
        const prev = frames.at(-1)
        if (prev && prev.png.equals(png)) prev.ms += now - last
        else frames.push({ png, ms: now - last })
      }
      last = now
      const wait = FRAME_MS - (Date.now() - now)
      if (wait > 0) await pause(wait)
    }
  })()
  return async () => {
    running = false
    await loop
    return frames
  }
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const DITHER = 6 // amplitude in 8-bit levels

/** Encodes frames at half resolution, which keeps the GIF a sensible size. */
function encodeGif(frames: { png: Buffer; ms: number }[]) {
  const gif = GIFEncoder()
  for (const [i, frame] of frames.entries()) {
    const src = PNG.sync.read(frame.png)
    const w = Math.floor(src.width / 2)
    const h = Math.floor(src.height / 2)
    const rgba = new Uint8Array(w * h * 4)
    // 2x2 box filter
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 4; c++) {
          const at = (yy: number, xx: number) => src.data[(yy * src.width + xx) * 4 + c]!
          rgba[(y * w + x) * 4 + c] =
            (at(2 * y, 2 * x) +
              at(2 * y, 2 * x + 1) +
              at(2 * y + 1, 2 * x) +
              at(2 * y + 1, 2 * x + 1)) >>
            2
        }
      }
    }
    const palette = quantize(rgba, 256)
    // Light ordered dither so dark gradients don't band into visible contours.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const offset = (BAYER[(y & 3) * 4 + (x & 3)]! / 16 - 0.5) * DITHER
        for (let c = 0; c < 3; c++) {
          const i = (y * w + x) * 4 + c
          rgba[i] = Math.min(255, Math.max(0, Math.round(rgba[i]! + offset)))
        }
      }
    }
    const index = applyPalette(rgba, palette)
    // The first frame's delay is the time it stayed on screen before the next one.
    const delay = Math.max(40, frames[i + 1]?.ms ?? 1500)
    gif.writeFrame(index, w, h, { palette, delay, repeat: 0 })
  }
  gif.finish()
  return Buffer.from(gif.bytes())
}

async function walkthrough(page: Page) {
  await page.goto(`${BASE}/sign-in`)
  await pause(800)
  await page.getByRole("button", { name: "Explore the demo account" }).click()
  await page.waitForURL(/\/dashboard$/)
  await pause(2600) // storage ring sweep and count-up

  await page.getByRole("link", { name: "My files" }).first().click()
  await page.waitForURL(/\/files$/)
  await pause(1400)

  await page.getByRole("link", { name: "Folder Projects" }).click()
  await page.waitForURL(/\/files\/folder\//)
  await pause(1400)

  await page.keyboard.press("Control+k")
  await page.getByPlaceholder("Search files and pages…").pressSequentially("offsite", { delay: 90 })
  await pause(900)
  await page.keyboard.press("Enter")
  await pause(1800)
  await page.keyboard.press("Escape")
  await pause(600)

  await page.goto(`${BASE}/files/documents`)
  await pause(1000)
  await page.getByRole("button", { name: "Actions for Q4 roadmap.pdf" }).click()
  await page.getByRole("menuitem", { name: "Share" }).click()
  await pause(900)
  const dialog = page.getByRole("dialog")
  if (await dialog.getByRole("button", { name: "Create link" }).isVisible()) {
    await dialog.getByRole("button", { name: "Create link" }).click()
  }
  await pause(1800)
  await page.keyboard.press("Escape")
  await pause(500)

  await page.getByRole("button", { name: "Toggle light and dark theme" }).click()
  await pause(400)
  await page.getByRole("link", { name: "Overview" }).first().click()
  await page.waitForURL(/\/dashboard$/)
  await pause(2600)
}

async function screenshots(page: Page, theme: "dark" | "light") {
  await page.evaluate((t) => localStorage.setItem("theme", t), theme)
  const shot = async (name: string) => {
    await pause(1800) // let entrance motion settle
    await page.screenshot({ path: path.join(SHOTS, `${name}-${theme}.png`) })
  }
  await page.goto(`${BASE}/dashboard`)
  await shot("dashboard")
  await page.goto(`${BASE}/files`)
  await shot("files")
  await page.goto(`${BASE}/shared`)
  await shot("shared")
  await page.goto(`${BASE}/files/images`)
  await page.getByRole("button", { name: /^Team offsite\.png,/ }).click()
  await shot("preview")
  await page.keyboard.press("Escape")
}

async function main() {
  await mkdir(SHOTS, { recursive: true })
  const server = await ensureServer()
  const browser = await chromium.launch()
  const videoDir = path.join(OUT, ".video-tmp")
  try {
    // 1. Walkthrough: video + GIF frames
    const context = await browser.newContext({
      viewport: VIEWPORT,
      colorScheme: "dark",
      reducedMotion: "no-preference",
      recordVideo: { dir: videoDir, size: VIEWPORT },
    })
    const page = await context.newPage()
    const stop = startCapture(page)
    await walkthrough(page)
    const frames = await stop()
    await context.close() // finishes the video file
    await page.video()?.saveAs(path.join(OUT, "demo.webm"))
    const gif = encodeGif(frames)
    await writeFile(path.join(OUT, "demo.gif"), gif)
    console.log(`demo.gif: ${frames.length} frames, ${(gif.length / 1024 / 1024).toFixed(1)} MB`)

    // 2. Still screenshots in both themes (fresh demo session each)
    for (const theme of ["dark", "light"] as const) {
      const ctx = await browser.newContext({ viewport: VIEWPORT, colorScheme: theme })
      const p = await ctx.newPage()
      await p.goto(`${BASE}/sign-in`)
      await p.getByRole("button", { name: "Explore the demo account" }).click()
      await p.waitForURL(/\/dashboard$/)
      await screenshots(p, theme)
      await ctx.close()
    }

    // 3. Phone screenshot
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      colorScheme: "dark",
    })
    const mp = await phone.newPage()
    await mp.goto(`${BASE}/sign-in`)
    await mp.getByRole("button", { name: "Explore the demo account" }).click()
    await mp.waitForURL(/\/dashboard$/)
    await mp.goto(`${BASE}/files`)
    await pause(1800)
    await mp.screenshot({ path: path.join(SHOTS, "mobile-dark.png") })
    await phone.close()
    console.log(`Saved demo and screenshots to ${path.relative(ROOT, OUT)}`)
  } finally {
    await browser.close()
    await rm(videoDir, { recursive: true, force: true }).catch(() => {})
    if (server) stopServer(server)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
