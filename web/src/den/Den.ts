import * as Three from "@effect/ui-three/Three"
import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import * as THREE from "three"
import { DenEvents, DenMessage, DenModel, DenProps } from "./schema.ts"
import type { DenHuman, DenPet } from "./schema.ts"
import { DOOR, Flicker, Handoffs, HumanLife, IceBlocks, Orbit, PetLife } from "./steps.ts"
import { hash, shadowTexture } from "./sprites.ts"
import { PALETTE, snapHue } from "./palette.ts"

export * from "./schema.ts"

const SHELF_Y = 1.1
const SHELF_TOP = SHELF_Y + 0.09
const MAX_MEMORIES = 40

const petHue = (pet: DenPet) => snapHue(pet.appearance.hue, hash(pet.id))

// Visitors that left props keep rendering (leaving) so they can wave and walk out of the door.
const lastVisitors = new Map<string, DenPet>()
const ghosts = new Map<string, { pet: DenPet; since: number }>()

const lastHumans = new Map<string, DenHuman>()
const humanGhosts = new Map<string, { human: DenHuman; since: number }>()

export const Den = Three.component({
  name: "Den",
  props: DenProps,
  model: DenModel,
  message: DenMessage,
  events: DenEvents
}).make({
  init: () => ({ hovered: null }),
  update: {
    ClickedPet: ($, { id }) => $.emit(DenEvents.PickedPet({ id })),
    ClickedMemory: ($, { id }) => $.emit(DenEvents.PickedMemory({ id })),
    ClickedFloor: ($, { x, z }) => $.emit(DenEvents.ClickedFloor({ x, z })),
    EnteredPet: ($, { id }) => $.evolve({ hovered: id }),
    LeftPet: ($, { id }) => ($.model.hovered === id ? $.evolve({ hovered: null }) : $.model)
  },
  view: (h, model) => {
    const { pets, memories, bubbles, handoffs, selected } = h.props
    const present = new Set(pets.map((p) => p.id))
    const nowMs = Date.now()
    for (const [id, p] of lastVisitors) if (!present.has(id) && !ghosts.has(id)) ghosts.set(id, { pet: p, since: nowMs })
    lastVisitors.clear()
    for (const p of pets) if (p.visitor) lastVisitors.set(p.id, p)
    for (const [id, g] of ghosts) if (present.has(id) || nowMs - g.since > 12000) ghosts.delete(id)
    const humans = h.props.humans ?? []
    const hPresent = new Set(humans.map((p) => p.id))
    for (const [id, p] of lastHumans) if (!hPresent.has(id) && !humanGhosts.has(id)) humanGhosts.set(id, { human: p, since: nowMs })
    lastHumans.clear()
    for (const p of humans) lastHumans.set(p.id, p)
    for (const [id, g] of humanGhosts) if (hPresent.has(id) || nowMs - g.since > 5000) humanGhosts.delete(id)
    const ghostHumans = [...humanGhosts.values()].map((g) => g.human)
    const ghostPets = [...ghosts.values()].map((g) => g.pet)
    const flat = (color: string, extra: Record<string, unknown> = {}) =>
      h.meshStandardMaterial.set({ color, flatShading: true, roughness: 0.95, ...extra })

    // ---------- pet parts
    const eyes = (pet: DenPet) => {
      const kind = pet.status === "asleep" ? "sleepy" : (pet.appearance.eyes ?? "round")
      return [-1, 1].map((s) => {
        const pos: [number, number, number] = [s * 0.18, 0.56, 0.45]
        if (kind === "sleepy") {
          return h.mesh.key(`eye${s}`).set({ position: pos, rotation: [0, 0, s * -0.15] }).children(
            h.boxGeometry.args(0.14, 0.028, 0.03),
            h.meshBasicMaterial.set({ color: "#1d2a3a" })
          )
        }
        if (kind === "star") {
          return h.mesh.key(`eye${s}`).set({ position: pos, scale: [1, 1, 0.5] }).children(
            h.octahedronGeometry.args(0.1),
            h.meshStandardMaterial.set({ color: "#ffd23f", emissive: "#ffb300", emissiveIntensity: 0.8, flatShading: true })
          )
        }
        return h.group.key(`eye${s}`).set({ position: pos }).children(
          h.mesh.children(h.sphereGeometry.args(0.075, 8, 6), h.meshBasicMaterial.set({ color: "#1d2a3a" })),
          h.mesh.set({ position: [0.025, 0.03, 0.06] }).children(
            h.sphereGeometry.args(0.025, 6, 4),
            h.meshBasicMaterial.set({ color: "#ffffff" })
          )
        )
      })
    }

    const hat = (pet: DenPet) => {
      const kind = pet.appearance.hat ?? "none"
      const top = 0.98
      switch (kind) {
        case "beanie": {
          const c = `hsl(${snapHue(petHue(pet) + 150, 0)}, 55%, 58%)`
          return h.group.key("hat").set({ position: [0, top - 0.06, 0] }).children(
            h.mesh.children(h.sphereGeometry.args(0.36, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), flat(c, { side: THREE.DoubleSide })),
            h.mesh.set({ position: [0, 0.01, 0] }).children(h.cylinderGeometry.args(0.37, 0.37, 0.07, 8), flat("#fff4e0")),
            h.mesh.set({ position: [0, 0.38, 0] }).children(h.icosahedronGeometry.args(0.09, 0), flat("#fff4e0"))
          )
        }
        case "tophat":
          return h.group.key("hat").set({ position: [0, top - 0.02, 0] }).children(
            h.mesh.set({ position: [0, 0.01, 0] }).children(h.cylinderGeometry.args(0.4, 0.4, 0.04, 10), flat("#22262e")),
            h.mesh.set({ position: [0, 0.2, 0] }).children(h.cylinderGeometry.args(0.24, 0.24, 0.38, 10), flat("#22262e")),
            h.mesh.set({ position: [0, 0.08, 0] }).children(h.cylinderGeometry.args(0.245, 0.245, 0.07, 10), flat(PALETTE.fireDeep))
          )
        case "crown": {
          const spikes = Array.from({ length: 5 }, (_, i) => {
            const a = (i / 5) * Math.PI * 2
            return h.mesh.key(`s${i}`).set({ position: [Math.cos(a) * 0.2, 0.2, Math.sin(a) * 0.2] }).children(
              h.coneGeometry.args(0.07, 0.16, 4),
              flat("#ffd23f")
            )
          })
          return h.group.key("hat").set({ position: [0, top - 0.02, 0] }).children(
            h.mesh.set({ position: [0, 0.07, 0] }).children(
              h.cylinderGeometry.args(0.22, 0.25, 0.14, 5),
              flat("#ffd23f")
            ),
            ...spikes
          )
        }
        case "headphones":
          return h.group.key("hat").set({ position: [0, 0.62, 0] }).children(
            h.mesh.set({ rotation: [0, 0, 0] }).children(h.torusGeometry.args(0.46, 0.04, 5, 12, Math.PI), flat("#30343f")),
            h.mesh.set({ position: [-0.46, 0, 0], rotation: [0, 0, Math.PI / 2] }).children(h.cylinderGeometry.args(0.12, 0.12, 0.1, 8), flat(PALETTE.fire)),
            h.mesh.set({ position: [0.46, 0, 0], rotation: [0, 0, Math.PI / 2] }).children(h.cylinderGeometry.args(0.12, 0.12, 0.1, 8), flat(PALETTE.fire))
          )
        default:
          return h.group.key("hat")
      }
    }

    const accessory = (pet: DenPet) => {
      const kind = pet.appearance.accessory ?? "none"
      if (pet.visitor) {
        const c = `hsl(${snapHue(petHue(pet) + 180, 0)}, 55%, 55%)`
        return h.group.key("acc").children(
          h.mesh.set({ position: [0, 0.48, -0.5] }).children(h.boxGeometry.args(0.36, 0.42, 0.2), flat(c)),
          h.mesh.set({ position: [0, 0.66, -0.5] }).children(h.boxGeometry.args(0.38, 0.1, 0.22), flat("#6b4a2b")),
          h.mesh.set({ position: [-0.16, 0.5, 0.02], rotation: [0, 0, 0.1] }).children(h.boxGeometry.args(0.05, 0.5, 0.9), flat("#6b4a2b")),
          h.mesh.set({ position: [0.16, 0.5, 0.02], rotation: [0, 0, -0.1] }).children(h.boxGeometry.args(0.05, 0.5, 0.9), flat("#6b4a2b")),
          h.mesh.set({ position: [0, 0.74, 0], rotation: [Math.PI / 2, 0, 0] }).children(h.torusGeometry.args(0.38, 0.08, 5, 10), flat(c))
        )
      }
      if (kind === "scarf") {
        return h.group.key("acc").children(
          h.mesh.set({ position: [0, 0.74, 0], rotation: [Math.PI / 2, 0, 0] }).children(h.torusGeometry.args(0.38, 0.085, 5, 10), flat(PALETTE.fire)),
          h.mesh.set({ position: [0.24, 0.55, 0.3], rotation: [0.2, 0, 0.2] }).children(h.boxGeometry.args(0.13, 0.34, 0.06), flat(PALETTE.fire))
        )
      }
      if (kind === "bowtie") {
        return h.group.key("acc").set({ position: [0, 0.68, 0.43] }).children(
          h.mesh.set({ position: [-0.1, 0, 0], rotation: [0, 0, Math.PI / 2] }).children(h.coneGeometry.args(0.09, 0.14, 4), flat("#2c4a7a")),
          h.mesh.set({ position: [0.1, 0, 0], rotation: [0, 0, -Math.PI / 2] }).children(h.coneGeometry.args(0.09, 0.14, 4), flat("#2c4a7a")),
          h.mesh.children(h.sphereGeometry.args(0.04, 6, 4), flat("#2c4a7a"))
        )
      }
      return h.group.key("acc")
    }

    const petView = (pet: DenPet, leaving = false) => {
      const lit = model.hovered === pet.id || selected === pet.id
      const hue = petHue(pet)
      return h.group
        .key(pet.id)
        .set({ name: `pet-${pet.id}` })
        .on("click", DenMessage.ClickedPet({ id: pet.id }))
        .on("pointerenter", DenMessage.EnteredPet({ id: pet.id }))
        .on("pointerleave", DenMessage.LeftPet({ id: pet.id }))
        .onMount(PetLife({ pet, bubbles: bubbles.filter((b) => b.agentId === pet.id), leaving, showName: lit }))
        .children(
          // soft contact shadow
          h.mesh.set({ position: [0, 0.012, 0], rotation: [-Math.PI / 2, 0, 0] }).children(
            h.planeGeometry.args(1.5, 1.5),
            h.meshBasicMaterial.set({ map: shadowTexture(), transparent: true, depthWrite: false })
          ),
          // selection ring
          h.mesh.set({ position: [0, 0.02, 0], rotation: [-Math.PI / 2, 0, 0], visible: selected === pet.id }).children(
            h.ringGeometry.args(0.62, 0.72, 24),
            h.meshBasicMaterial.set({ color: PALETTE.paper, transparent: true, opacity: 0.9 })
          ),
          h.group.set({ name: "body" }).children(
            h.mesh.set({ position: [0, 0.44, 0], scale: [1.08, 0.88, 1] }).children(
              h.icosahedronGeometry.args(0.5, 1),
              flat(`hsl(${hue}, 62%, ${lit ? 70 : 64}%)`, {
                emissive: "#ffffff",
                emissiveIntensity: lit ? 0.18 : 0
              })
            ),
            ...eyes(pet),
            h.group.key("worn").set({ position: [0, 0.03, 0], scale: [0.85, 0.85, 0.85] }).children(hat(pet), accessory(pet))
          )
        )
    }

    const humanView = (hu: DenHuman, leaving = false) => {
      const col = `hsl(${snapHue(hu.hue, hash(hu.id))}, 60%, 55%)`
      const dark = "#1b2d52"
      const side = (s: number, name: string) =>
        h.group.set({ name, position: [s * 0.4, 0.95, 0], rotation: [0, 0, s * 0.35] }).children(
          h.mesh.set({ position: [s * 0.05, -0.2, 0], scale: [0.4, 1.5, 0.8] }).children(h.icosahedronGeometry.args(0.17, 0), flat(dark))
        )
      return h.group
        .key(hu.id)
        .set({ name: `human-${hu.id}` })
        .onMount(HumanLife({ human: hu, leaving }))
        .children(
          h.mesh.set({ position: [0, 0.012, 0], rotation: [-Math.PI / 2, 0, 0] }).children(
            h.planeGeometry.args(1.5, 1.5),
            h.meshBasicMaterial.set({ map: shadowTexture(), transparent: true, depthWrite: false })
          ),
          h.mesh.set({ position: [0, 0.02, 0], rotation: [-Math.PI / 2, 0, 0], visible: hu.isMe }).children(
            h.ringGeometry.args(0.6, 0.7, 24),
            h.meshBasicMaterial.set({ color: PALETTE.fire, transparent: true, opacity: 0.9, depthWrite: false })
          ),
          h.group.set({ name: "body" }).children(
            h.mesh.set({ position: [0, 0.75, 0], scale: [0.78, 1.5, 0.78] }).children(h.icosahedronGeometry.args(0.5, 1), flat(dark)),
            h.mesh.set({ position: [0, 0.68, 0.2], scale: [0.7, 1.35, 0.5] }).children(h.icosahedronGeometry.args(0.34, 1), flat(PALETTE.ice)),
            h.mesh.set({ position: [0, 1.0, 0.36], rotation: [Math.PI / 2, 0, 0] }).children(h.coneGeometry.args(0.07, 0.2, 4), flat(PALETTE.fire)),
            ...[-1, 1].map((e) =>
              h.group.key(`e${e}`).set({ position: [e * 0.13, 1.1, 0.3] }).children(
                h.mesh.children(h.sphereGeometry.args(0.065, 8, 6), h.meshBasicMaterial.set({ color: "#ffffff" })),
                h.mesh.set({ position: [0, 0, 0.04] }).children(h.sphereGeometry.args(0.032, 6, 4), h.meshBasicMaterial.set({ color: "#1d2a3a" }))
              )
            ),
            side(-1, "flipL"),
            side(1, "flipR"),
            h.mesh.set({ position: [-0.15, 0.05, 0.12], scale: [1, 0.5, 1.5] }).children(h.icosahedronGeometry.args(0.11, 0), flat(PALETTE.fire)),
            h.mesh.set({ position: [0.15, 0.05, 0.12], scale: [1, 0.5, 1.5] }).children(h.icosahedronGeometry.args(0.11, 0), flat(PALETTE.fire)),
            // beanie
            h.group.set({ position: [0, 1.4, 0] }).children(
              h.mesh.children(h.sphereGeometry.args(0.31, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), flat(col, { side: THREE.DoubleSide })),
              h.mesh.set({ position: [0, 0.02, 0] }).children(h.cylinderGeometry.args(0.325, 0.325, 0.08, 8), flat(PALETTE.paper)),
              h.mesh.set({ position: [0, 0.33, 0] }).children(h.icosahedronGeometry.args(0.08, 0), flat(PALETTE.paper))
            )
          )
        )
    }

    // ---------- memory shelf
    const shown = memories.slice(0, MAX_MEMORIES)
    const snowballs = shown.map((m, i) => {
      const w = Math.max(0, Math.min(1, m.warmth))
      const r = 0.09 + 0.13 * Math.sqrt(w)
      const col = Math.floor(i / 2)
      const row = i % 2
      const x = -3.23 + col * 0.34 + row * 0.1
      const z = row === 0 ? -4.95 : -4.3
      const melting = w < 0.25
      return h.group.key(m.id).set({ name: `mem-${m.id}` }).children(
        melting
          ? h.mesh.set({ position: [x, SHELF_TOP + 0.006, z], rotation: [-Math.PI / 2, 0, 0] }).children(
            h.circleGeometry.args(0.1 + (0.25 - w) * 0.75, 10),
            h.meshBasicMaterial.set({ color: "#8fd0ff", transparent: true, opacity: 0.55, depthWrite: false })
          )
          : h.group,
        h.mesh
          .set({ position: [x, SHELF_TOP + r * 0.85, z], scale: [1, melting ? 0.7 : 1, 1] })
          .on("click", DenMessage.ClickedMemory({ id: m.id }))
          .children(
            h.icosahedronGeometry.args(r, 1),
            h.meshStandardMaterial.set({
              color: "#f6fbff",
              flatShading: true,
              roughness: 0.5,
              emissive: "#ffb347",
              emissiveIntensity: w * w * 1.1,
              transparent: true,
              opacity: 0.4 + 0.6 * Math.min(1, w * 3)
            })
          )
      )
    })

    return h.group
      .onMount(Handoffs({ handoffs }))
      .children(
        // ---- light: warm key from the fire (below), cool fill from the sky through the dome
        h.hemisphereLight.set({ color: "#d6e8ff", groundColor: "#b4cbe6", intensity: 1.35 }),
        h.directionalLight.set({ position: [-3, 9, 6], intensity: 0.5, color: "#dbe9ff" }),
        h.perspectiveCamera
          .set({ position: [0, 8.8, 11.4], rotation: [-0.62, 0, 0], fov: 40, near: 0.5, far: 80 })
          .onMount(Orbit({ dist: 11.4, height: 8.8, lookY: 0.3 }))
          .makeDefault(),

        // ---- dome (inside faces; the near wall is culled so we see in)
        h.mesh.onMount(IceBlocks({})).children(
          h.sphereGeometry.args(6.6, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2),
          h.meshStandardMaterial.set({ color: "#ffffff", flatShading: true, side: THREE.BackSide, roughness: 0.7, emissive: PALETTE.iceMid, emissiveIntensity: 0.4 })
        ),
        // ---- floor (click to walk)
        h.mesh
          .set({ rotation: [-Math.PI / 2, 0, 0] })
          .on("click", (p: Three.PointerPayload) => {
            let x = p.hit.point.x
            let z = Math.max(-3.4, p.hit.point.z)
            const r = Math.hypot(x, z)
            if (r > 4.9) {
              x *= 4.9 / r
              z *= 4.9 / r
            }
            return DenMessage.ClickedFloor({ x, z })
          })
          .children(h.circleGeometry.args(6.6, 28), flat("#ffffff", { roughness: 0.6, emissive: PALETTE.iceMid, emissiveIntensity: 0.5 })),

        // ---- the snow outside, with a few far-off igloos (neighbors)
        h.mesh.set({ position: [0, -0.03, 0], rotation: [-Math.PI / 2, 0, 0] }).children(
          h.circleGeometry.args(40, 24),
          flat(PALETTE.snow, { roughness: 0.9 })
        ),
        ...[[16, -9, 1.6], [-17, -12, 2.2], [13, -17, 1.3]].map(([x, z, r], i) =>
          h.mesh.key(`far${i}`).set({ position: [x!, 0, z!] }).children(
            h.sphereGeometry.args(r!, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
            flat(PALETTE.ice, { emissive: PALETTE.iceMid, emissiveIntensity: 0.3 })
          )
        ),

        // ---- door arch
        h.group
          .set({ position: [DOOR.x, 0, DOOR.z], rotation: [0, Math.atan2(-DOOR.x, -DOOR.z), 0] })
          .children(
            h.mesh.set({ position: [0, 1, 0] }).children(h.torusGeometry.args(1.0, 0.2, 5, 10, Math.PI), flat(PALETTE.ice)),
            h.mesh.set({ position: [-1.0, 0.5, 0] }).children(h.boxGeometry.args(0.4, 1.0, 0.45), flat(PALETTE.ice)),
            h.mesh.set({ position: [1.0, 0.5, 0] }).children(h.boxGeometry.args(0.4, 1.0, 0.45), flat(PALETTE.ice)),
            h.mesh.set({ position: [0, 0.5, -0.25] }).children(
              h.planeGeometry.args(2.0, 1.0),
              h.meshBasicMaterial.set({ color: PALETTE.night, side: THREE.DoubleSide })
            ),
            h.mesh.set({ position: [0, 1.0, -0.25] }).children(
              h.circleGeometry.args(1.0, 10, 0, Math.PI),
              h.meshBasicMaterial.set({ color: PALETTE.night, side: THREE.DoubleSide })
            )
          ),

        // ---- campfire: the warm key light
        h.group.set({ position: [3.7, 0, 2.4] }).onMount(Flicker({ base: 30 })).children(
          ...Array.from({ length: 7 }, (_, i) => {
            const a = (i / 7) * Math.PI * 2
            return h.mesh.key(`st${i}`).set({ position: [Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55] }).children(
              h.icosahedronGeometry.args(0.17, 0), flat(PALETTE.iceShadow)
            )
          }),
          h.group.set({ name: "flames", position: [0, 0.05, 0] }).children(
            h.mesh.set({ position: [0, 0.3, 0] }).children(
              h.coneGeometry.args(0.3, 0.7, 5),
              h.meshStandardMaterial.set({ color: PALETTE.fire, emissive: PALETTE.fireDeep, emissiveIntensity: 1.2, flatShading: true })
            ),
            h.mesh.set({ position: [0.05, 0.22, 0.05] }).children(
              h.coneGeometry.args(0.17, 0.45, 5),
              h.meshStandardMaterial.set({ color: "#ffd9a0", emissive: PALETTE.fire, emissiveIntensity: 1.4, flatShading: true })
            )
          ),
          h.pointLight.set({ name: "glow", position: [0, 1.0, 0], color: PALETTE.fire, intensity: 30, distance: 14, decay: 1.7 })
        ),

        // ---- memory shelf
        h.group.children(
          h.mesh.set({ position: [0, SHELF_Y, -4.6] }).children(h.boxGeometry.args(7.4, 0.18, 1.15), flat(PALETTE.ice)),
          h.mesh.set({ position: [-3.3, SHELF_Y / 2, -4.6] }).children(h.boxGeometry.args(0.4, SHELF_Y, 0.9), flat(PALETTE.iceMid)),
          h.mesh.set({ position: [3.3, SHELF_Y / 2, -4.6] }).children(h.boxGeometry.args(0.4, SHELF_Y, 0.9), flat(PALETTE.iceMid)),
          ...snowballs
        ),

        // ---- pets
        ...pets.map((p) => petView(p)),
        ...ghostPets.map((p) => petView(p, true)),
        ...humans.map((p) => humanView(p)),
        ...ghostHumans.map((p) => humanView(p, true))
      )
  }
})

export const DenCanvas = ThreeCanvas.make("DenCanvas", Den)
