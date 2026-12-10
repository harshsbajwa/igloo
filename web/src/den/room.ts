/**
 * Import { roomView } from "./room.ts" and insert roomView(h, onFloorClick)
 * alongside the pets in Den's root group. onFloorClick is the existing
 * (hit: Three.PointerPayload) => DenMessage floor handler and is optional.
 * Replace the old scenery and lights. Set the canvas background to SCENE_BG
 * and settings to { toneMapping: "aces", exposure: 1 }. For landscape use
 * ROOM_CAMERA, looking at its target (+Z is the camera side of the room).
 *
 * FLOOR_RADIUS is the wall seam; WALK_RADIUS leaves clearance for movement.
 * DOOR_POSITION is the arch threshold. DOOR_ANGLE is Three's Y rotation
 * taking local +Z outward through it. FIRE_POSITION and GUEST_SPOT are at
 * ground level. SHELF_SLOTS gives 40 world-space support points, left to
 * right on each shelf, bottom shelf first. Add the ball radius to slot.y.
 */
import * as FrameLoop from "@effect/ui-three/FrameLoop"
import type * as Three from "@effect/ui-three/Three"
import { Effect, Schema } from "effect"
import * as T from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
export { SCENE_BG } from "./palette.ts"

export const FLOOR_RADIUS = 6.6
export const WALK_RADIUS = 4.7
export const DOOR_ANGLE = Math.PI * 0.61
const threshold = 5.96
export const DOOR_POSITION = new T.Vector3(Math.sin(DOOR_ANGLE) * threshold, 0, Math.cos(DOOR_ANGLE) * threshold)
export const FIRE_POSITION = new T.Vector3(3.7, 0, 2.4)
export const GUEST_SPOT = new T.Vector3(1.9, 0, 1.3)
export const ROOM_CAMERA = { position: [0, 5.4, 12.6], target: [0, 0.72, -0.25], fov: 41 } as const

const shelfZ = -5.05
/** The bottom board rests on the floor; rows are added only as memories need them. */
const shelfLevels = [0.14, 0.77, 1.4, 2.03, 2.66]
export const SHELF_PER_ROW = 8
export const SHELF_HALF_W = 2.2
export const SHELF_Z = shelfZ
export const SHELF_SLOTS = shelfLevels.flatMap(y =>
  Array.from({ length: SHELF_PER_ROW }, (_, i) => new T.Vector3((i - (SHELF_PER_ROW - 1) / 2) * 0.49, y, shelfZ))
)
/** Rows needed for n memories (at least one). */
export const shelfRows = (n: number) => Math.max(1, Math.min(shelfLevels.length, Math.ceil(n / SHELF_PER_ROW)))
/** World height of the shelf's top for that many rows. */
export const shelfTop = (rows: number) => shelfLevels[rows - 1]! + 0.32

const tau = Math.PI * 2
const archRadius = 1.05
const spring = 0.84

// Each band stops at the actual intersection of the hemisphere and the
// barrel vault. The closed bands above the keystone meet at the same UV seam.
function domeGeometry() {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  const elevations = [0, 0.12, 0.35, 0.6, spring]
  for (let i = 1; i <= 16; i++) elevations.push(spring + archRadius * Math.sin(i * Math.PI / 32))
  const start = Math.asin((spring + archRadius) / FLOOR_RADIUS)
  for (let i = 1; i <= 32; i++) elevations.push(FLOOR_RADIUS * Math.sin(start + (Math.PI / 2 - start) * i / 32))
  const slices = 128
  for (const [row, y] of elevations.entries()) {
    const r = Math.sqrt(Math.max(0, FLOOR_RADIUS ** 2 - y ** 2))
    const halfWidth = Math.sqrt(Math.max(0, archRadius ** 2 - Math.max(0, y - spring) ** 2))
    const gap = r ? Math.asin(halfWidth / r) : 0
    const shade = 1 - 0.24 * Math.exp(-y * 3)
    for (let j = 0; j <= slices; j++) {
      const arc = gap + (tau - 2 * gap) * j / slices
      const a = arc + DOOR_ANGLE
      const x = Math.sin(a) * r, z = Math.cos(a) * r
      positions.push(x, y, z)
      normals.push(-x / FLOOR_RADIUS, -y / FLOOR_RADIUS, -z / FLOOR_RADIUS)
      colors.push(shade * 0.9, shade * 0.96, shade)
      uv.push(arc / tau * 22, FLOOR_RADIUS * Math.asin(y / FLOOR_RADIUS) / 1.8)
      if (row && j) {
        const d = row * (slices + 1) + j, b = d - slices - 1
        indices.push(b - 1, d - 1, b, b, d - 1, d)
      }
    }
  }
  const g = new T.BufferGeometry()
  for (const [name, data, size] of [["position", positions, 3], ["normal", normals, 3], ["color", colors, 3], ["uv", uv, 2]] as const)
    g.setAttribute(name, new T.Float32BufferAttribute(data, size))
  g.setIndex(indices)
  return g
}

