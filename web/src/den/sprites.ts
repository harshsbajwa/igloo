import * as THREE from "three"
import { PALETTE } from "./palette.ts"
import { eggSvg } from "../art/egg.ts"
import { flameSvg } from "../art/flame.ts"
import { penguinSvg, type PenguinLook } from "../art/penguin.ts"
import { petSvg, type PetLook } from "../art/pet.ts"

/** Deterministic string hash (FNV-1a), 0..2^32. */
export const hash = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
/** Deterministic 0..1 from a string and a salt. */
export const rand01 = (s: string, salt = 0) => (hash(s + ":" + salt) % 10000) / 10000

export const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s)

const cache = new Map<string, THREE.CanvasTexture>()

const makeCanvas = (w: number, h: number) => {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  return c
}

const tex = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const hit = cache.get(key)
  if (hit) return hit
  const c = makeCanvas(w, h)
  const g = c.getContext("2d")!
  draw(g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  cache.set(key, t)
  return t
}

const roundRect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

/** A small unread-mail dot in the single warm accent. */
export const dotTexture = () =>
  tex("mail-dot", 48, 48, (g) => {
    g.fillStyle = PALETTE.fire
    g.strokeStyle = PALETTE.paper
    g.lineWidth = 5
    g.beginPath()
    g.arc(24, 24, 15, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  })

export const letterTexture = (count: number) =>
  tex(`mail:${Math.min(count, 9)}`, 160, 96, (g) => {
    g.fillStyle = PALETTE.paper
    g.strokeStyle = PALETTE.ink
    g.lineWidth = 5
    roundRect(g, 6, 8, 148, 80, 40)
    g.fill()
    g.stroke()
    // envelope glyph
    g.lineWidth = 5
    roundRect(g, 26, 28, 56, 40, 6)
    g.stroke()
    g.beginPath()
    g.moveTo(28, 32)
    g.lineTo(54, 52)
    g.lineTo(80, 32)
    g.stroke()
    g.fillStyle = PALETTE.ink
    g.font = "800 40px system-ui, sans-serif"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(count > 9 ? "9+" : String(count), 116, 50)
  })

/** Soft radial contact shadow. */
export const shadowTexture = () =>
  tex("shadow", 64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 31)
    r.addColorStop(0, "rgba(18,36,67,0.55)")
    r.addColorStop(0.6, "rgba(18,36,67,0.25)")
    r.addColorStop(1, "rgba(18,36,67,0)")
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
  })

export const gearTexture = () =>
  tex("gear", 128, 128, (g) => {
    g.translate(64, 64)
    g.fillStyle = PALETTE.fire
    g.strokeStyle = PALETTE.fireDeep
    g.lineWidth = 5
    g.beginPath()
    const teeth = 8
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2
      const r = i % 2 === 0 ? 54 : 40
      const a2 = a + (Math.PI * 2) / (teeth * 4)
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      g.lineTo(Math.cos(a2) * r, Math.sin(a2) * r)
    }
    g.closePath()
    g.fill()
    g.stroke()
    g.fillStyle = PALETTE.paper
    g.beginPath()
    g.arc(0, 0, 16, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  })

export const dropTexture = () =>
  tex("drop", 64, 64, (g) => {
    g.fillStyle = "#8fc3ee"
    g.strokeStyle = "#3f78b5"
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(32, 6)
    g.bezierCurveTo(52, 30, 54, 42, 44, 52)
    g.bezierCurveTo(36, 60, 28, 60, 20, 52)
    g.bezierCurveTo(10, 42, 12, 30, 32, 6)
    g.fill()
    g.stroke()
  })

export const zTexture = () =>
  tex("z", 64, 64, (g) => {
    g.fillStyle = "#ffffff"
    g.strokeStyle = "#5b8fd9"
    g.lineWidth = 5
    g.font = "900 48px system-ui, sans-serif"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.strokeText("z", 32, 34)
    g.fillText("z", 32, 34)
  })

