import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import { Schema } from "effect"
import { DenCanvas, DenPet } from "../den/Den.ts"
import { demoDen } from "../den/demo.ts"

/** App shell. S1 owns app/**: routes (auth, consent/hatch, settings), side panel, data wiring. */
export const AppModel = Schema.Struct({
  pets: Schema.Array(DenPet),
  selected: Schema.NullOr(Schema.String)
})

export const AppMessage = UiSchema.TaggedEnum({
  PickedPet: { id: Schema.String },
  PickedMemory: { id: Schema.String },
  ReadyRenderer: { backend: Schema.String },
  FailedRenderer: { reason: Schema.String }
})


export const App = Html.component({ name: "App", model: AppModel, message: AppMessage }).make({
  init: () => ({ pets: demoDen.pets, selected: null }),
  update: {
    PickedPet: ($, { id }) => $.evolve({ selected: id }),
    PickedMemory: ($) => $.model,
    ReadyRenderer: ($) => $.model,
    FailedRenderer: ($) => $.model
  },
  view: (h, model) =>
    h.main.class("app").children(
      h.header.class("topbar").children(h.h1("igloo")),
      ThreeCanvas.view(h, DenCanvas, {
        props: { ...demoDen, pets: model.pets, selected: model.selected },
        renderer: "webgl",
        settings: { toneMapping: "aces" },
        onEmit: (event) =>
          event._tag === "PickedPet" ? AppMessage.PickedPet({ id: event.id }) : AppMessage.PickedMemory({ id: event.id }),
        onReady: ({ backend }) => AppMessage.ReadyRenderer({ backend }),
        onUnavailable: ({ reason }) => AppMessage.FailedRenderer({ reason })
      }).class("den").attr("aria-label", "The igloo"),
      h.aside.class("panel").children(
        model.selected === null
          ? h.p("Click a pet.")
          : h.p(`Selected ${model.pets.find((p) => p.id === model.selected)?.name ?? "?"}`)
      )
    )
})
