import { UiSchema } from "@effect/ui"
import { Schema } from "effect"

export const Status = Schema.Literals(["asleep", "idle", "working", "blocked"])
export const Appearance = Schema.Struct({
  hue: Schema.optional(Schema.Number),
  hat: Schema.optional(Schema.Literals(["none", "beanie", "tophat", "crown", "headphones"])),
  eyes: Schema.optional(Schema.Literals(["round", "sleepy", "star"])),
  accessory: Schema.optional(Schema.Literals(["none", "scarf", "bowtie"]))
})

export const DenPet = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  status: Status,
  activity: Schema.NullOr(Schema.String),
  appearance: Appearance,
  unread: Schema.Number,
  visitor: Schema.optional(Schema.Struct({ fromIgloo: Schema.String, taskTitle: Schema.String }))
})
export type DenPet = typeof DenPet.Type

export const DenMemory = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  warmth: Schema.Number,
  scope: Schema.String
})
export type DenMemory = typeof DenMemory.Type

export const DenBubble = Schema.Struct({
  id: Schema.String,
  agentId: Schema.String,
  text: Schema.String,
  kind: Schema.String
})
export type DenBubble = typeof DenBubble.Type

export const DenHandoff = Schema.Struct({
  id: Schema.String,
  from: Schema.String,
  to: Schema.String,
  title: Schema.String
})
export type DenHandoff = typeof DenHandoff.Type

export const DenHuman = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  hue: Schema.Number,
  /** Latest TARGET position on the floor. */
  x: Schema.Number,
  z: Schema.Number,
  isMe: Schema.Boolean,
  guest: Schema.Boolean
})
export type DenHuman = typeof DenHuman.Type

export const DenProps = Schema.Struct({
  pets: Schema.Array(DenPet),
  memories: Schema.Array(DenMemory),
  bubbles: Schema.Array(DenBubble),
  handoffs: Schema.Array(DenHandoff),
  humans: Schema.optional(Schema.Array(DenHuman)),
  selected: Schema.NullOr(Schema.String)
})
export type DenProps = typeof DenProps.Type

export const DenModel = Schema.Struct({ hovered: Schema.NullOr(Schema.String) })

export const DenMessage = UiSchema.TaggedEnum({
  ClickedPet: { id: Schema.String },
  EnteredPet: { id: Schema.String },
  LeftPet: { id: Schema.String },
  ClickedMemory: { id: Schema.String },
  ClickedFloor: { x: Schema.Number, z: Schema.Number },
  ClickedDoor: {},
  EnteredDoor: {},
  LeftDoor: {}
})

export const DenEvents = UiSchema.TaggedEnum({
  PickedPet: { id: Schema.String },
  PickedMemory: { id: Schema.String },
  ClickedFloor: { x: Schema.Number, z: Schema.Number },
  ClickedDoor: {}
})
