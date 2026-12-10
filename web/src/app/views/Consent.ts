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
  if (hatch.status === "loading" || hatch.status === "idle" || !m.orgsLoaded) {
    return wide(h.div.class("stack center-text").children(h.div.class("splash-egg"), h.p("Checking who's at the door…")))
  }
  if (hatch.status === "error" && !d) {
    return wide(h.div.class("stack").children(h.h1("This request can't be hatched"), h.p.class("error").children(hatch.error ?? "Unknown error"), h.a.class("btn").attr("href", "/").children("Back to the igloo")))
  }
  const busy = hatch.status === "hatching" || hatch.status === "redirecting"
  return wide(h.div.class("hatch").children(
    h.div.class("hatch-preview").children(
      h.div.class("egg-stage", busy && "hatching").children(Blob(h, m.appearance, "xl")),
      h.p.class("hatch-name").children(busy ? "Hatching…" : field(m, "petName") || "Your new pet")
    ),
    h.div.class("hatch-form stack").children(
      h.h1(`${clientName} wants to join your igloo`),
      orgs.length === 0
        ? h.form.class("stack soft-box").on("submit", AppMessage.SubmittedNewIgloo()).children(
          
          TextField(h, m, { name: "newIgloo", label: "Name your igloo", placeholder: "My igloo" }),
          h.button.class("btn").attr("type", "submit").disabled(m.busy).children("Create igloo")
        )
        : h.div.class("choice").children(
          h.span.class("field-label").children("Igloo"),
          h.div.class("chips").children(orgs.map((o) =>
            h.button.key(o.id).attr("type", "button").class("chip", o.id === m.orgId && "chip-on")
              .on("click", AppMessage.ClickedSwitchOrg({ id: o.id })).children(o.name)))
        ),
      h.fieldset.class("plain").disabled(busy).children(
        TextField(h, m, { name: "petName", label: "Name your pet", placeholder: "Mochi" }),
        AppearanceEditor(h, m)
      ),
      hatch.error !== null && h.p.class("error").children(hatch.error),
      h.div.class("actions").children(
        h.button.class("btn btn-primary").attr("type", "button").disabled(busy || m.orgId === null)
          .on("click", AppMessage.ClickedHatch()).children(hatch.status === "redirecting" ? "Hatching…" : busy ? "Hatching…" : "Hatch"),
        h.button.class("btn btn-ghost").attr("type", "button").disabled(busy)
          .on("click", AppMessage.ClickedDeny()).children("Cancel")
      )
    )
  ))
}
