import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { ScopePicker, TopBar, field, ago, type H, type Rows } from "./common.ts"

const Select = (h: H, name: string, value: string, options: ReadonlyArray<string>, onPick: (v: string) => AppMessage) =>
  h.select.class("select").attr("aria-label", name).value(value).on("change", ({ value: v }) => onPick(v)).children(
    options.map((o) => h.option.key(o).attr("value", o).children(o)))

const section = (h: H, title: string, ...body: ReadonlyArray<any>) =>
  h.section.class("sec").children(h.h2(title), ...body)

export const settingsView = (h: H, m: AppModel) => {
  const me = (m.members as Rows).find((x) => x.user_id === m.auth.userId)
  const admin = me?.role === "owner" || me?.role === "admin"
  const org = (m.orgs as Rows).find((o) => o.id === m.orgId)
  const scope = m.scopeFilter
  const memories = (m.memories as Rows).filter((x) => scope === "all" || x.scope === scope)
  const agentName = (id: string | null) => (id ? (m.agents as Rows).find((a) => a.id === id)?.name ?? "unknown" : "you")
  const nameOf = (id: string) => (m.knownOrgs as Rows).find((o) => o.id === id)?.name ?? "an igloo"
  const rows = m.neighbors as Rows
  const incoming = rows.filter((n) => n.status === "pending" && n.to_org === m.orgId)
  const outgoing = rows.filter((n) => n.status === "pending" && n.from_org === m.orgId)
  const friends = rows.filter((n) => n.status === "accepted")
  const other = (n: any) => (n.from_org === m.orgId ? n.to_org : n.from_org)
  const orgName = field(m, "orgName", org?.name ?? "")
  const link = (text: string) =>
    h.button.class("btn btn-text btn-sm").attr("type", "button").on("click", AppMessage.ClickedCopy({ text })).children("Copy")

  return h.div.class("page").children(
    TopBar(h, m),
    h.main.class("settings").children(
      h.a.class("link").attr("href", "/").children("Back"),
      section(h, "Igloo",
        admin
          ? h.form.class("inline").on("submit", AppMessage.SubmittedRename()).children(
            h.input.attr("aria-label", "Igloo name").value(orgName).on("input", ({ value }) => AppMessage.UpdatedField({ name: "orgName", value })),
            orgName.trim() !== (org?.name ?? "") && h.button.class("btn btn-primary").attr("type", "submit").children("Save"))
          : h.p(org?.name ?? "")
      ),
      org && section(h, "Address",
        h.div.class("inline").children(h.code.class("mono").children(org.slug), link(org.slug))),
      section(h, "Neighbors",
        admin
          ? h.form.class("inline").on("submit", AppMessage.SubmittedBefriend()).children(
            h.input.attr("placeholder", "Neighbor address").attr("aria-label", "Neighbor address").value(field(m, "slug"))
              .on("input", ({ value }) => AppMessage.UpdatedField({ name: "slug", value })),
            h.button.class("btn btn-primary").attr("type", "submit").disabled(m.busy).children("Add neighbor"))
          : h.p.class("muted").children("Only admins can add neighbors."),
        h.ul.class("lines").children([
          ...incoming.map((n) => h.li.key(n.id).children(h.span(nameOf(n.from_org)), h.span.class("muted").children("wants to be neighbors"),
            admin && h.button.class("btn btn-secondary btn-sm").on("click", AppMessage.ClickedAcceptNeighbor({ id: n.id })).children("Accept"))),
          ...outgoing.map((n) => h.li.key(n.id).children(h.span(nameOf(n.to_org)), h.span.class("muted").children("request sent"))),
          ...friends.map((n) => h.li.key(n.id).children(h.span(nameOf(other(n))),
            h.a.class("btn btn-secondary btn-sm").attr("href", `/visit/${other(n)}`).children("Visit")))
        ])
      ),
      section(h, "Members",
        h.ul.class("lines").children((m.members as Rows).map((x) =>
          h.li.key(x.user_id).children(
            h.span(x.display_name ?? (x.user_id === m.auth.userId ? (m.auth.email ?? "You") : String(x.user_id).slice(0, 8)), x.user_id === m.auth.userId ? " (you)" : ""),
            admin && x.role !== "owner"
              ? Select(h, "Role", x.role, ["member", "admin"], (role) => AppMessage.ClickedChangeRole({ user: x.user_id, role }))
              : h.span.class("muted").children(x.role),
            admin && x.role !== "owner" && x.user_id !== m.auth.userId &&
              h.button.class("btn btn-text btn-sm").on("click", AppMessage.ClickedRemoveMember({ user: x.user_id })).children("Remove")
          )))
      ),
      section(h, "Invite",
        admin
          ? h.form.class("inline").on("submit", AppMessage.ClickedCreateInvite()).children(
            h.input.attr("type", "email").attr("placeholder", "Email (optional)").attr("aria-label", "Invite email")
              .value(field(m, "inviteEmail")).on("input", ({ value }) => AppMessage.UpdatedField({ name: "inviteEmail", value })),
            Select(h, "Role", field(m, "inviteRole", "member"), ["member", "admin"], (value) => AppMessage.UpdatedField({ name: "inviteRole", value })),
            h.button.class("btn btn-primary").attr("type", "submit").disabled(m.busy).children("Create invite"))
          : h.p.class("muted").children("Only admins can invite."),
        m.inviteLink !== null && h.div.class("inline").children(h.code.class("mono grow").children(m.inviteLink), link(m.inviteLink)),
        h.ul.class("lines").children((m.invites as Rows).map((i) =>
          h.li.key(i.id).children(
            h.span(`${i.email ?? "Anyone with the link"}`), h.span.class("muted").children(i.role),
            link(`${location.origin}/invite/${i.token}`),
            admin && h.button.class("btn btn-text btn-sm").on("click", AppMessage.ClickedRevokeInvite({ id: i.id })).children("Revoke"))))
      ),
      section(h, "Memories",
        h.div.class("seg").children(["all", "org", "owner", "private"].map((s) =>
          h.button.key(s).class("seg-item", s === scope && "seg-on").on("click", AppMessage.PickedScopeFilter({ scope: s })).children(s))),
        memories.length === 0 ? h.p.class("muted").children("Nothing here.") :
          h.ul.class("lines memories").children(memories.map((x) =>
            h.li.key(x.id).children(
              h.div.class("grow").children(h.strong(x.title ?? String(x.content).slice(0, 60)), h.p.class("muted clamp").children(String(x.content))),
              h.span.class("muted").children(`${agentName(x.agent_id)} · ${ago(x.created_at, m.now)}`),
              ScopePicker(h, x.id, x.scope, (id, scope) => AppMessage.PickedMemoryScope({ id, scope })),
              h.button.class("btn btn-text btn-sm").attr("aria-label", "Delete memory").on("click", AppMessage.ClickedDeleteMemory({ id: x.id })).children("Delete"))))
      )
    )
  )
}
