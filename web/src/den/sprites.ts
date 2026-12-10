import * as THREE from "three"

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

const FONT = "600 34px ui-rounded, 'SF Pro Rounded', system-ui, sans-serif"

/** Wrap text into at most `lines` lines of `width` px. */
const wrap = (g: CanvasRenderingContext2D, text: string, width: number, lines: number) => {
  const words = text.split(/\s+/)
  const out: Array<string> = []
  let cur = ""
  for (const w of words) {
    const next = cur ? cur + " " + w : w
    if (g.measureText(next).width > width && cur) {
      out.push(cur)
      cur = w
    } else cur = next
  }
  if (cur) out.push(cur)
  if (out.length > lines) {
    out.length = lines
    out[lines - 1] = truncate(out[lines - 1]!, Math.max(4, out[lines - 1]!.length - 1)) + (out[lines - 1]!.endsWith("…") ? "" : "…")
  }
  return out
}

export const nameTagTexture = (name: string) =>
  tex(`name:${name}`, 256, 64, (g) => {
    g.font = "700 30px ui-rounded, 'SF Pro Rounded', system-ui, sans-serif"
    const w = Math.min(244, g.measureText(truncate(name, 14)).width + 36)
    g.fillStyle = "rgba(20,40,70,0.72)"
    roundRect(g, 128 - w / 2, 8, w, 48, 24)
    g.fill()
    g.fillStyle = "#fff"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(truncate(name, 14), 128, 33)
  })

export const letterTexture = (count: number) =>
  tex(`mail:${Math.min(count, 9)}`, 128, 128, (g) => {
    g.fillStyle = "#fffaf0"
    g.strokeStyle = "#c9884a"
    g.lineWidth = 6
    roundRect(g, 14, 30, 100, 70, 8)
    g.fill()
    g.stroke()
    g.beginPath()
    g.moveTo(16, 34)
    g.lineTo(64, 74)
    g.lineTo(112, 34)
    g.stroke()
    g.fillStyle = "#ff4d4d"
    g.beginPath()
    g.arc(104, 28, 22, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = "#fff"
    g.font = "800 28px system-ui, sans-serif"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(count > 9 ? "9+" : String(count), 104, 30)
  })

export const gearTexture = () =>
  tex("gear", 128, 128, (g) => {
    g.translate(64, 64)
    g.fillStyle = "#ffcf5c"
    g.strokeStyle = "#a86a12"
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
    g.fillStyle = "#fff6d8"
    g.beginPath()
    g.arc(0, 0, 16, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  })

export const dropTexture = () =>
  tex("drop", 64, 64, (g) => {
    g.fillStyle = "#6fc8ff"
    g.strokeStyle = "#2c7fc2"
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

const drawIcon = (g: CanvasRenderingContext2D, kind: string, cx: number, cy: number) => {
  g.save()
  g.translate(cx, cy)
  if (kind === "wake") {
    g.fillStyle = "#ff4d4d"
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
    g.fillStyle = "#e8504a"
    g.fillRect(-4, -20, 8, 40)
    g.fillRect(-22, -4, 44, 8)
  }
  g.restore()
}

/** A speech/thought bubble. `kind`: chat | wake | notify | task | thought. */
export const bubbleTexture = (kind: string, text: string, cloud: boolean) =>
  tex(`bubble:${kind}:${cloud ? 1 : 0}:${text}`, 512, 160, (g) => {
    const hasIcon = kind === "wake" || kind === "notify" || kind === "task"
    g.fillStyle = cloud ? "rgba(240,247,255,0.96)" : "rgba(255,255,255,0.98)"
    g.strokeStyle = cloud ? "#9bb8de" : "#7aa0c9"
    g.lineWidth = 5
    if (cloud) {
      // cloud: overlapping circles along the outline, then the body
      const bubbles: Array<[number, number, number]> = [[70, 55, 40], [150, 38, 44], [250, 34, 48], [350, 38, 44], [440, 55, 40], [70, 95, 40], [150, 108, 40], [250, 112, 42], [350, 108, 40], [440, 95, 40]]
      g.beginPath()
      for (const [x, y, r] of bubbles) {
        g.moveTo(x + r, y)
        g.arc(x, y, r, 0, Math.PI * 2)
      }
      g.fill()
      g.stroke()
      g.fillRect(70, 40, 370, 70)
      g.fillStyle = cloud ? "rgba(240,247,255,0.96)" : "#fff"
    } else {
      roundRect(g, 8, 8, 496, 120, 30)
      g.fill()
      g.stroke()
      g.fillStyle = "#fff"
      g.beginPath()
      g.moveTo(236, 124)
      g.lineTo(256, 154)
      g.lineTo(278, 124)
      g.fill()
    }
    g.fillStyle = "#1e3a5f"
    g.font = FONT
    g.textBaseline = "middle"
    const left = hasIcon ? 100 : 40
    if (hasIcon) drawIcon(g, kind, 56, 68)
    g.textAlign = "left"
    const lines = wrap(g, text, 512 - left - 40, 2)
    const lh = 40
    const y0 = 68 - ((lines.length - 1) * lh) / 2
    lines.forEach((l, i) => g.fillText(l, left, y0 + i * lh))
  })

export const makeSprite = (map: THREE.Texture, w: number, h: number) => {
  const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false })
  const s = new THREE.Sprite(mat)
  s.scale.set(w, h, 1)
  s.raycast = () => {}
  s.renderOrder = 10
  return s
}

export const signTexture = (text: string) =>
  tex(`sign:${text}`, 256, 52, (g) => {
    g.font = "700 26px ui-rounded, system-ui, sans-serif"
    const t = truncate(text, 18)
    const w = Math.min(248, g.measureText(t).width + 30)
    g.fillStyle = "#c98f55"
    g.strokeStyle = "#7a4a22"
    g.lineWidth = 4
    roundRect(g, 128 - w / 2, 6, w, 38, 8)
    g.fill()
    g.stroke()
    g.fillStyle = "#3b2410"
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.fillText(t, 128, 26)
  })
