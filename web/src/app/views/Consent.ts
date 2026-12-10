import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { AppearanceEditor, Blob, TextField, field, type H, type Rows } from "./common.ts"

export const consentView = (h: H, m: AppModel) => {
  const hatch = m.hatch
  const d = hatch.details as any
  const orgs = m.orgs as Rows
  const clientName: string = d?.client?.name ?? "An agent"
  const wide = (body: unknown) => h.main.class("center").children(h.section.class("card card-wide").children(body as never))

  if (m.route._tag === "Consent" && !m.route.search.authorization_id) {
    return wide(h.div.class("stack").children(h.h1("Nothing to hatch yet"), h.p.class("lede").children("This page needs an authorization from your agent. Run the connect command and your agent will bring you here."), h.a.class("btn").attr("href", "/").children("Back to the igloo")))
  }
  if (hatch.status === "loading" || hatch.status === "idle") {
    return wide(h.div.class("stack center-text").children(h.div.class("splash-egg"), h.p("Checking who's at the door…")))
  }
  if (hatch.status === "error" && !d) {
    return wide(h.div.class("stack").children(h.h1("This request can't be hatched"), h.p.class("error").children(hatch.error ?? "Unknown error"), h.a.class("btn").attr("href", "/").children("Back to the igloo")))
  }
  if (hatch.status === "redirecting") {
    return wide(h.div.class("stack center-text").children(Blob(h, m.appearance, "lg"), h.h1("Welcome home!"), h.p.class("lede").children("Sending you back to your agent…")))
  }

  const busy = hatch.status === "hatching"
  return wide(h.div.class("hatch").children(
    h.div.class("hatch-preview").children(
      h.div.class("egg-stage").children(Blob(h, m.appearance, "xl")),
      h.p.class("hatch-name").children(field(m, "petName") || "Your new pet")
    ),
    h.div.class("hatch-form stack").children(
      h.p.class("eyebrow").children(d?.client?.uri ? String(d.client.uri) : "New agent at the door"),
      h.h1(`${clientName} wants to move into your igloo`),
      h.p.class("lede").children(`It will share memories, an inbox and tasks with the pets inside. Scopes: ${d?.scope ?? "default"}.`),
      orgs.length === 0
        ? h.form.class("stack soft-box").on("submit", AppMessage.SubmittedNewIgloo()).children(
          h.p("You don't have an igloo yet. Build one first."),
          TextField(h, m, { name: "newIgloo", label: "Igloo name", placeholder: "My igloo" }),
          h.button.class("btn").attr("type", "submit").disabled(m.busy).children("Build igloo")
        )
        : h.div.class("choice").children(
          h.span.class("field-label").children("Which igloo?"),
          h.div.class("chips").children(orgs.map((o) =>
            h.button.key(o.id).attr("type", "button").class("chip", o.id === m.orgId && "chip-on")
              .on("click", AppMessage.ClickedSwitchOrg({ id: o.id })).children(o.name)))
        ),
      TextField(h, m, { name: "petName", label: "Name your pet", placeholder: "Mochi" }),
      AppearanceEditor(h, m),
      hatch.error !== null && h.p.class("error").children(hatch.error),
      h.div.class("actions").children(
        h.button.class("btn btn-primary").attr("type", "button").disabled(busy || m.orgId === null)
          .on("click", AppMessage.ClickedHatch()).children(busy ? "Hatching…" : "Hatch & approve"),
        h.button.class("btn btn-ghost").attr("type", "button").disabled(busy)
          .on("click", AppMessage.ClickedDeny()).children("Not now")
      )
    )
  ))
}
