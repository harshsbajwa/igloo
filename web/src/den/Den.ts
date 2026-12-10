import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import * as Three from "@effect/ui-three/Three"
import { DenEvents, DenMessage, DenModel, DenProps } from "./schema.ts"

export * from "./schema.ts"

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
    EnteredPet: ($, { id }) => $.evolve({ hovered: id }),
    LeftPet: ($, { id }) => ($.model.hovered === id ? $.evolve({ hovered: null }) : $.model)
  },
  view: (h) =>
    h.group(
      h.ambientLight.set({ intensity: 0.7 }),
      h.directionalLight.set({ position: [4, 8, 5], intensity: 1.4 })
    )
})

export const DenCanvas = ThreeCanvas.make("DenCanvas", Den)
