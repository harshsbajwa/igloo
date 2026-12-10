import { Command } from "@effect/ui"
import { Effect, Schema } from "effect"
import { callOp } from "../data/api.ts"
import { moveTo } from "../data/presence.ts"
import { AppMessage } from "./model.ts"

/** One generic Command over the data layer: every op reports back as `Returned`. */
export const Call = Command.make(
  "Call",
  { args: { op: Schema.String, args: Schema.Unknown } },
  ({ op, args }) =>
    Effect.promise(() => callOp(op, args)).pipe(
      Effect.map((r) => AppMessage.Returned({ op, ok: r.ok, data: r.data, error: r.error, args }))
    )
)

export const CopyText = Command.make("CopyText", { args: { text: Schema.String } }, ({ text }) =>
  Effect.promise(() => navigator.clipboard.writeText(text).then(() => true, () => false)).pipe(
    Effect.map((ok) => AppMessage.Returned({ op: "copy", ok, data: null, error: ok ? null : "Could not copy", args: null }))
  ))

export const Move = Command.make("Move", { args: { x: Schema.Number, z: Schema.Number } }, ({ x, z }) =>
  Effect.sync(() => AppMessage.HumansChanged({ humans: moveTo(x, z) })))
