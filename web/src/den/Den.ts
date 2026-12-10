import * as Three from "@effect/ui-three/Three"
import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import * as THREE from "three"
import { DenEvents, DenMessage, DenModel, DenProps } from "./schema.ts"
import type { DenHuman, DenPet } from "./schema.ts"
import { DOOR, Flicker, Handoffs, HumanLife, IceBlocks, PetLife } from "./steps.ts"
import { hash } from "./sprites.ts"

export * from "./schema.ts"

const SHELF_Y = 1.1
const SHELF_TOP = SHELF_Y + 0.09
const MAX_MEMORIES = 40
const ICE = "#dff1ff"

const petHue = (pet: DenPet) => pet.appearance.hue ?? hash(pet.id) % 360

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
      h.meshStandardMaterial.set({ color, flatShading: true, roughness: 0.8, ...extra })

    // ---------- pet parts
    const eyes = (pet: DenPet) => {
      const kind = pet.status === "asleep" ? "sleepy" : (pet.appearance.eyes ?? "round")
      return [-1, 1].map((s) => {
        const pos: [number, number, number] = [s * 0.17, 0.62, 0.43]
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
          const c = `hsl(${(petHue(pet) + 150) % 360}, 70%, 55%)`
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
            h.mesh.set({ position: [0, 0.08, 0] }).children(h.cylinderGeometry.args(0.245, 0.245, 0.07, 10), flat("#c0392b"))
          )
        case "crown": {
          const spikes = Array.from({ length: 5 }, (_, i) => {
            const a = (i / 5) * Math.PI * 2
            return h.mesh.key(`s${i}`).set({ position: [Math.cos(a) * 0.2, 0.2, Math.sin(a) * 0.2] }).children(
              h.coneGeometry.args(0.07, 0.16, 4),
              flat("#ffd23f", { metalness: 0.4, roughness: 0.4 })
            )
          })
          return h.group.key("hat").set({ position: [0, top - 0.02, 0] }).children(
            h.mesh.set({ position: [0, 0.07, 0] }).children(
              h.cylinderGeometry.args(0.22, 0.25, 0.14, 5),
              flat("#ffd23f", { metalness: 0.4, roughness: 0.4 })
            ),
            ...spikes
          )
        }
        case "headphones":
          return h.group.key("hat").set({ position: [0, 0.62, 0] }).children(
            h.mesh.set({ rotation: [0, 0, 0] }).children(h.torusGeometry.args(0.46, 0.04, 5, 12, Math.PI), flat("#30343f")),
            h.mesh.set({ position: [-0.46, 0, 0], rotation: [0, 0, Math.PI / 2] }).children(h.cylinderGeometry.args(0.12, 0.12, 0.1, 8), flat("#e8504a")),
            h.mesh.set({ position: [0.46, 0, 0], rotation: [0, 0, Math.PI / 2] }).children(h.cylinderGeometry.args(0.12, 0.12, 0.1, 8), flat("#e8504a"))
          )
        default:
          return h.group.key("hat")
      }
    }

    const accessory = (pet: DenPet) => {
      const kind = pet.appearance.accessory ?? "none"
      if (pet.visitor) {
        const c = `hsl(${(petHue(pet) + 180) % 360}, 70%, 52%)`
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
          h.mesh.set({ position: [0, 0.74, 0], rotation: [Math.PI / 2, 0, 0] }).children(h.torusGeometry.args(0.38, 0.085, 5, 10), flat("#e8504a")),
          h.mesh.set({ position: [0.24, 0.55, 0.3], rotation: [0.2, 0, 0.2] }).children(h.boxGeometry.args(0.13, 0.34, 0.06), flat("#e8504a"))
        )
      }
      if (kind === "bowtie") {
        return h.group.key("acc").set({ position: [0, 0.68, 0.43] }).children(
          h.mesh.set({ position: [-0.1, 0, 0], rotation: [0, 0, Math.PI / 2] }).children(h.coneGeometry.args(0.09, 0.14, 4), flat("#8e44ad")),
          h.mesh.set({ position: [0.1, 0, 0], rotation: [0, 0, -Math.PI / 2] }).children(h.coneGeometry.args(0.09, 0.14, 4), flat("#8e44ad")),
          h.mesh.children(h.sphereGeometry.args(0.04, 6, 4), flat("#8e44ad"))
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
        .onMount(PetLife({ pet, bubbles: bubbles.filter((b) => b.agentId === pet.id), leaving }))
        .children(
          // contact shadow
          h.mesh.set({ position: [0, 0.012, 0], rotation: [-Math.PI / 2, 0, 0] }).children(
            h.circleGeometry.args(0.55, 12),
            h.meshBasicMaterial.set({ color: "#10304a", transparent: true, opacity: 0.2, depthWrite: false })
          ),
          // selection ring
          h.mesh.set({ position: [0, 0.02, 0], rotation: [-Math.PI / 2, 0, 0], visible: selected === pet.id }).children(
            h.ringGeometry.args(0.66, 0.78, 20),
            h.meshBasicMaterial.set({ color: "#ffe08a", transparent: true, opacity: 0.9 })
          ),
          h.group.set({ name: "body" }).children(
            h.mesh.set({ position: [0, 0.5, 0], scale: [1, 0.96, 1] }).children(
              h.icosahedronGeometry.args(0.5, 1),
              flat(`hsl(${hue}, 65%, ${lit ? 72 : 62}%)`, {
                emissive: lit ? "#ffffff" : "#000000",
                emissiveIntensity: lit ? 0.22 : 0
              })
            ),
            // belly
            h.mesh.set({ position: [0, 0.4, 0.24], scale: [1, 1.1, 0.7] }).children(
              h.icosahedronGeometry.args(0.34, 1),
              flat(`hsl(${hue}, 55%, 88%)`)
            ),
            // nose
            h.mesh.set({ position: [0, 0.52, 0.5], rotation: [Math.PI / 2, 0, 0] }).children(
              h.coneGeometry.args(0.06, 0.14, 5),
              flat("#ff9f43")
            ),
            // feet
            h.mesh.set({ position: [-0.2, 0.05, 0.2], scale: [1, 0.5, 1.4] }).children(h.icosahedronGeometry.args(0.12, 0), flat("#ff9f43")),
            h.mesh.set({ position: [0.2, 0.05, 0.2], scale: [1, 0.5, 1.4] }).children(h.icosahedronGeometry.args(0.12, 0), flat("#ff9f43")),
            ...eyes(pet),
            hat(pet),
            accessory(pet)
          )
        )
    }

    const humanView = (hu: DenHuman, leaving = false) => {
      const col = `hsl(${hu.hue}, 75%, 55%)`
      const dark = "#2f3b57"
      const side = (s: number, name: string) =>
        h.group.set({ name, position: [s * 0.46, 0.62, 0], rotation: [0, 0, s * 0.35] }).children(
          h.mesh.set({ position: [s * 0.06, -0.16, 0], scale: [0.45, 1.3, 0.8] }).children(h.icosahedronGeometry.args(0.17, 0), flat(dark))
        )
      return h.group
        .key(hu.id)
        .set({ name: `human-${hu.id}` })
        .onMount(HumanLife({ human: hu, leaving }))
        .children(
          h.mesh.set({ position: [0, 0.012, 0], rotation: [-Math.PI / 2, 0, 0] }).children(
            h.circleGeometry.args(0.55, 12),
            h.meshBasicMaterial.set({ color: "#10304a", transparent: true, opacity: 0.2, depthWrite: false })
          ),
          h.mesh.set({ position: [0, 0.02, 0], rotation: [-Math.PI / 2, 0, 0], visible: hu.isMe }).children(
            h.ringGeometry.args(0.6, 0.8, 20),
            h.meshBasicMaterial.set({ color: "#fff2a8", transparent: true, opacity: 0.55, depthWrite: false })
          ),
          h.group.set({ name: "body" }).children(
            h.mesh.set({ position: [0, 0.56, 0], scale: [1, 1.12, 0.95] }).children(h.icosahedronGeometry.args(0.5, 1), flat(dark)),
            h.mesh.set({ position: [0, 0.5, 0.26], scale: [0.9, 1.15, 0.6] }).children(h.icosahedronGeometry.args(0.34, 1), flat("#f4f8ff")),
            h.mesh.set({ position: [0, 0.68, 0.5], rotation: [Math.PI / 2, 0, 0] }).children(h.coneGeometry.args(0.075, 0.2, 4), flat("#ffa62b")),
            ...[-1, 1].map((e) =>
              h.group.key(`e${e}`).set({ position: [e * 0.15, 0.8, 0.4] }).children(
                h.mesh.children(h.sphereGeometry.args(0.07, 8, 6), h.meshBasicMaterial.set({ color: "#ffffff" })),
                h.mesh.set({ position: [0, 0, 0.045] }).children(h.sphereGeometry.args(0.035, 6, 4), h.meshBasicMaterial.set({ color: "#1d2a3a" }))
              )
            ),
            side(-1, "flipL"),
            side(1, "flipR"),
            h.mesh.set({ position: [-0.2, 0.05, 0.2], scale: [1, 0.5, 1.5] }).children(h.icosahedronGeometry.args(0.12, 0), flat("#ffa62b")),
            h.mesh.set({ position: [0.2, 0.05, 0.2], scale: [1, 0.5, 1.5] }).children(h.icosahedronGeometry.args(0.12, 0), flat("#ffa62b")),
            // beanie
            h.group.set({ position: [0, 1.06, 0] }).children(
              h.mesh.children(h.sphereGeometry.args(0.36, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), flat(col, { side: THREE.DoubleSide })),
              h.mesh.set({ position: [0, 0.02, 0] }).children(h.cylinderGeometry.args(0.375, 0.375, 0.08, 8), flat("#fff4e0")),
              h.mesh.set({ position: [0, 0.38, 0] }).children(h.icosahedronGeometry.args(0.09, 0), flat("#fff4e0"))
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
        // ---- lighting
        h.hemisphereLight.set({ color: "#cfe6ff", groundColor: "#e0a47c", intensity: 0.75 }),
        h.directionalLight.set({ position: [3, 9, 7], intensity: 0.8, color: "#fff4e6" }),
        h.perspectiveCamera.set({ position: [0, 10.2, 14.2], rotation: [-0.6, 0, 0], fov: 40, near: 0.5, far: 60 }).makeDefault(),

        // ---- dome (inside faces; the near wall is culled so we see in)
        h.mesh.onMount(IceBlocks({})).children(
          h.sphereGeometry.args(6.6, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2),
          h.meshStandardMaterial.set({ color: "#ffffff", flatShading: true, side: THREE.BackSide, roughness: 0.35, emissive: "#7db8f2", emissiveIntensity: 0.22 })
        ),
        // ---- floor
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
          .children(
          h.circleGeometry.args(6.6, 28),
          flat(ICE, { roughness: 0.3, metalness: 0.05 })
        ),
        h.mesh.set({ position: [0, 0.005, 0], rotation: [-Math.PI / 2, 0, 0] }).children(
          h.ringGeometry.args(5.4, 6.3, 28),
          h.meshBasicMaterial.set({ color: "#ffffff", transparent: true, opacity: 0.25, depthWrite: false })
        ),

        // ---- door arch + the snow outside, with a few far-off igloos
        h.mesh.set({ position: [0, -0.03, 0], rotation: [-Math.PI / 2, 0, 0] }).children(
          h.circleGeometry.args(40, 24),
          flat("#c9dff2", { roughness: 0.9 })
        ),
        ...[[16, -9, 1.6], [-17, -12, 2.2], [13, -17, 1.3]].map(([x, z, r], i) =>
          h.mesh.key(`far${i}`).set({ position: [x!, 0, z!] }).children(
            h.sphereGeometry.args(r!, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
            flat("#f4faff", { emissive: "#6fa0d0", emissiveIntensity: 0.15 })
          )
        ),
        h.group
          .set({ position: [DOOR.x, 0, DOOR.z], rotation: [0, Math.atan2(-DOOR.x, -DOOR.z), 0] })
          .children(
            h.mesh.set({ position: [0, 1, 0] }).children(h.torusGeometry.args(1.0, 0.2, 5, 10, Math.PI), flat("#e9f6ff")),
            h.mesh.set({ position: [-1.0, 0.5, 0] }).children(h.boxGeometry.args(0.4, 1.0, 0.45), flat("#e9f6ff")),
            h.mesh.set({ position: [1.0, 0.5, 0] }).children(h.boxGeometry.args(0.4, 1.0, 0.45), flat("#e9f6ff")),
            h.mesh.set({ position: [0, 0.5, -0.25] }).children(
              h.planeGeometry.args(2.0, 1.0),
              h.meshBasicMaterial.set({ color: "#46689b", side: THREE.DoubleSide })
            ),
            h.mesh.set({ position: [0, 1.0, -0.25] }).children(
              h.circleGeometry.args(1.0, 10, 0, Math.PI),
              h.meshBasicMaterial.set({ color: "#46689b", side: THREE.DoubleSide })
            )
          ),

        // ---- warm firelight spill
        h.mesh.set({ position: [3.3, 0.02, 2.0], rotation: [-Math.PI / 2, 0, 0] }).children(
          h.circleGeometry.args(2.7, 24),
          h.meshBasicMaterial.set({ color: "#ff9a4a", transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending })
        ),
        // ---- rug
        h.group.set({ position: [0, 0.015, 0.2], rotation: [-Math.PI / 2, 0, 0] }).children(
          h.mesh.children(h.circleGeometry.args(2.5, 22), flat("#c8584f")),
          h.mesh.set({ position: [0, 0, 0.004] }).children(h.circleGeometry.args(2.05, 22), flat("#f2d7a0")),
          h.mesh.set({ position: [0, 0, 0.008] }).children(h.circleGeometry.args(1.3, 22), flat("#c8584f")),
          h.mesh.set({ position: [0, 0, 0.012] }).children(h.circleGeometry.args(0.7, 22), flat("#f2d7a0"))
        ),

        // ---- fish bowl on a pedestal
        h.group.set({ position: [-4.0, 0, -1.3] }).children(
          h.mesh.set({ position: [0, 0.35, 0] }).children(h.cylinderGeometry.args(0.38, 0.5, 0.7, 7), flat("#cfe9f7")),
          h.mesh.set({ position: [0, 1.1, 0] }).children(
            h.icosahedronGeometry.args(0.52, 1),
            h.meshStandardMaterial.set({ color: "#cfefff", flatShading: true, transparent: true, opacity: 0.32, roughness: 0.1 })
          ),
          h.mesh.set({ position: [0, 1.02, 0] }).children(
            h.icosahedronGeometry.args(0.44, 1),
            h.meshStandardMaterial.set({ color: "#58b4ff", flatShading: true, transparent: true, opacity: 0.4 })
          ),
          h.mesh.set({ position: [0.05, 1.05, 0.05], scale: [1.4, 0.9, 0.8] }).children(h.icosahedronGeometry.args(0.1, 0), flat("#ff8a3d")),
          h.mesh.set({ position: [-0.12, 1.05, 0.05], rotation: [0, 0, Math.PI / 2] }).children(h.coneGeometry.args(0.07, 0.12, 4), flat("#ff8a3d"))
        ),

        // ---- campfire
        h.group.set({ position: [3.7, 0, 2.4] }).onMount(Flicker({ base: 26 })).children(
          ...Array.from({ length: 7 }, (_, i) => {
            const a = (i / 7) * Math.PI * 2
            return h.mesh.key(`st${i}`).set({ position: [Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55] }).children(
              h.icosahedronGeometry.args(0.17, 0), flat("#8fa0b0")
            )
          }),
          h.group.set({ name: "flames", position: [0, 0.05, 0] }).children(
            h.mesh.set({ position: [0, 0.3, 0] }).children(
              h.coneGeometry.args(0.3, 0.7, 5),
              h.meshStandardMaterial.set({ color: "#ff8a1f", emissive: "#ff6a00", emissiveIntensity: 1.4, flatShading: true })
            ),
            h.mesh.set({ position: [0.05, 0.22, 0.05] }).children(
              h.coneGeometry.args(0.17, 0.45, 5),
              h.meshStandardMaterial.set({ color: "#ffe066", emissive: "#ffd23f", emissiveIntensity: 1.6, flatShading: true })
            )
          ),
          h.pointLight.set({ name: "glow", position: [0, 1.0, 0], color: "#ff9a4a", intensity: 26, distance: 11, decay: 2 })
        ),

        // ---- lantern on an ice pillar
        h.group.set({ position: [3.9, 0, -2.6] }).children(
          h.mesh.set({ position: [0, 0.6, 0] }).children(h.cylinderGeometry.args(0.28, 0.34, 1.2, 6), flat("#cfe9f7")),
          h.mesh.set({ position: [0, 1.4, 0] }).children(
            h.boxGeometry.args(0.34, 0.4, 0.34),
            h.meshStandardMaterial.set({ color: "#ffd9a0", emissive: "#ffb347", emissiveIntensity: 1.5, flatShading: true })
          ),
          h.pointLight.set({ position: [0, 1.5, 0.2], color: "#ffb766", intensity: 16, distance: 10, decay: 2 })
        ),

        // ---- memory shelf
        h.group.children(
          h.mesh.set({ position: [0, SHELF_Y, -4.6] }).children(h.boxGeometry.args(7.4, 0.18, 1.15), flat("#e6f6ff", { roughness: 0.3 })),
          h.mesh.set({ position: [-3.3, SHELF_Y / 2, -4.6] }).children(h.boxGeometry.args(0.4, SHELF_Y, 0.9), flat("#cfe9f7")),
          h.mesh.set({ position: [3.3, SHELF_Y / 2, -4.6] }).children(h.boxGeometry.args(0.4, SHELF_Y, 0.9), flat("#cfe9f7")),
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
