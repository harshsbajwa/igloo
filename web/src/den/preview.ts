import { BrowserHost, Html } from "@effect/ui/html"
import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import { Effect, Layer, Schema } from "effect"
import { DenCanvas } from "./Den.ts"
import { demoDen } from "./demo.ts"

/** Standalone den for development: open /src/den/preview.html in `vite dev`. */
const Msg = Schema.Struct({ _tag: Schema.Literal("Noop") })
const Preview = Html.component({ name: "DenPreview", model: Schema.Struct({}), message: Msg }).make({
  init: () => ({}),
  update: { Noop: ($) => $.model },
  view: (h) =>
    h.div(
      ThreeCanvas.view(h, DenCanvas, {
        props: demoDen,
        renderer: "webgl",
        settings: { toneMapping: "aces" },
        onEmit: () => ({ _tag: "Noop" as const }),
        onReady: () => ({ _tag: "Noop" as const }),
        onUnavailable: () => ({ _tag: "Noop" as const })
      })
    )
})

Layer.launch(BrowserHost.mount(Preview, {}, document.getElementById("root")!) as Layer.Layer<never, never, never>).pipe(Effect.runFork)