const drawIcon = (g: CanvasRenderingContext2D, kind: string, cx: number, cy: number, size = 34) => {
  g.save()
  g.translate(cx, cy)
  g.scale(size / 44, size / 44)
  if (kind === "wake") {
    g.fillStyle = PALETTE.fire
    g.beginPath()
    g.arc(0, 0, 26, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = "#fff"
    g.font = "900 38px system-ui, sans-serif"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText("!", 0, 2)
  } else if (kind === "notify") {
    g.fillStyle = "#fffaf0"
    g.strokeStyle = "#c9884a"
    g.lineWidth = 4
    roundRect(g, -24, -17, 48, 34, 5)
    g.fill()
    g.stroke()
    g.beginPath()
    g.moveTo(-23, -15)
    g.lineTo(0, 4)
    g.lineTo(23, -15)
    g.stroke()
  } else if (kind === "task") {
    g.fillStyle = "#d9a066"
    g.strokeStyle = "#8a5a2b"
    g.lineWidth = 4
    roundRect(g, -22, -20, 44, 40, 4)
    g.fill()
    g.stroke()
    g.fillStyle = PALETTE.fire
    g.fillRect(-4, -20, 8, 40)
    g.fillRect(-22, -4, 44, 8)
  }
  g.restore()
}

export const makeSprite = (map: THREE.Texture, w: number, h: number) => {
  const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false })
  const s = new THREE.Sprite(mat)
  if (map.userData.ww) s.scale.set(map.userData.ww, map.userData.wh, 1)
  else s.scale.set(w, h, 1)
  s.raycast = () => {}
  s.renderOrder = 10
  return s
}


// ---------------------------------------------------------------------------
// Labels: one drawn image per label (shape, tail and text together), sized from measured text.

const UI_FONT = "ui-rounded, 'SF Pro Rounded', system-ui, sans-serif"
/** Screen px per world unit at the den's camera distance; labels keep a constant, legible size. */
const PPU = 150
const DPR = 2

interface LabelStyle {
  fill: string
  stroke: string
  ink: string
  font: number
  weight: number
  tail: "none" | "speech" | "thought"
  maxLines: number
  maxChars: number
  icon?: string
}

let scratch: CanvasRenderingContext2D | null = null

/** Break into at most `maxLines` lines of about `maxChars`, with an ellipsis if text remains. */
const wrapChars = (text: string, maxChars: number, maxLines: number): Array<string> => {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: Array<string> = []
  let cur = ""
  let i = 0
  for (; i < words.length; i++) {
    let w = words[i]!
    if (w.length > maxChars) w = w.slice(0, maxChars - 1) + "…"
    const next = cur ? cur + " " + w : w
    if (next.length > maxChars && cur) {
      lines.push(cur)
      if (lines.length === maxLines) {
        cur = ""
        break
      }
      cur = w
    } else cur = next
  }
  if (cur && lines.length < maxLines) lines.push(cur)
  if (i < words.length && lines.length > 0) {
    const last = lines[lines.length - 1]!
    if (!last.endsWith("…")) lines[lines.length - 1] = (last.length >= maxChars ? last.slice(0, maxChars - 1) : last) + "…"
  }
  return lines.length ? lines : [""]
}

