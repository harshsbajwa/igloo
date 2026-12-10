import { UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { AppRoute } from "./routes.ts"

const Rows = Schema.Array(Schema.Any)

export const Hatch = Schema.Struct({
  authId: Schema.NullOr(Schema.String), // the authorization the details were loaded for
  details: Schema.Any, // OAuthAuthorizationDetails | null
  status: Schema.Literals(["idle", "loading", "ready", "hatching", "redirecting", "error"]),
  error: Schema.NullOr(Schema.String)
})

export const AppModel = Schema.Struct({
  route: AppRoute,
  auth: Schema.Struct({ ready: Schema.Boolean, userId: Schema.NullOr(Schema.String), email: Schema.NullOr(Schema.String), name: Schema.NullOr(Schema.String) }),
  humans: Rows,
  orgs: Rows,
  orgsLoaded: Schema.Boolean,
  orgId: Schema.NullOr(Schema.String),
  agents: Rows,
  memories: Rows,
  messages: Rows,
  tasks: Rows,
  members: Rows,
  invites: Rows,
  neighbors: Rows,
  knownOrgs: Rows,
  visitors: Rows,
  visit: Schema.Struct({ orgId: Schema.NullOr(Schema.String), agents: Rows, visitors: Rows }),
  selected: Schema.NullOr(Schema.String),
  fields: Schema.Record(Schema.String, Schema.String),
  appearance: Schema.Struct({
    hue: Schema.Number, hat: Schema.String, eyes: Schema.String, accessory: Schema.String
  }),
  customizing: Schema.Boolean,
  confirmRemove: Schema.Boolean,
  menuOpen: Schema.Boolean,
  userMenuOpen: Schema.Boolean,
  addNeighborOpen: Schema.Boolean,
  wakeNote: Schema.NullOr(Schema.String),
  scopeFilter: Schema.String,
  hatch: Hatch,
  notice: Schema.NullOr(Schema.String),
  error: Schema.NullOr(Schema.String),
  magicSent: Schema.Boolean,
  inviteLink: Schema.NullOr(Schema.String),
  busy: Schema.Boolean,
  now: Schema.Number
})
export type AppModel = typeof AppModel.Type

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ChangedAuth: { userId: Schema.NullOr(Schema.String), email: Schema.NullOr(Schema.String), name: Schema.NullOr(Schema.String) },
  HumansChanged: { humans: Schema.Any },
  ClickedFloor: { x: Schema.Number, z: Schema.Number },
  Returned: { op: Schema.String, ok: Schema.Boolean, data: Schema.Any, error: Schema.NullOr(Schema.String), args: Schema.Any },
  Changed: { table: Schema.String, event: Schema.String, row: Schema.Any, old: Schema.Any },
  UpdatedField: { name: Schema.String, value: Schema.String },
  ClickedGithub: {},
  SubmittedEmail: {},
  ClickedSignOut: {},
  PickedPet: { id: Schema.String },
  PickedMemory: { id: Schema.String },
  ClickedClosePanel: {},
  ToggledMenu: {},
  ToggledUserMenu: {},
  ToggledAddNeighbor: {},
  ClickedDoor: {},
  SubmittedRename: {},
  ClickedSwitchOrg: { id: Schema.String },
  SubmittedNewIgloo: {},
  ClickedWake: {},
  SubmittedSend: {},
  ClickedCustomize: {},
  ClickedSaveCustomize: {},
  ClickedCancelCustomize: {},
  ClickedRemovePet: {},
  ClickedConfirmRemovePet: {},
  ClickedCancelRemovePet: {},
  ClickedDeleteMemory: { id: Schema.String },
  PickedMemoryScope: { id: Schema.String, scope: Schema.String },
  PickedAppearance: { key: Schema.String, value: Schema.String },
  ClickedShuffleLook: {},
  ClickedHatch: {},
  ClickedDeny: {},
  ClickedCreateInvite: {},
  SubmittedBefriend: {},
  ClickedAcceptNeighbor: { id: Schema.String },
  ClickedHelp: { taskId: Schema.String },
  ClickedSendHome: { taskId: Schema.String },
  ClickedCopy: { text: Schema.String },
  ClickedChangeRole: { user: Schema.String, role: Schema.String },
  ClickedRemoveMember: { user: Schema.String },
  ClickedRevokeInvite: { id: Schema.String },
  ClickedAcceptInvite: { token: Schema.String },
  PickedScopeFilter: { scope: Schema.String },
  DismissedNotice: {},
  Ticked: { now: Schema.Number },
  ReadyRenderer: { backend: Schema.String },
  FailedRenderer: { reason: Schema.String }
})
export type AppMessage = typeof AppMessage.Type
