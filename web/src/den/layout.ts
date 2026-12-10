import * as THREE from "three"
import { SHELF_HALF_W, SHELF_Z, shelfTop } from "./room.ts"

/**
 * Screen-space bookkeeping shared by every actor and label.
 * Rects are in "vertical NDC units" (the viewport is 2 tall and 2*aspect wide), so
 * widths and heights scale with distance like the sprites they stand for.
 */
export interface Rect { x0: number; y0: number; x1: number; y1: number }

export const Layout = { camera: null as THREE.PerspectiveCamera | null, rows: 1, aspect: 1 }

const v = new THREE.Vector3()

/** A rect standing on the floor point (x, y, z), w wide and h tall in world units. */
export const rectAt = (x: number, y: number, z: number, w: number, h: number): Rect | null => {
  const cam = Layout.camera
  if (!cam) return null
  v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse)
  const d = -v.z
  if (d < 0.5) return null
  const k = 1 / (d * Math.tan((cam.fov * Math.PI) / 360))
  const bx = v.x * k
  const by = v.y * k
  return { x0: bx - (w * k) / 2, x1: bx + (w * k) / 2, y0: by, y1: by + h * k }
}

export const hit = (a: Rect, b: Rect, pad = 0) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad

export const shelfRect = (): Rect | null => {
  const r = rectAt(0, 0, SHELF_Z, SHELF_HALF_W * 2, shelfTop(Layout.rows))
  return r
}

const actors = new Map<string, { rect: Rect; at: number }>()
const labels = new Map<string, { rect: Rect; prio: number; at: number }>()

export const publishActor = (id: string, rect: Rect | null) => {
  if (rect) actors.set(id, { rect, at: performance.now() })
}

const FRESH = 400

export interface Placement { dx: number; dy: number; opacity: number }
interface LabelState { pick: number; opacity: number }
const states = new Map<string, LabelState>()

const CANDIDATES: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [0, 0.45], [0, 0.95], [1.2, 0.25], [-1.2, 0.25], [1.3, 0.8], [-1.3, 0.8], [0, 1.5]
]
/** Keep label tops under the app's top bar. */
const TOP = 0.84

/**
 * Pick an offset for a label so it clears every other actor and the shelf, then fade it
 * if a more important label still collides. `w`/`h` are the label's world size; its
 * bottom-centre sits at (x, y, z).
 */
export const placeLabel = (
  id: string,
  selfActor: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  prio: number,
  dt: number
): Placement => {
  const now = performance.now()
  const st = states.get(id) ?? { pick: 0, opacity: 1 }
  states.set(id, st)
  const shelf = shelfRect()
  const bodies: Array<Rect> = []
  for (const [aid, a] of actors) if (aid !== selfActor && now - a.at < FRESH) bodies.push(a.rect)
  const clear = (i: number) => {
    const [dx, dy] = CANDIDATES[i]!
    const r = rectAt(x + dx, y + dy, z, w, h)
    if (!r) return true
    if (r.y1 > TOP) return false
    if (shelf && hit(r, shelf)) return false
    for (const b of bodies) if (hit(r, b)) return false
    return true
  }
  if (!clear(st.pick)) {
    const next = CANDIDATES.findIndex((_, i) => clear(i))
    st.pick = next < 0 ? 0 : next
  }
  const [dx, dy] = CANDIDATES[st.pick]!
  const rect = rectAt(x + dx, y + dy, z, w, h)
  let want = 1
  if (rect) {
    for (const [lid, l] of labels) {
      if (lid === id || now - l.at > FRESH) continue
      if ((l.prio > prio || (l.prio === prio && lid < id)) && hit(rect, l.rect)) want = 0
    }
  }
  st.opacity += (want - st.opacity) * Math.min(1, dt * 8)
  if (rect && st.opacity > 0.25) labels.set(id, { rect, prio, at: now })
  else labels.delete(id)
  return { dx, dy, opacity: st.opacity }
}

export const dropLabel = (id: string) => {
  labels.delete(id)
}