function floorGeometry() {
  const g = new T.RingGeometry(0, FLOOR_RADIUS, 128, 80).rotateX(-Math.PI / 2)
  const vertices = g.getAttribute("position")
  const colors: number[] = []
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), z = vertices.getZ(i)
    const wall = Math.exp(-5 * (FLOOR_RADIUS - Math.hypot(x, z)))
    const hearth = Math.exp(-((x - FIRE_POSITION.x) ** 2 + (z - FIRE_POSITION.z) ** 2) / 0.62)
    const shelf = Math.exp(-((z - shelfZ) ** 2 + Math.max(0, Math.abs(x) - 2.4) ** 2) / 0.2)
    const ambient = 1 - 0.21 * wall - 0.46 * hearth - 0.24 * shelf
    colors.push(ambient * 0.89, ambient * 0.95, ambient)
    g.getAttribute("uv").setXY(i, x / 3.2, z / 3.2)
  }
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3))
  return g
}

function flameMap() {
  const canvas = document.createElement("canvas")
  canvas.width = 192
  canvas.height = 256
  const ctx = canvas.getContext("2d")!
  const paint = (color: string, path: string) => {
    ctx.fillStyle = color
    ctx.fill(new Path2D(path))
  }
  paint("#e96b32", "M95 248 C54 248 23 223 31 179 Q35 156 22 134 Q48 140 54 158 C47 105 110 76 92 9 C143 50 125 110 138 128 Q154 113 156 86 C188 152 167 249 95 248Z")
  paint("#ffad53", "M94 246 C47 243 49 205 53 178 Q64 187 68 193 C62 153 111 124 108 81 Q130 116 114 163 Q117 180 142 149 C161 202 135 247 94 246Z")
  paint("#ffe2a0", "M95 243 C67 240 67 219 74 196 Q77 204 83 207 Q80 184 107 157 Q102 182 117 198 C130 220 117 241 95 243Z")
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function buildRoom() {
  const room = new T.Group()
  const loader = new T.TextureLoader()
  const textures: T.Texture[] = []
  const material = (file: string, options: T.MeshStandardMaterialParameters = {}) => {
    const map = loader.load("/textures/" + file + ".png")
    textures.push(map)
    map.colorSpace = T.SRGBColorSpace
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
    return new T.MeshStandardMaterial({ map, roughness: 1, ...options })
  }
  const mesh = (parent: T.Object3D, g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => {
    const obj = new T.Mesh(g, m)
    obj.position.set(x, y, z)
    parent.add(obj)
    return obj
  }
  mesh(room, domeGeometry(), material("ice-block", { vertexColors: true }))
  mesh(room, floorGeometry(), material("snow-floor", { vertexColors: true }))

  const door = new T.Group()
  door.rotation.y = DOOR_ANGLE
  door.position.copy(DOOR_POSITION)
  room.add(door)
  const outside = material("snow-ground-outside", { color: "#92acc9" })
  outside.map!.repeat.set(2, 1)
  mesh(door, new T.PlaneGeometry(2.6, 1.7).rotateX(-Math.PI / 2), outside, 0, -0.015, 1.1)

  // Individually dressed voussoirs extend back through the wall into a tunnel.
  const ice = ["#c6ddec", "#d6e6ef", "#cbdfe9"].map(color => new T.MeshStandardMaterial({ color, roughness: 1 }))
  const outer = archRadius + 0.28
  const depth = 1.18
  const jamb = new RoundedBoxGeometry(0.28, spring / 2 - 0.008, depth, 2, 0.018)
  for (const side of [-1, 1]) for (const row of [0, 1])
    mesh(door, jamb, ice[row], side * (archRadius + 0.14), spring * (row + 0.5) / 2, depth / 2)
  for (let i = 0; i < 9; i++) {
    const a = i * Math.PI / 9 + 0.004, b = (i + 1) * Math.PI / 9 - 0.004
    const s = new T.Shape()
    s.absarc(0, 0, outer, a, b, false)
    s.absarc(0, 0, archRadius, b, a, true)
    s.closePath()
    const g = new T.ExtrudeGeometry(s, { depth, curveSegments: 5, bevelSegments: 2, bevelSize: 0.008, bevelThickness: 0.014 })
    mesh(door, g, ice[i % 3], 0, spring)
  }

  const oak = material("wood")
  const plank = new RoundedBoxGeometry(SHELF_HALF_W * 2 - 0.1, 0.14, 0.65, 2, 0.045)
  const rail = new RoundedBoxGeometry(SHELF_HALF_W * 2 - 0.35, 0.14, 0.07, 2, 0.022)
  const shelfRowsGroups = shelfLevels.map((y) => {
    const row = new T.Group()
    row.name = "shelf-row"
    mesh(row, plank, oak, 0, y - 0.07, shelfZ)
    // A narrow back rail keeps each row of snowballs on its board.
    mesh(row, rail, oak, 0, y + 0.055, shelfZ - 0.27)
    room.add(row)
    return row
  })
  // Two uprights that grow with the number of rows.
  const post = new RoundedBoxGeometry(0.16, 1, 0.6, 3, 0.055)
  const posts = [-1, 1].map((sd) => mesh(room, post, oak, sd * (SHELF_HALF_W - 0.03), 0.5, shelfZ))

  const hearth = new T.Group()
  hearth.position.copy(FIRE_POSITION)
  room.add(hearth)
  const pebble = new T.SphereGeometry(1, 20, 12)
  const slate = ["#727579", "#7f807b", "#90908a"].map(color => new T.MeshStandardMaterial({ color, roughness: 1 }))
  const ash = mesh(hearth, pebble, new T.MeshStandardMaterial({ color: "#493b33" }), 0, 0.045)
  ash.scale.set(0.59, 0.09, 0.57)
  for (let i = 0; i < 9; i++) {
    const a = i * tau / 9
    const stone = mesh(hearth, pebble, slate[i % 3], Math.sin(a) * 0.55, 0.115, Math.cos(a) * 0.55)
    stone.scale.set(0.208 + Math.sin(i) * 0.02, 0.14 + 0.02 * Math.cos(i), 0.152)
    stone.rotation.set(0, a, 0.12 * Math.cos(i))
  }
  const bark = new T.MeshStandardMaterial({ color: "#614339", roughness: 1 })
  const log = new T.CylinderGeometry(0.098, 0.112, 0.85, 16)
  const end = new T.CircleGeometry(0.084, 16).rotateX(-Math.PI / 2)
  const cut = new T.MeshStandardMaterial({ color: "#c38558" })
  for (const side of [-1, 1]) {
    const stick = mesh(hearth, log, bark, side * 0.12, 0.21, 0)
    stick.rotation.set(Math.PI / 2 - 0.16, 0, side * 0.68, "YXZ")
    mesh(stick, end, cut, 0, 0.426)
  }
  const flame = flameMap()
  textures.push(flame)
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: flame, transparent: true, depthWrite: false, toneMapped: false }))
  sprite.center.set(0.5, 0)
  sprite.position.y = 0.22
  hearth.add(sprite)
  const fire = new T.PointLight("#ffb56d", 23, 15, 2)
  fire.position.y = 1.05
  hearth.add(fire)
  room.add(new T.HemisphereLight("#e4efff", "#b3c5ce", 1.34))
  const moon = new T.DirectionalLight("#d3e7fa", 0.72)
  moon.position.set(-4, 6, 2)
  room.add(moon)

  const dispose = () => {
    const geometry = new Set<T.BufferGeometry>(), materials = new Set<T.Material>()
    room.traverse(obj => {
      if (obj instanceof T.InstancedMesh) obj.dispose()
      if (obj instanceof T.Mesh) geometry.add(obj.geometry)
      if (obj instanceof T.Mesh || obj instanceof T.Sprite) materials.add(obj.material)
    })
    for (const g of geometry) g.dispose()
    for (const m of materials) m.dispose()
    for (const t of textures) t.dispose()
    room.removeFromParent()
  }
  const setRows = (rows: number) => {
    shelfRowsGroups.forEach((r, i) => (r.visible = i < rows))
    const top = shelfTop(rows)
    for (const p of posts) {
      p.scale.y = top
      p.position.y = top / 2
    }
  }
  setRows(1)
  return { room, fire, sprite, setRows, dispose }
}

