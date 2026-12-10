import * as Three from "@effect/ui-three/Three"
import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import * as THREE from "three"
import { DenEvents, DenMessage, DenModel, DenProps } from "./schema.ts"
import type { DenHuman, DenPet } from "./schema.ts"
import { Handoffs, HumanLife, Orbit, PetLife, constrain } from "./steps.ts"
import { Layout } from "./layout.ts"
import { DOOR_ANGLE, DOOR_POSITION, ROOM_CAMERA, SHELF_SLOTS, roomView, shelfRows } from "./room.ts"
import { hash, shadowTexture } from "./sprites.ts"
import { PALETTE, snapHue } from "./palette.ts"

export * from "./schema.ts"

const MAX_MEMORIES = 40
/** Pull the room camera back so the whole floor fits beside the 380px panel. */
const ZOOM = 1.0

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
    ClickedDoor: ($) => $.emit(DenEvents.ClickedDoor()),
    EnteredDoor: ($) => {
      document.body.style.cursor = "pointer"
      return $.model
    },
    LeftDoor: ($) => {
      document.body.style.cursor = ""
      return $.model
    },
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
          h.mesh.set({ position: [0, 0.005, 0], rotation: [-Math.PI / 2, 0, 0], renderOrder: 1 }).children(
            h.planeGeometry.args(1.5, 1.5),
            h.meshBasicMaterial.set({ map: shadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, toneMapped: false })
          ),
          // selection ring
          h.mesh.set({ position: [0, 0.02, 0], rotation: [-Math.PI / 2, 0, 0], visible: selected === pet.id }).children(
            h.ringGeometry.args(0.64, 0.7, 48),
            h.meshBasicMaterial.set({ color: PALETTE.fire, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })
          ),
          // the sprite is added by PetLife
          h.group.set({ name: "body" })
        )
    }

    const humanView = (hu: DenHuman, leaving = false) =>
      h.group
        .key(hu.id)
        .set({ name: `human-${hu.id}` })
        .onMount(HumanLife({ human: hu, leaving }))
        .children(
          h.mesh.set({ position: [0, 0.005, 0], rotation: [-Math.PI / 2, 0, 0], renderOrder: 1 }).children(
            h.planeGeometry.args(1.5, 1.5),
            h.meshBasicMaterial.set({ map: shadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, toneMapped: false })
          ),
          h.mesh.set({ position: [0, 0.02, 0], rotation: [-Math.PI / 2, 0, 0], visible: hu.isMe }).children(
            h.ringGeometry.args(0.64, 0.7, 48),
            h.meshBasicMaterial.set({ color: PALETTE.fire, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })
          ),
          h.group.set({ name: "body" })
        )

    // ---------- memory shelf
    const shown = memories.slice(0, MAX_MEMORIES)
    const snowballs = shown.map((m, i) => {
      const w = Math.max(0, Math.min(1, m.warmth))
      const r = 0.1 + 0.125 * Math.sqrt(w)
      const slot = SHELF_SLOTS[i]!
      const melting = w < 0.25
      return h.group.key(m.id).set({ name: `mem-${m.id}` }).children(
        melting
          ? h.mesh.set({ position: [slot.x, slot.y + 0.006, slot.z], rotation: [-Math.PI / 2, 0, 0] }).children(
            h.circleGeometry.args(0.1 + (0.25 - w) * 0.6, 16),
            h.meshBasicMaterial.set({ color: "#8fd0ff", transparent: true, opacity: 0.55, depthWrite: false })
          )
          : h.group,
        h.mesh
          .set({ position: [slot.x, slot.y + r * (melting ? 0.7 : 1), slot.z], scale: [1, melting ? 0.7 : 1, 1] })
          .on("click", DenMessage.ClickedMemory({ id: m.id }))
          .children(
            h.sphereGeometry.args(r, 20, 14),
            h.meshStandardMaterial.set({
              color: "#f6fbff",
              roughness: 0.6,
              emissive: "#ffb347",
              emissiveIntensity: w * w * 0.9,
              transparent: true,
              opacity: 0.45 + 0.55 * Math.min(1, w * 3)
            })
          )
      )
    })

    const rows = shelfRows(shown.length)
    Layout.rows = rows
    return h.group
      .onMount(Handoffs({ handoffs }))
      .children(
        roomView(h, rows, (p: Three.PointerPayload) => {
          // walk targets are kept out of the fire, the door and the shelf area
          const t = new THREE.Vector3(p.hit.point.x, 0, p.hit.point.z)
          constrain(t)
          return DenMessage.ClickedFloor({ x: t.x, z: t.z })
        }),
        // the doorway: click to open the neighbors menu
        h.mesh
          .key("door-hit")
          .set({
            position: [DOOR_POSITION.x + Math.sin(DOOR_ANGLE) * 0.5, 1.1, DOOR_POSITION.z + Math.cos(DOOR_ANGLE) * 0.5],
            rotation: [0, DOOR_ANGLE, 0]
          })
          .on("click", DenMessage.ClickedDoor())
          .on("pointerenter", DenMessage.EnteredDoor())
          .on("pointerleave", DenMessage.LeftDoor())
          .children(h.boxGeometry.args(2.8, 2.2, 1.5), h.meshBasicMaterial.set({ colorWrite: false, depthWrite: false })),
        h.perspectiveCamera
          .set({ position: [0, ROOM_CAMERA.position[1] * ZOOM, ROOM_CAMERA.position[2] * ZOOM], rotation: [-0.4, 0, 0], fov: ROOM_CAMERA.fov, near: 0.5, far: 80 })
          .onMount(Orbit({ dist: ROOM_CAMERA.position[2] * ZOOM, height: ROOM_CAMERA.position[1] * ZOOM, lookY: 1.3 }))
          .makeDefault(),
        ...snowballs,

        // ---- pets
        ...pets.map((p) => petView(p)),
        ...ghostPets.map((p) => petView(p, true)),
        ...humans.map((p) => humanView(p)),
        ...ghostHumans.map((p) => humanView(p, true))
      )
  }
})

export const DenCanvas = ThreeCanvas.make("DenCanvas", Den)
