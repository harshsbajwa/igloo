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

/** A cute CSS blob that previews a genome. */
export const Blob = (h: H, a: { hue?: number; hat?: string; eyes?: string; accessory?: string }, size = "md") => {
  const hue = a.hue ?? 200
  return h.div.class("blob", `blob-${size}`).attr("style", `--hue:${hue}`).children(
    a.hat && a.hat !== "none" && h.span.class("blob-hat", `hat-${a.hat}`),
    h.div.class("blob-body").children(
      h.span.class("blob-eyes", `eyes-${a.eyes ?? "round"}`).children(h.i, h.i),
      h.span.class("blob-cheek")
    ),
    a.accessory && a.accessory !== "none" && h.span.class("blob-acc", `acc-${a.accessory}`)
  )
}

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
        .children(org ? org.name : "Pick an igloo", " ▾"),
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
      h.a.class("btn btn-soft").attr("href", "/settings").children("Members & memories"),
      h.button.class("btn btn-soft").on("click", AppMessage.ClickedSignOut()).children(m.auth.email ?? "Sign out")
    )
  )
}
