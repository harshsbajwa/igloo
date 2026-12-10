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

/** Pet preview, drawn as a small SVG so hats and accessories read as what they are. */
export const petSvg = (a: { hue?: number; hat?: string; eyes?: string; accessory?: string }): string => {
  const hue = a.hue ?? 200
  const body = `hsl(${hue} 62% 66%)`, shade = `hsl(${hue} 55% 54%)`, light = `hsl(${hue} 80% 84%)`
  const ink = "#1d2b3f"
  const eyes =
    a.eyes === "sleepy"
      ? `<path d="M42 67q6 5 12 0M66 67q6 5 12 0" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>`
      : a.eyes === "star"
      ? [48, 72].map((x) => `<path transform="translate(${x} 66)" d="M0-6L1.8-1.9 6.3-1.9 2.6 1 4 5.6 0 2.8-4 5.6-2.6 1-6.3-1.9-1.8-1.9Z" fill="${ink}"/>`).join("")
      : [48, 72].map((x) => `<circle cx="${x}" cy="66" r="5" fill="${ink}"/><circle cx="${x - 1.6}" cy="64.2" r="1.6" fill="#fff"/>`).join("")
  const hats: Record<string, string> = {
    beanie: `<path d="M36 46c0-20 48-20 48 0z" fill="#e86a7a"/><rect x="33" y="42" width="54" height="9" rx="4.5" fill="#f4f1ea"/><circle cx="60" cy="31" r="5.5" fill="#f4f1ea"/>`,
    tophat: `<rect x="44" y="9" width="32" height="30" rx="2" fill="#263248"/><rect x="44" y="31" width="32" height="5" fill="#c9405a"/><ellipse cx="60" cy="40" rx="24" ry="4.5" fill="#263248"/>`,
    crown: `<path d="M41 44V26l9.5 9 9.5-13 9.5 13 9.5-9v18z" fill="#f2c14e" stroke="#d9a32f" stroke-width="1.5" stroke-linejoin="round"/>`,
    headphones: `<path d="M24 70V58c0-26 72-26 72 0v12" stroke="#4a5670" stroke-width="5" fill="none"/><rect x="17" y="62" width="11" height="18" rx="5" fill="#4a5670"/><rect x="92" y="62" width="11" height="18" rx="5" fill="#4a5670"/>`
  }
  const accs: Record<string, string> = {
    scarf: `<path d="M23 86q37 12 74 0v8q-37 12-74 0z" fill="#d94f5c"/><path d="M76 92l6 0 3 18-8 2z" fill="#c4434f"/>`,
    bowtie: `<path d="M60 92l-12-7v14zM60 92l12-7v14z" fill="#3f6fd8"/><circle cx="60" cy="92" r="3" fill="#2f5bc0"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
<ellipse cx="60" cy="108" rx="34" ry="5" fill="rgba(0,0,0,.12)"/>
<path d="M20 86c0-30 18-46 40-46s40 16 40 46c0 14-14 20-40 20s-40-6-40-20z" fill="${body}"/>
<path d="M28 90c4 8 16 12 32 12s28-4 32-12c-4 6-16 9-32 9s-28-3-32-9z" fill="${shade}"/>
<ellipse cx="46" cy="54" rx="9" ry="5" fill="${light}" opacity=".7"/>
${eyes}
<circle cx="40" cy="77" r="4.5" fill="#ff8fa3" opacity=".5"/><circle cx="80" cy="77" r="4.5" fill="#ff8fa3" opacity=".5"/>
<path d="M56 76q4 3 8 0" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>
${accs[a.accessory ?? ""] ?? ""}${hats[a.hat ?? ""] ?? ""}
</svg>`
}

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

export const Choice = (h: H, label: string, key: string, options: ReadonlyArray<string>, current: string) =>
  h.div.class("choice").children(
    h.span.class("field-label").children(label),
    h.div.class("chips").children(options.map((o) =>
      h.button.key(`${key}-${o}`).attr("type", "button").class("chip", o === current && "chip-on")
        .on("click", AppMessage.PickedAppearance({ key, value: o })).children(o)
    ))
  )

export const Hues = (h: H, current: number) =>
  h.div.class("choice").children(
    h.span.class("field-label").children("Color"),
    h.div.class("chips").children([0, 20, 45, 90, 140, 170, 200, 230, 270, 300, 330].map((hue) =>
      h.button.key(`hue-${hue}`).attr("type", "button").attr("aria-label", `hue ${hue}`)
        .class("swatch", Math.abs(current - hue) < 10 && "swatch-on")
        .attr("style", `--hue:${hue}`)
        .on("click", AppMessage.PickedAppearance({ key: "hue", value: String(hue) }))
    ))
  )

export const AppearanceEditor = (h: H, m: AppModel) =>
  h.div.class("editor").children(
    Hues(h, m.appearance.hue),
    Choice(h, "Hat", "hat", HATS, m.appearance.hat),
    Choice(h, "Eyes", "eyes", EYES, m.appearance.eyes),
    Choice(h, "Accessory", "accessory", ACCESSORIES, m.appearance.accessory),
    h.button.class("btn btn-ghost").attr("type", "button").on("click", AppMessage.ClickedShuffleLook()).children("Shuffle look")
  )

export const CopyBox = (h: H, text: string) =>
  h.div.class("copybox").children(
    h.code(text),
    h.button.class("btn btn-small").attr("type", "button").on("click", AppMessage.ClickedCopy({ text })).children("Copy")
  )

export const TopBar = (h: H, m: AppModel) => {
  const orgs = m.orgs as Rows
  const org = orgs.find((o) => o.id === m.orgId)
  return h.header.class("topbar").children(
    h.a.class("brand").attr("href", "/").children(h.span.class("brand-mark"), h.span("igloo")),
    h.div.class("switcher").children(
      h.button.class("btn btn-soft").attr("aria-expanded", m.menuOpen ? "true" : "false").on("click", AppMessage.ToggledMenu())
        .children(org ? org.name : "Pick an igloo"),
      m.menuOpen && h.div.class("menu").children(
        orgs.map((o) =>
          h.button.key(o.id).class("menu-item", o.id === m.orgId && "menu-on")
            .on("click", AppMessage.ClickedSwitchOrg({ id: o.id })).children(o.name)),
        h.form.class("menu-new").on("submit", AppMessage.SubmittedNewIgloo()).children(
          h.input.attr("placeholder", "New igloo name").attr("aria-label", "New igloo name")
            .value(field(m, "newIgloo")).on("input", ({ value }) => AppMessage.UpdatedField({ name: "newIgloo", value })),
          h.button.class("btn btn-small").attr("type", "submit").children("Create")
        )
      )
    ),
    h.div.class("here").attr("aria-label", "Who's here").children((m.humans as Rows).map((u) =>
      h.span.key(u.id).class("here-dot", u.isMe && "here-me").attr("title", `${u.name}${u.isMe ? " (you)" : ""}`)
        .attr("style", `--hue:${u.hue}`).children(String(u.name).slice(0, 1).toUpperCase()))),
    h.nav.class("topnav").children(
      h.a.class("btn btn-soft").attr("href", "/settings").children("Settings"),
      h.button.class("btn btn-soft").on("click", AppMessage.ClickedSignOut()).children(m.auth.email ?? "Sign out")
    )
  )
}
