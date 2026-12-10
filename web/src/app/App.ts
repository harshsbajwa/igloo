import { Command, Head, Router, Subscription, type View } from "@effect/ui"
import { Html, HtmlHead } from "@effect/ui/html"
import { Effect, Schema, Stream } from "effect"
import { genomeFromId } from "../data/api.ts"
import { authStream, changesStream } from "../data/realtime.ts"
import type { Agent } from "../data/types.ts"
import { humansStream } from "../data/presence.ts"
import { Call, CopyText, Move } from "./commands.ts"
import { AppMessage, AppModel } from "./model.ts"
import { AppRoute } from "./routes.ts"
import { consentView } from "./views/Consent.ts"
import { homeView } from "./views/Home.ts"
import { inviteView } from "./views/Invite.ts"
import { visitView } from "./views/Visit.ts"
import { settingsView } from "./views/Settings.ts"
import { signInView } from "./views/SignIn.ts"

export { AppMessage, AppModel }

type Rows = ReadonlyArray<any>
const ORG_KEY = "igloo.org"
const snapshot = (org: string) => Call.make({ op: "snapshot", args: { org } })
const field = (m: AppModel, k: string, d = "") => m.fields[k] ?? d
const clean = (s: string) => s.replace(/[^\w .-]/g, "").trim()

const upsert = (rows: Rows, row: any, front: boolean): Rows => {
  const { embedding: _e, ...r } = row
  const i = rows.findIndex((x) => x.id === r.id)
  if (i >= 0) return rows.map((x, j) => (j === i ? { ...x, ...r } : x))
  return front ? [r, ...rows] : [...rows, r]
}
const applyChange = (rows: Rows, event: string, row: any, old: any, front: boolean): Rows =>
  event === "DELETE" ? rows.filter((x) => x.id !== old?.id) : upsert(rows, row, front)

const initialModel = (route: typeof AppRoute.Type): AppModel => ({
  route,
  auth: { ready: false, userId: null, email: null, name: null }, humans: [],
  orgs: [], orgsLoaded: false, orgId: null,
  agents: [], memories: [], messages: [], tasks: [], members: [], invites: [],
  neighbors: [], knownOrgs: [], visitors: [], visit: { orgId: null, agents: [], visitors: [] },
  selected: null, fields: {},
  appearance: { hue: 200, hat: "none", eyes: "round", accessory: "none" },
  customizing: false, confirmRemove: false, menuOpen: false, userMenuOpen: false, addNeighborOpen: false, wakeNote: null, scopeFilter: "all",
  hatch: { authId: null, details: null, status: "idle", error: null },
  notice: null, error: null, magicSent: false, inviteLink: null, busy: false, now: 0
})

