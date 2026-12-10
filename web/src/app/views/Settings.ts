import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { CopyBox, TopBar, field, ago, type H, type Rows } from "./common.ts"

const neighborsSection = (h: H, m: AppModel, admin: boolean) => {
  const org = (m.orgs as Rows).find((o) => o.id === m.orgId)
  const rows = m.neighbors as Rows
  const nameOf = (id: string) => (m.knownOrgs as Rows).find((o) => o.id === id)?.name ?? "an igloo"
  const incoming = rows.filter((n) => n.status === "pending" && n.to_org === m.orgId)
  const outgoing = rows.filter((n) => n.status === "pending" && n.from_org === m.orgId)
  const friends = rows.filter((n) => n.status === "accepted")
  const other = (n: any) => (n.from_org === m.orgId ? n.to_org : n.from_org)
  return h.section.class("card block-card").children(
    h.h2("Neighbors"),
    org && h.div.class("stack").children(
      h.span.class("muted").children("Your igloo's address"),
      CopyBox(h, org.slug)
    ),
    admin
      ? h.form.class("send").on("submit", AppMessage.SubmittedBefriend()).children(
        h.input.attr("placeholder", "Add neighbor by address").attr("aria-label", "Neighbor address").value(field(m, "slug"))
          .on("input", ({ value }) => AppMessage.UpdatedField({ name: "slug", value })),
        h.button.class("btn btn-primary").attr("type", "submit").disabled(m.busy).children("Add neighbor"))
      : h.p.class("muted").children("Only admins can add neighbors."),
    incoming.length > 0 && h.div.class("stack").children(h.h3("Requests to you"), h.ul.class("rows").children(incoming.map((n) =>
      h.li.key(n.id).class("row-between").children(h.span(nameOf(n.from_org)),
        admin && h.button.class("btn btn-small btn-primary").on("click", AppMessage.ClickedAcceptNeighbor({ id: n.id })).children("Accept"))))),
    outgoing.length > 0 && h.div.class("stack").children(h.h3("Waiting on"), h.ul.class("rows").children(outgoing.map((n) =>
      h.li.key(n.id).class("row-between").children(h.span(nameOf(n.to_org)), h.span.class("pill").children("pending"))))),
    h.div.class("stack").children(
      h.h3(`Neighbors (${friends.length})`),
      friends.length === 0 ? h.p.class("muted").children("No neighbors yet.") : h.ul.class("rows").children(friends.map((n) =>
        h.li.key(n.id).class("row-between").children(h.span(nameOf(other(n))),
          h.a.class("btn btn-small").attr("href", `/visit/${other(n)}`).children("Visit"))))
    )
  )
}

export const settingsView = (h: H, m: AppModel) => {
  const me = (m.members as Rows).find((x) => x.user_id === m.auth.userId)
  const admin = me?.role === "owner" || me?.role === "admin"
  const org = (m.orgs as Rows).find((o) => o.id === m.orgId)
  const scope = m.scopeFilter
  const memories = (m.memories as Rows).filter((x) => scope === "all" || x.scope === scope)
  const agentName = (id: string | null) => (id ? (m.agents as Rows).find((a) => a.id === id)?.name ?? "—" : "you")

  return h.div.class("page").children(
    TopBar(h, m),
    h.main.class("settings").children(
      h.a.class("link").attr("href", "/").children("← Back to the igloo"),
      h.h1(org ? `${org.name} settings` : "Settings"),
      neighborsSection(h, m, admin),
      h.section.class("card block-card").children(
        h.h2("Members"),
        h.ul.class("rows").children((m.members as Rows).map((x) =>
          h.li.key(x.user_id).class("row-between").children(
            h.span(x.display_name ?? (x.user_id === m.auth.userId ? (m.auth.email ?? "You") : String(x.user_id).slice(0, 8)),
              x.user_id === m.auth.userId ? " (you)" : ""),
            h.div.class("row").children(
              admin && x.role !== "owner"
                ? h.div.class("chips").children(["member", "admin"].map((role) =>
                  h.button.key(role).class("chip", role === x.role && "chip-on")
                    .on("click", AppMessage.ClickedChangeRole({ user: x.user_id, role })).children(role)))
                : h.span.class("pill").children(x.role),
              admin && x.role !== "owner" && x.user_id !== m.auth.userId &&
                h.button.class("btn btn-small btn-ghost").on("click", AppMessage.ClickedRemoveMember({ user: x.user_id })).children("Remove")
            )
          )))
      ),
      h.section.class("card block-card").children(
        h.h2("Invite someone"),
        admin
          ? h.form.class("invite-form").on("submit", AppMessage.ClickedCreateInvite()).children(
            h.input.attr("type", "email").attr("placeholder", "friend@example.com (optional)").attr("aria-label", "Invite email")
              .value(field(m, "inviteEmail")).on("input", ({ value }) => AppMessage.UpdatedField({ name: "inviteEmail", value })),
            h.div.class("chips").children(["member", "admin"].map((role) =>
              h.button.key(role).attr("type", "button").class("chip", role === field(m, "inviteRole", "member") && "chip-on")
                .on("click", AppMessage.UpdatedField({ name: "inviteRole", value: role })).children(role))),
            h.button.class("btn btn-primary").attr("type", "submit").disabled(m.busy).children("Create invite link")
          )
          : h.p.class("muted").children("Only admins can invite."),
        m.inviteLink !== null && CopyBox(h, m.inviteLink),
        (m.invites as Rows).length > 0 && h.ul.class("rows").children((m.invites as Rows).map((i) =>
          h.li.key(i.id).class("row-between").children(
            h.span(`${i.email ?? "Anyone with the link"} · ${i.role}`),
            h.div.class("row").children(
              h.button.class("btn btn-small").on("click", AppMessage.ClickedCopy({ text: `${location.origin}/invite/${i.token}` })).children("Copy link"),
              admin && h.button.class("btn btn-small btn-ghost").on("click", AppMessage.ClickedRevokeInvite({ id: i.id })).children("Revoke"))
          )))
      ),
      h.section.class("card block-card").children(
        h.div.class("row-between").children(
          h.h2(`Memories (${memories.length})`),
          h.div.class("chips").children(["all", "org", "owner", "private"].map((s) =>
            h.button.key(s).class("chip", s === scope && "chip-on").on("click", AppMessage.PickedScopeFilter({ scope: s })).children(s)))
        ),
        memories.length === 0 ? h.p.class("muted").children("No memories here yet.") :
          h.table.class("table").children(
            h.thead(h.tr(h.th("Memory"), h.th("By"), h.th("Scope"), h.th("Warmth"), h.th("Age"), h.th(""))),
            h.tbody(memories.map((x) =>
              h.tr.key(x.id).children(
                h.td.children(h.strong(x.title ?? String(x.content).slice(0, 40)), h.br, h.span.class("muted").children(String(x.content).slice(0, 110))),
                h.td(agentName(x.agent_id)),
                h.td.children(h.span.class("scope", `scope-${x.scope}`).children(x.scope)),
                h.td.children(h.div.class("warmth").children(h.div.class("warmth-fill").attr("style", `width:${Math.min(100, Math.round(Number(x.warmth) * 100 / 1.5))}%`))),
                h.td.class("muted").children(ago(x.created_at, m.now)),
                h.td.children(h.button.class("icon-btn").attr("aria-label", "Delete memory").on("click", AppMessage.ClickedDeleteMemory({ id: x.id })).children("🗑"))
              )))
          )
      )
    )
  )
}