const Furnish = FrameLoop.step("IglooRoom", { args: { rows: Schema.Number } }, (node: T.Group, args) =>
  Effect.gen(function*() {
    const { room, fire, sprite, setRows, dispose } = buildRoom()
    node.add(room)
    yield* Effect.addFinalizer(() => Effect.sync(dispose))
    let shown = -1
    return ({ elapsed }) => {
      const rows = args().rows
      if (rows !== shown) {
        shown = rows
        setRows(rows)
      }
      const pulse = Math.sin(elapsed * 3.8) + 0.5 * Math.sin(elapsed * 6.3 + 1)
      sprite.scale.set(0.83 - pulse * 0.016, 0.99 + pulse * 0.033, 1)
      fire.intensity = 23 + pulse * 0.65
    }
  })
)

export function roomView<M>(h: Pick<Three.H<M>, "group" | "mesh" | "circleGeometry" | "meshBasicMaterial">, rows: number, onFloorClick?: (hit: Three.PointerPayload) => M) {
  const room = h.group.key("igloo-room").onMount(Furnish({ rows }))
  if (!onFloorClick) return room
  return room.children(h.mesh.key("walkable-floor").set({ rotation: [-Math.PI / 2, 0, 0], position: [0, 0.002, 0] })
    .on("click", onFloorClick)
    .children(h.circleGeometry.args(FLOOR_RADIUS, 128), h.meshBasicMaterial.set({ colorWrite: false, depthWrite: false })))
}
