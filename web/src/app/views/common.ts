import type { Html } from "@effect/ui/html"
import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"

export type H = Html.H<AppMessage>
export type Rows = ReadonlyArray<any>

export const HATS = ["none", "beanie", "tophat", "crown", "headphones"] as const
export const EYES = ["round", "sleepy", "star"] as const
export const ACCESSORIES = ["none", "scarf", "bowtie"] as const
export const MCP_COMMAND =
  "claude mcp add --transport http igloo https://jcxbdufwhmxyzvatphkm.supabase.co/functions/v1/mcp"

export const field = (m: AppModel, k: string, d = "") => m.fields[k] ?? d

export const ago = (iso: string | null | undefined, now: number): string => {
  if (!iso) return "never"
  const s = Math.max(0, ((now || Date.now()) - new Date(iso).getTime()) / 1000)
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

export { petSvg } from "../../art/pet.ts"
import { petSvg } from "../../art/pet.ts"

export const Blob = (h: H, a: { hue?: number; hat?: string; eyes?: string; accessory?: string }, size = "md") =>
  h.div.class("blob", `blob-${size}`).children(
    h.img.class("blob-body").attr("alt", "").attr("src", `data:image/svg+xml;utf8,${encodeURIComponent(petSvg(a))}`)
  )

export const StatusPill = (h: H, status: string) => h.span.class("pill", `pill-${status}`).children(status)

export const TextField = (
  h: H, m: AppModel,
  o: { name: string; label: string; placeholder?: string; type?: string; autofocus?: boolean }
) =>
  h.label.class("field").children(
    h.span.class("field-label").children(o.label),
    h.input.attr("type", o.type ?? "text").attr("name", o.name).attr("placeholder", o.placeholder ?? "")
      .value(field(m, o.name))
      .on("input", ({ value }) => AppMessage.UpdatedField({ name: o.name, value }))
  )

const SHORT: Record<string, string> = { tophat: "top hat", headphones: "phones" }
export const Choice = (h: H, label: string, key: string, options: ReadonlyArray<string>, current: string) =>
  h.div.class("choice").children(
    h.span.class("field-label").children(label),
    h.div.class("seg seg-full").children(options.map((o) =>
      h.button.key(`${key}-${o}`).attr("type", "button").class("seg-item", o === current && "seg-on")
        .on("click", AppMessage.PickedAppearance({ key, value: o })).children(SHORT[o] ?? o)
    ))
  )

const HUES = [8, 38, 95, 150, 185, 215, 265, 320]
const hueDist = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

export const Hues = (h: H, current: number) => {
  const nearest = HUES.reduce((best, x) => (hueDist(x, current) < hueDist(best, current) ? x : best), HUES[0]!)
  return h.div.class("choice").children(
    h.span.class("field-label").children("Color"),
    h.div.class("swatches").children(HUES.map((hue) =>
      h.button.key(`hue-${hue}`).attr("type", "button").attr("aria-label", `Color ${hue}`)
        .class("swatch", hue === nearest && "swatch-on")
        .attr("style", `--hue:${hue}`)
        .on("click", AppMessage.PickedAppearance({ key: "hue", value: String(hue) }))
    ))
  )
}

export const AppearanceEditor = (h: H, m: AppModel, o: { shuffle?: boolean } = {}) =>
  h.div.class("editor").children(
    Hues(h, m.appearance.hue),
    Choice(h, "Hat", "hat", HATS, m.appearance.hat),
    Choice(h, "Eyes", "eyes", EYES, m.appearance.eyes),
    Choice(h, "Accessory", "accessory", ACCESSORIES, m.appearance.accessory),
    o.shuffle !== false && h.button.class("btn btn-text btn-sm self-start").attr("type", "button").on("click", AppMessage.ClickedShuffleLook()).children("Shuffle look")
  )

export const CopyBox = (h: H, text: string) =>
  h.div.class("copybox").children(
    h.code(text),
    h.button.class("btn btn-small").attr("type", "button").on("click", AppMessage.ClickedCopy({ text })).children("Copy")
  )

const PlaceMenu = (h: H, m: AppModel) => {
  const orgs = m.orgs as Rows
  const rows = m.neighbors as Rows
  const nameOf = (id: string) => (m.knownOrgs as Rows).find((o) => o.id === id)?.name ?? "an igloo"
  const other = (n: any) => (n.from_org === m.orgId ? n.to_org : n.from_org)
  const friends = rows.filter((n) => n.status === "accepted")
  const incoming = rows.filter((n) => n.status === "pending" && n.to_org === m.orgId)
  const outgoing = rows.filter((n) => n.status === "pending" && n.from_org === m.orgId)
  const slug = orgs.find((o) => o.id === m.orgId)?.slug as string | undefined
  return h.div.class("menu place").children(
    h.span.class("menu-label").children("Igloos"),
    orgs.map((o) =>
      h.button.key(o.id).class("menu-item", o.id === m.orgId && "menu-on")
        .on("click", AppMessage.ClickedSwitchOrg({ id: o.id })).children(o.id === m.orgId ? `${o.name} (here)` : o.name)),
    h.span.class("menu-label").children("Neighbors"),
    friends.length === 0 && incoming.length === 0 && outgoing.length === 0 && h.span.class("menu-note").children("No neighbors yet"),
    friends.map((n) => h.a.key(n.id).class("menu-item").attr("href", `/visit/${other(n)}`).children(nameOf(other(n)))),
    incoming.map((n) => h.div.key(n.id).class("menu-row").children(
      h.span(`${nameOf(n.from_org)} wants to be neighbors`),
      h.button.class("btn btn-primary btn-sm").on("click", AppMessage.ClickedAcceptNeighbor({ id: n.id })).children("Accept"))),
    outgoing.map((n) => h.span.key(n.id).class("menu-note").children(`Request sent to ${nameOf(n.to_org)}`)),
    h.button.class("menu-item").on("click", AppMessage.ToggledAddNeighbor()).children("Add a neighbor\u2026"),
    m.addNeighborOpen && h.div.class("popover").children(
      slug && h.div.class("inline").children(h.span.class("muted").children("Your address"), h.code.class("mono grow").children(slug),
        h.button.class("btn btn-text btn-sm").attr("type", "button").on("click", AppMessage.ClickedCopy({ text: slug })).children("Copy")),
      h.form.class("inline").on("submit", AppMessage.SubmittedBefriend()).children(
        h.input.attr("placeholder", "Their address").attr("aria-label", "Their address").value(field(m, "slug"))
          .on("input", ({ value }) => AppMessage.UpdatedField({ name: "slug", value })),
        h.button.class("btn btn-primary").attr("type", "submit").disabled(m.busy).children("Add")),
      h.span.class("muted").children("They'll get a request; once they accept, your agents can ask each other for help and you can visit.")
    )
  )
}

/** Same FNV hue as data/presence.ts, so one person has one colour everywhere. */
const userHue = (id: string) => {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0) % 360
}