const labelTex = (key: string, text: string, st: LabelStyle) => {
  const hit = cache.get(key)
  if (hit) return hit
  scratch ??= document.createElement("canvas").getContext("2d")!
  const font = `${st.weight} ${st.font}px ${UI_FONT}`
  scratch.font = font
  const lines = wrapChars(text, st.maxChars, st.maxLines)
  const textW = Math.max(...lines.map((l) => scratch!.measureText(l).width))
  const lh = Math.round(st.font * 1.25)
  const padX = Math.round(st.font * 0.9)
  const padY = Math.round(st.font * 0.55)
  const iconW = st.icon ? st.font * 1.6 : 0
  const bw = Math.ceil(textW + padX * 2 + iconW)
  const bh = Math.ceil(lines.length * lh + padY * 2)
  const margin = 3
  const tailH = st.tail === "none" ? 0 : st.tail === "speech" ? 9 : 16
  const cw = bw + margin * 2
  const ch = bh + tailH + margin * 2
  const c = makeCanvas(Math.ceil(cw * DPR), Math.ceil(ch * DPR))
  const g = c.getContext("2d")!
  g.scale(DPR, DPR)
  g.fillStyle = st.fill
  g.strokeStyle = st.stroke
  g.lineWidth = 2
  g.lineJoin = "round"
  const r = Math.min(bh / 2, 16)
  roundRect(g, margin, margin, bw, bh, r)
  g.fill()
  g.stroke()
  if (st.tail === "speech") {
    const cx = cw / 2
    g.beginPath()
    g.moveTo(cx - 7, margin + bh - 1)
    g.lineTo(cx, margin + bh + tailH)
    g.lineTo(cx + 7, margin + bh - 1)
    g.closePath()
    g.fill()
    g.stroke()
    // cover the seam
    g.fillStyle = st.fill
    g.fillRect(cx - 6, margin + bh - 3, 12, 4)
  } else if (st.tail === "thought") {
    g.beginPath()
    g.arc(cw / 2, margin + bh + 5, 4.5, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    g.beginPath()
    g.arc(cw / 2 + 3, margin + bh + 13, 2.5, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  }
  if (st.icon) drawIcon(g, st.icon, margin + padX + st.font * 0.55, margin + bh / 2, st.font)
  g.fillStyle = st.ink
  g.font = font
  g.textBaseline = "middle"
  g.textAlign = "left"
  const x0 = margin + padX + iconW
  const y0 = margin + bh / 2 - ((lines.length - 1) * lh) / 2
  lines.forEach((l, i) => g.fillText(l, x0, y0 + i * lh + 0.5))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  t.userData.ww = cw / PPU
  t.userData.wh = ch / PPU
  cache.set(key, t)
  return t
}

export const nameTagTexture = (name: string) =>
  labelTex(`name:${name}`, name, { fill: "#17294a", stroke: "#17294a", ink: "#ffffff", font: 14, weight: 700, tail: "none", maxLines: 1, maxChars: 24 })

export const signTexture = (text: string) =>
  labelTex(`sign:${text}`, text, { fill: "#d9b48a", stroke: "#6a4626", ink: "#3a2412", font: 12, weight: 700, tail: "none", maxLines: 2, maxChars: 28 })

/** A speech/thought bubble. `kind`: chat | wake | notify | task | thought. */
export const bubbleTexture = (kind: string, text: string, cloud: boolean) =>
  labelTex(`bubble:${kind}:${cloud ? 1 : 0}:${text}`, text || " ", {
    fill: "#ffffff",
    stroke: cloud ? "#9bb4d4" : "#7f9cc4",
    ink: "#17294a",
    font: 15,
    weight: 600,
    tail: cloud ? "thought" : "speech",
    maxLines: 2,
    maxChars: 22,
    ...(kind === "wake" || kind === "notify" || kind === "task" ? { icon: kind } : {})
  })

/** Point a label sprite at a (new) label texture and size it from the texture. */
export const setLabel = (s: THREE.Sprite, t: THREE.Texture) => {
  s.material.map = t
  s.material.needsUpdate = true
  s.scale.set(t.userData.ww, t.userData.wh, 1)
}

// ---------------------------------------------------------------------------
// SVG sprites and tiled room textures

const svgCache = new Map<string, THREE.CanvasTexture>()

/** A CanvasTexture drawn from an SVG string (loaded through an Image data: URL), cached by key. */
export const svgTexture = (key: string, svg: string, w = 256, h = 256) => {
  const hit = svgCache.get(key)
  if (hit) return hit
  const c = makeCanvas(w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  const img = new Image()
  img.onload = () => {
    c.getContext("2d")!.drawImage(img, 0, 0, w, h)
    t.needsUpdate = true
  }
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace("<svg ", `<svg width="${w}" height="${h}" `))
  svgCache.set(key, t)
  return t
}

export const petTexture = (look: { [K in keyof PetLook]?: PetLook[K] | undefined }) =>
  svgTexture(`pet:${JSON.stringify(look)}`, petSvg(look as PetLook))
export const penguinTexture = (look: PenguinLook) => svgTexture(`peng:${look.hue}`, penguinSvg(look), 192, 256)
export const eggTexture = (hue: number, cracked: boolean) => svgTexture(`egg:${hue}:${cracked}`, eggSvg(hue, cracked))
export const flameTexture = () => svgTexture("flame", flameSvg(), 128, 192)

export const shardTexture = () =>
  tex("shard", 32, 32, (g) => {
    g.fillStyle = "#f6efe2"
    g.strokeStyle = "#cdbd9f"
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(16, 3)
    g.lineTo(29, 27)
    g.lineTo(5, 24)
    g.closePath()
    g.fill()
    g.stroke()
  })

const tiled = new Map<string, THREE.Texture>()
/** A repeating room texture from /textures. Cached per url and repeat. */
export const tiledTexture = (url: string, rx: number, ry: number) => {
  const key = `${url}:${rx}:${ry}`
  const hit = tiled.get(key)
  if (hit) return hit
  const t = new THREE.TextureLoader().load(url)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(rx, ry)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  tiled.set(key, t)
  return t
}
