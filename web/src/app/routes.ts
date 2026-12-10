import { Route } from "@effect/ui"
import { Schema } from "effect"

export const AppRoute = Route.union({
  Index: Route.make("/"),
  Consent: Route.make("/oauth/consent", { search: { authorization_id: Schema.optional(Schema.String) } }),
  Settings: Route.make("/settings"),
  Visit: Route.make("/visit/:orgId", { params: { orgId: Schema.String } }),
  Invite: Route.make("/invite/:token", { params: { token: Schema.String } }),
  NotFound: Route.make("/*")
})
