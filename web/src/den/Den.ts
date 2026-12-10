import { UiSchema } from "@effect/ui"
import * as FrameLoop from "@effect/ui-three/FrameLoop"
import * as Three from "@effect/ui-three/Three"
import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import { Effect, Schema } from "effect"
import type * as THREE from "three"

/** Minimal pet shape the scene needs. S2 owns this folder and grows it. */
export const DenPet = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  status: Schema.String,
  hue: Schema.Number
})
export type DenPet = typeof DenPet.Type

export const DenProps = Schema.Struct({ pets: Schema.Array(DenPet), selected: Schema.NullOr(Schema.String) })

export const DenModel = Schema.Struct({ hovered: Schema.NullOr(Schema.String) })

export const DenMessage = UiSchema.TaggedEnum({
  ClickedPet: { id: Schema.String },
  EnteredPet: { id: Schema.String },
  LeftPet: { id: Schema.String }
})

export const DenEvents = UiSchema.TaggedEnum({ PickedPet: { id: Schema.String } })

/** Idle bob: blobs breathe. */
const Bob = FrameLoop.step("Bob", { args: { phase: Schema.Number, speed: Schema.Number } }, (node: THREE.Object3D, args) =>
  Effect.succeed((frame) => {
    const { phase, speed } = args()
    const t = frame.elapsed * speed + phase
    node.position.y = 0.5 + Math.abs(Math.sin(t)) * 0.15
    node.scale.set(1 + Math.sin(t * 2) * 0.04, 1 - Math.sin(t * 2) * 0.04, 1 + Math.sin(t * 2) * 0.04)
  }))

export const Den = Three.component({
  name: "Den",
  props: DenProps,
  model: DenModel,
  message: DenMessage,
  events: DenEvents
}).make({
  init: () => ({ hovered: null }),
  update: {
    ClickedPet: ($, { id }) => $.model.hovered === id || true ? $.emit(DenEvents.PickedPet({ id })) : $.model,
    EnteredPet: ($, { id }) => $.evolve({ hovered: id }),
    LeftPet: ($, { id }) => ($.model.hovered === id ? $.evolve({ hovered: null }) : $.model)
  },
  view: (h, model) => {
    const pets = h.props.pets
    return h.group(
      h.ambientLight.set({ intensity: 0.7 }),
      h.directionalLight.set({ position: [4, 8, 5], intensity: 1.4 }),
      // ice floor
      h.mesh.set({ rotation: [-Math.PI / 2, 0, 0] }).children(
        h.circleGeometry.args(6, 8),
        h.meshStandardMaterial.set({ color: "#dff3ff", flatShading: true })
      ),
      ...pets.map((pet, i) => {
        const angle = (i / Math.max(pets.length, 1)) * Math.PI * 2
        const r = pets.length > 1 ? 2.4 : 0
        const lit = model.hovered === pet.id || h.props.selected === pet.id
        return h.mesh
          .key(pet.id)
          .set({ name: `pet-${pet.id}`, position: [Math.cos(angle) * r, 0.5, Math.sin(angle) * r] })
          .on("click", DenMessage.ClickedPet({ id: pet.id }))
          .on("pointerenter", DenMessage.EnteredPet({ id: pet.id }))
          .on("pointerleave", DenMessage.LeftPet({ id: pet.id }))
          .onMount(Bob({ phase: i * 1.3, speed: pet.status === "working" ? 6 : pet.status === "asleep" ? 0.6 : 2 }))
          .children(
            h.icosahedronGeometry.args(0.55, 1),
            h.meshStandardMaterial.set({
              color: `hsl(${pet.hue}, 70%, ${lit ? 72 : 60}%)`,
              flatShading: true
            })
          )
      })
    )
  }
})

export const DenCanvas = ThreeCanvas.make("DenCanvas", Den)