export const TopBar = (h: H, m: AppModel) => {
  const orgs = m.orgs as Rows
  const org = orgs.find((o) => o.id === m.orgId)
  const visiting = m.route._tag === "Visit"
  const visited = visiting ? (m.knownOrgs as Rows).find((o) => o.id === (m.route as any).params.orgId) : undefined
  const initial = String(m.auth.name ?? m.auth.email ?? "?").slice(0, 1).toUpperCase()
  return h.header.class("topbar").children(
    h.a.class("brand").attr("href", "/").children(h.span.class("brand-mark"), h.span("igloo")),
    visiting
      ? h.div.class("row").children(
        h.span.class("visiting").children(`Visiting ${visited?.name ?? "a neighbor"}`),
        h.a.class("btn btn-secondary btn-sm btn-on-dark").attr("href", "/").children("Back home"))
      : h.div.class("switcher").children(
        h.button.class("btn btn-text btn-on-dark").attr("aria-expanded", m.menuOpen ? "true" : "false").on("click", AppMessage.ToggledMenu())
          .children(org ? org.name : "Pick an igloo", " \u25BE"),
        m.menuOpen && PlaceMenu(h, m)
      ),
    h.div.class("here").attr("aria-label", "Who's here").children((m.humans as Rows).map((u) =>
      h.span.key(u.id).class("here-dot", u.isMe && "here-me").attr("title", `${u.name}${u.isMe ? " (you)" : ""}`)
        .attr("style", `--hue:${u.hue}`).children(String(u.name).slice(0, 1).toUpperCase()))),
    h.div.class("topnav user").children(
      h.button.class("avatar").attr("style", `--hue:${userHue(m.auth.userId ?? "")}`).attr("aria-label", "Account").attr("title", m.auth.email ?? "Account")
        .on("click", AppMessage.ToggledUserMenu()).children(initial),
      m.userMenuOpen && h.div.class("menu menu-right").children(
        h.span.class("menu-note").children(m.auth.email ?? ""),
        h.a.class("menu-item").attr("href", "/settings").children("Settings"),
        h.button.class("menu-item").on("click", AppMessage.ClickedSignOut()).children("Sign out")
      )
    )
  )
}

/** Who can read a memory, in plain words. private = only the pet that wrote it. */
export const SCOPE_LABELS: ReadonlyArray<readonly [string, string]> = [
  ["private", "Only this pet"],
  ["owner", "You and your agents"],
  ["org", "Everyone in this igloo"],
]
export const ScopePicker = (h: any, id: string, scope: string, onPick: (id: string, scope: string) => unknown) =>
  h.select.class("select select-sm").attr("aria-label", "Who can see this memory").value(scope)
    .on("change", ({ value }: { value: string }) => onPick(id, value))
    .children(SCOPE_LABELS.map(([v, label]) => h.option.key(v).attr("value", v).children(label)))