const presenceSubs = (model: AppModel) => {
  const r = model.route
  const org = r._tag === "Visit" ? r.params.orgId : r._tag === "Index" || r._tag === "NotFound" ? model.orgId : null
  const uid = model.auth.userId
  if (!org || !uid) return []
  const guest = !(model.orgs as ReadonlyArray<any>).some((o) => o.id === org)
  const name = model.auth.name ?? "guest"
  return [Subscription.make("presence", `${org}:${uid}:${guest}`, () =>
    humansStream(org, { id: uid, name, guest }).pipe(Stream.map((humans) => AppMessage.HumansChanged({ humans }))))]
}

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: AppModel,
  message: AppMessage
}).make({
  init: ($) => initialModel($.props.route),
  update: ($, message) => {
    const m = $.model
    /** Evolve, and kick off the consent lookup when the route + session call for it. */
    const evolveWith = (patch: Partial<AppModel>) => {
      const next = { ...m, ...patch }
      const r = next.route
      if (r._tag === "Consent" && r.search.authorization_id && next.auth.userId && next.hatch.authId !== r.search.authorization_id) {
        const id = r.search.authorization_id
        return $.evolve({ ...patch, hatch: { authId: id, details: null, status: "loading", error: null } })
          .run(Call.make({ op: "getAuthDetails", args: { id } }))
      }
      if (r._tag === "Visit" && next.auth.userId && next.visit.orgId !== r.params.orgId) {
        const org = r.params.orgId
        return $.evolve({ ...patch, selected: null, visit: { orgId: org, agents: [], visitors: [] } })
          .run(Call.make({ op: "visitSnapshot", args: { org } }))
      }
      return $.evolve(patch)
    }
    const fail = (error: string | null) => $.evolve({ error, busy: false })

    return AppMessage.match(message, {
      ChangedRoute: ({ route }) => evolveWith({ route, error: null, menuOpen: false, userMenuOpen: false, addNeighborOpen: false }),
      HumansChanged: ({ humans }) => $.evolve({ humans }),
      ClickedFloor: ({ x, z }) => $.run(Move.make({ x, z })),
      ChangedAuth: ({ userId, email, name }) => {
        const auth = { ready: true, userId, email, name }
        if (userId) {
          const ret = sessionStorage.getItem("igloo.return")
          if (ret) {
            sessionStorage.removeItem("igloo.return")
            if (ret !== location.pathname + location.search) location.replace(ret)
          }
        }
        if (userId === m.auth.userId && m.auth.ready) return $.evolve({ auth })
        if (!userId) return $.evolve({ auth, orgs: [], orgsLoaded: false, orgId: null, agents: [], memories: [], messages: [], tasks: [] })
        return evolveWith({ auth }).run(Call.make({ op: "listOrgs", args: null }))
      },
      Ticked: ({ now }) => $.evolve({ now }),
      Changed: ({ table, event, row, old }) => {
        const touchesVisitors = table === "neighbors" || (table === "tasks" && (row?.requester_agent || old?.requester_agent))
        const s = $.evolve({
          agents: table === "agents" ? applyChange(m.agents, event, row, old, false) : m.agents,
          messages: table === "messages" ? applyChange(m.messages, event, row, old, true) : m.messages,
          tasks: table === "tasks" ? applyChange(m.tasks, event, row, old, true) : m.tasks,
          memories: table === "memories" ? applyChange(m.memories, event, row, old, true) : m.memories
        })
        return touchesVisitors && m.orgId ? s.run(snapshot(m.orgId)) : s
      },
      Returned: ({ op, ok, data, error, args }) => {
        if (!ok) {
          if (["getAuthDetails", "hatch", "approve", "deny"].includes(op)) {
            return $.evolve({ hatch: { ...m.hatch, status: "error", error }, busy: false })
          }
          if (op === "listOrgs") return $.evolve({ orgsLoaded: true, error, busy: false })
          return fail(error)
        }
        const refresh = m.orgId ? snapshot(m.orgId) : null
        const done = (patch: Partial<AppModel>) => {
          const s = $.evolve({ ...patch, busy: false, error: null })
          return refresh ? s.run(refresh) : s
        }
        switch (op) {
          case "listOrgs": {
            const orgs = data as Rows
            const saved = localStorage.getItem(ORG_KEY)
            const orgId = [m.orgId, saved].find((id) => id && orgs.some((o) => o.id === id)) ?? orgs[0]?.id ?? null
            if (orgId) localStorage.setItem(ORG_KEY, orgId)
            const s = $.evolve({ orgs, orgsLoaded: true, orgId, busy: false })
            return orgId ? s.run(snapshot(orgId)) : s
          }
          case "snapshot": {
            if (args?.org !== m.orgId) return $.model
            const d = data as Record<string, Rows>
            return $.evolve({
              agents: d.agents ?? [], memories: (d.memories ?? []).map(({ embedding: _e, ...r }: any) => r),
              messages: d.messages ?? [], tasks: d.tasks ?? [], members: d.members ?? [], invites: d.invites ?? [],
              neighbors: d.neighbors ?? [], knownOrgs: d.knownOrgs ?? [], visitors: d.visitors ?? []
            })
          }
          case "visitSnapshot": {
            const d = data as any
            return d.orgId === m.visit.orgId ? $.evolve({ visit: { orgId: d.orgId, agents: d.agents, visitors: d.visitors } }) : $.model
          }
          case "renameOrg":
            return $.evolve({ notice: "Saved", busy: false, orgs: (m.orgs as Rows).map((o) => (o.id === args?.id ? { ...o, name: args.name } : o)), fields: { ...m.fields, orgName: args.name } })
          case "befriend":
            return done({ notice: "Neighbor request sent", addNeighborOpen: false, fields: { ...m.fields, slug: "" } })
          case "acceptNeighbor":
            return done({ notice: "You're neighbors now" })
          case "sendHome":
            return done({ notice: "Sent home", selected: null })
          case "helpTask":
            return done({ notice: "Help is on the way", selected: null })
          case "__unused": {
            return $.model
          }
          case "createIgloo": {
            const id = String(data)
            localStorage.setItem(ORG_KEY, id)
            return $.evolve({ orgId: id, menuOpen: false, busy: false, fields: { ...m.fields, newIgloo: "" } })
              .run(Call.make({ op: "listOrgs", args: null }))
          }
          case "getAuthDetails": {
            const d = data as any
            if (d && "redirect_url" in d) return $.evolve({ hatch: { ...m.hatch, status: "redirecting" } })
            const clientId: string = d.client.id
            const name = clean(String(d.client.name ?? "")).split(/\s+/).slice(0, 2).join(" ") || "Buddy"
            return $.evolve({
              hatch: { ...m.hatch, details: d, status: "ready", error: null },
              appearance: { hue: 200, hat: "none", eyes: "round", accessory: "none", ...genomeFromId(clientId) } as AppModel["appearance"],
              fields: { ...m.fields, petName: m.fields.petName ?? name }
            })
          }
          case "hatch":
            return $.evolve({ hatch: { ...m.hatch, status: "hatching" } })
              .run(Call.make({ op: "approve", args: { id: m.hatch.authId } }))
          case "approve":
          case "deny":
            return $.evolve({ hatch: { ...m.hatch, status: "redirecting" } })
          case "signInOtp":
            return $.evolve({ magicSent: true, busy: false })
          case "copy":
            return $.evolve({ notice: "Copied to clipboard" })
          case "sendMessage":
            return done({ fields: { ...m.fields, msg: "" }, notice: args?.kind === "wake" ? "Wake-up sent" : "Message sent" })
          case "updateAgent":
            return done({ customizing: false, notice: "Saved" })
          case "deleteAgent":
            return done({ selected: null, confirmRemove: false, notice: "Pet removed" })
          case "createInvite":
            return done({ inviteLink: `${location.origin}/invite/${String(data)}`, fields: { ...m.fields, inviteEmail: "" } })
          default:
            return done({})
        }
      },
      UpdatedField: ({ name, value }) => $.evolve({ fields: { ...m.fields, [name]: value } }),
      ClickedGithub: () => $.evolve({ busy: true, error: null }).run(Call.make({ op: "signInGithub", args: null })),
      SubmittedEmail: () => {
        const email = field(m, "email").trim()
        return email ? $.evolve({ busy: true, error: null }).run(Call.make({ op: "signInOtp", args: { email } })) : $.model
      },
      ClickedSignOut: () => $.evolve({ menuOpen: false, userMenuOpen: false }).run(Call.make({ op: "signOut", args: null })),
      PickedPet: ({ id }) => {
        const pet = (m.agents as Rows).find((a) => a.id === id)
        return $.evolve({
          selected: id, customizing: false, confirmRemove: false, wakeNote: null,
          fields: { ...m.fields, msg: "", webhook: pet?.webhook_url ?? "", memq: "" }
        })
      },
      PickedMemory: () => $.model,
      ClickedClosePanel: () => $.evolve({ selected: null }),
      ToggledAddNeighbor: () => $.evolve({ addNeighborOpen: !m.addNeighborOpen }),
      ClickedDoor: () => $.evolve({ menuOpen: true, userMenuOpen: false }),
      ToggledMenu: () => $.evolve({ menuOpen: !m.menuOpen, userMenuOpen: false }),
      ToggledUserMenu: () => $.evolve({ userMenuOpen: !m.userMenuOpen, menuOpen: false }),
      SubmittedRename: () => {
        const name = field(m, "orgName").trim()
        return m.orgId && name ? $.run(Call.make({ op: "renameOrg", args: { id: m.orgId, name } })) : $.model
      },
      ClickedSwitchOrg: ({ id }) => {
        localStorage.setItem(ORG_KEY, id)
        return $.evolve({ orgId: id, menuOpen: false, selected: null, agents: [], memories: [], messages: [], tasks: [], members: [], invites: [] })
          .run(snapshot(id))
      },
      SubmittedNewIgloo: () => {
        const name = field(m, "newIgloo").trim()
        return name ? $.evolve({ busy: true }).run(Call.make({ op: "createIgloo", args: { name } })) : $.model
      },
      ClickedWake: () => {
        const pet = (m.agents as Rows).find((a) => a.id === m.selected)
        if (!pet || !m.orgId) return $.model
        const hook = !!pet.webhook_url
        if (pet.status === "asleep" && !hook) {
          return $.evolve({ wakeNote: `${pet.name} isn't running right now. Write a note below; it'll see it the next time it starts and checks in.` })
        }
        const note = hook ? `Pinged ${pet.name}'s webhook` : `Nudged ${pet.name}`
        return $.evolve({ wakeNote: note }).run(Call.make({ op: "sendMessage", args: { org: m.orgId, agent: pet.id, kind: "wake", body: "Wake up! Someone in the igloo is asking for you." } }))
      },
      SubmittedSend: () => {
        const body = field(m, "msg").trim()
        return m.orgId && m.selected && body
          ? $.run(Call.make({ op: "sendMessage", args: { org: m.orgId, agent: m.selected, kind: "chat", body } }))
          : $.model
      },
      ClickedCustomize: () => {
        const pet = (m.agents as Rows).find((a) => a.id === m.selected) as Agent | undefined
        const a = pet?.appearance ?? {}
        return $.evolve({
          customizing: true,
          appearance: { hue: a.hue ?? 200, hat: a.hat ?? "none", eyes: a.eyes ?? "round", accessory: a.accessory ?? "none" }
        })
      },
      ClickedCancelCustomize: () => $.evolve({ customizing: false }),
      ClickedSaveCustomize: () => {
        const pet = (m.agents as Rows).find((a) => a.id === m.selected) as Agent | undefined
        if (!pet) return $.model
        return $.evolve({ busy: true }).run(Call.make({
          op: "updateAgent",
          args: {
            id: pet.id,
            patch: { appearance: { ...pet.appearance, species: "blob", ...m.appearance }, webhook_url: field(m, "webhook").trim() || null }
          }
        }))
      },
      ClickedRemovePet: () => $.evolve({ confirmRemove: true }),
      ClickedCancelRemovePet: () => $.evolve({ confirmRemove: false }),
      ClickedConfirmRemovePet: () => m.selected ? $.run(Call.make({ op: "deleteAgent", args: { id: m.selected } })) : $.model,
      PickedMemoryScope: ({ id, scope }) =>
        $.evolve({ memories: (m.memories as Rows).map((x) => (x.id === id ? { ...x, scope } : x)) })
          .run(Call.make({ op: "setMemoryScope", args: { id, scope } })),
      ClickedDeleteMemory: ({ id }) => $.run(Call.make({ op: "deleteMemory", args: { id } })),
      PickedAppearance: ({ key, value }) =>
        $.evolve({ appearance: { ...m.appearance, [key]: key === "hue" ? Number(value) : value } }),
      ClickedShuffleLook: () =>
        $.evolve({ appearance: { ...m.appearance, ...genomeFromId(String(Date.now())) } as AppModel["appearance"] }),
      ClickedHatch: () => {
        const d = m.hatch.details as any
        const name = clean(field(m, "petName")) || "Buddy"
        if (!d) return $.model
        if (!m.orgId) return $.evolve({ hatch: { ...m.hatch, error: "Pick or create an igloo first." } })
        return $.evolve({ hatch: { ...m.hatch, status: "hatching", error: null } }).run(Call.make({
          op: "hatch",
          args: { org: m.orgId, clientId: d.client.id, name, kind: String(d.client.name ?? "agent").toLowerCase(), appearance: { species: "blob", ...m.appearance } }
        }))
      },
      ClickedDeny: () =>
        m.hatch.authId ? $.run(Call.make({ op: "deny", args: { id: m.hatch.authId } })) : $.model,
      SubmittedBefriend: () => {
        const slug = field(m, "slug").trim()
        return m.orgId && slug ? $.evolve({ busy: true }).run(Call.make({ op: "befriend", args: { org: m.orgId, slug } })) : $.model
      },
      ClickedAcceptNeighbor: ({ id }) => $.run(Call.make({ op: "acceptNeighbor", args: { id } })),
      ClickedHelp: ({ taskId }) => {
        const agent = field(m, "helper") || (m.agents as Rows)[0]?.id
        return agent ? $.run(Call.make({ op: "helpTask", args: { id: taskId, agent } })) : $.model
      },
      ClickedSendHome: ({ taskId }) => $.run(Call.make({ op: "sendHome", args: { id: taskId } })),
      ClickedCreateInvite: () =>
        m.orgId
          ? $.evolve({ busy: true }).run(Call.make({ op: "createInvite", args: { org: m.orgId, email: field(m, "inviteEmail").trim(), role: field(m, "inviteRole", "member") } }))
          : $.model,
      ClickedCopy: ({ text }) => $.run(CopyText.make({ text })),
      ClickedChangeRole: ({ user, role }) =>
        m.orgId ? $.run(Call.make({ op: "updateMember", args: { org: m.orgId, user, role } })) : $.model,
      ClickedRemoveMember: ({ user }) =>
        m.orgId ? $.run(Call.make({ op: "removeMember", args: { org: m.orgId, user } })) : $.model,
      ClickedRevokeInvite: ({ id }) => $.run(Call.make({ op: "revokeInvite", args: { id } })),
      ClickedAcceptInvite: ({ token }) => $.evolve({ busy: true }).run(Call.make({ op: "acceptInvite", args: { token } })),
      PickedScopeFilter: ({ scope }) => $.evolve({ scopeFilter: scope }),
      DismissedNotice: () => $.evolve({ notice: null, error: null }),
      ReadyRenderer: () => $.model,
      FailedRenderer: ({ reason }) => $.evolve({ error: `3D view unavailable: ${reason}` })
    })
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
    Subscription.make("auth", authStream.pipe(Stream.map((s) => AppMessage.ChangedAuth(s)))),
    Subscription.make("tick", Stream.tick("5 seconds").pipe(Stream.map(() => AppMessage.Ticked({ now: Date.now() })))),
    ...presenceSubs(model),
    (model.notice !== null || model.error !== null) &&
      Subscription.make("toast", `${model.notice ?? ""}|${model.error ?? ""}`, () =>
        Stream.fromEffect(Effect.sleep(model.notice !== null ? "2500 millis" : "5 seconds").pipe(Effect.as(AppMessage.DismissedNotice())))),
    model.orgId !== null && model.auth.userId !== null && model.route._tag !== "Consent" &&
      Subscription.make("changes", model.orgId, (org) => changesStream(org).pipe(Stream.map((c) => AppMessage.Changed(c))))
  ],
  head: () => [Head.titleTemplate((t) => `${t} · igloo`), HtmlHead.lang("en")],
  view: (h, model) => {
    const route = model.route
    const shell = <C extends View.Children<AppMessage>>(body: C) =>
      h.div.class("shell").children(
        body,
        (model.notice !== null || model.error !== null) &&
          h.div.class("toast", model.error !== null && "toast-error").attr("role", "status").children(
            h.span(model.error ?? model.notice ?? ""),
            h.button.class("toast-x").attr("aria-label", "Dismiss").on("click", AppMessage.DismissedNotice()).children("×")
          )
      )
    const splash = () => h.div.class("splash").children(h.div.class("brand-mark brand-big"), h.div.class("spinner"), h.p("Warming up the igloo…"))
    if (!model.auth.ready) return splash()
    if (model.auth.userId === null) return shell([signInView(h, model)])
    if (!model.orgsLoaded) return splash()
    return shell([AppRoute.match(route, {
      Index: () => homeView(h, model),
      Consent: () => consentView(h, model),
      Settings: () => settingsView(h, model),
      Visit: () => visitView(h, model),
      Invite: (r) => inviteView(h, model, r.params.token),
      NotFound: () => homeView(h, model)
    })])
  }
})
void Command
