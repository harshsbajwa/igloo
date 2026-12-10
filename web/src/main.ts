import { BrowserHost } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import { App } from "./app/App.ts"

Layer.launch(BrowserHost.mount(App, {}, document.getElementById("root")!)).pipe(Effect.runFork)
