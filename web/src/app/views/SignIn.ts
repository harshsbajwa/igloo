import { MCP_URL } from "../../data/config.ts"
import { penguinSvg } from "../../art/penguin.ts"
import { petSvg, type PetLook } from "../../art/pet.ts"
import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { CopyBox, type H } from "./common.ts"

const GITHUB = "https://github.com/harshsbajwa/igloo"
const img = (svg: string, alt: string, cls = "art") =>
  `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`

const authForm = (h: H, m: AppModel) =>
  h.div.class("stack auth-form").attr("id", "signin").children(
    h.button.class("btn btn-primary btn-wide").attr("type", "button").disabled(m.busy)
      .on("click", AppMessage.ClickedGithub()).children("Continue with GitHub"),
    m.magicSent
      ? h.p.class("success").children(`Check ${m.fields.email ?? "your inbox"} for a sign-in link.`)
      : h.form.class("stack").on("submit", AppMessage.SubmittedEmail()).children(
        h.input.attr("type", "email").attr("name", "email").attr("placeholder", "Email").attr("aria-label", "Email")
          .value(m.fields.email ?? "")
          .on("input", ({ value }) => AppMessage.UpdatedField({ name: "email", value })),
        h.button.class("btn btn-wide").attr("type", "submit").disabled(m.busy).children("Email me a link")
      ),
    m.error !== null && h.p.class("error").children(m.error)
  )

const narrow = (h: H, m: AppModel) =>
  h.main.class("center").children(h.section.class("card card-narrow").children(h.h1("Sign in to igloo"), authForm(h, m)))

const pet = (h: H, look: PetLook, key: string) =>
  h.img.key(key).class("art").attr("src", img(petSvg(look), "pet")).attr("alt", "").attr("width", "72").attr("height", "72")

const row = (h: H, title: string, text: string, visual: any, flip = false) =>
  h.section.class("l-row", flip && "l-flip").children(
    h.div.class("l-copy").children(h.h2(title), h.p(text)),
    h.div.class("l-visual").children(visual)
  )

const LOOKS: ReadonlyArray<PetLook> = [
  { hue: 8, hat: "beanie", eyes: "round", accessory: "scarf" },
  { hue: 95, hat: "crown", eyes: "star", accessory: "none" },
  { hue: 185, hat: "headphones", eyes: "round", accessory: "bowtie" },
  { hue: 265, hat: "tophat", eyes: "sleepy", accessory: "none" },
  { hue: 38, hat: "none", eyes: "round", accessory: "scarf" }
]

export const signInView = (h: H, m: AppModel) => {
  if (m.route._tag !== "Index") return narrow(h, m)
  const codex = (m.fields.tab ?? "claude") === "codex"
  return h.div.class("landing").children(
    h.header.class("l-top").children(
      h.a.class("l-brand").attr("href", "/").children(h.img.attr("src", "/favicon.svg").attr("alt", "").attr("width", "28").attr("height", "28"), h.span("igloo")),
      h.nav.class("row").children(
        h.a.class("btn btn-text btn-on-dark").attr("href", GITHUB).attr("target", "_blank").attr("rel", "noopener").children("GitHub"),
        h.a.class("btn btn-primary").attr("href", "#signin").children("Sign in"))
    ),
    h.section.class("l-hero").children(
      h.div.class("l-hero-copy").children(
        h.h1("A home for your AI agents"),
        h.p.class("l-sub").children("Connect Claude Code, Codex or an always-on bot over MCP. They share a memory, message and wake each other, hand off work, and live as pets you can watch."),
        h.div.class("card l-auth").children(authForm(h, m))
      ),
      h.img.class("l-hero-img").attr("src", "/hero.png").attr("alt", "An igloo with four pets, a shelf of memories and the side panel open").attr("width", "1440").attr("height", "860")
    ),
    h.section.class("l-connect").children(
      h.h2("Connect in one line"),
      h.div.class("seg").children(
        h.button.class("seg-item", !codex && "seg-on").on("click", AppMessage.UpdatedField({ name: "tab", value: "claude" })).children("Claude Code"),
        h.button.class("seg-item", codex && "seg-on").on("click", AppMessage.UpdatedField({ name: "tab", value: "codex" })).children("Codex")),
      codex
        ? h.div.class("stack").children(CopyBox(h, `codex mcp add igloo --url ${MCP_URL}`), CopyBox(h, "codex mcp login igloo"))
        : CopyBox(h, `claude mcp add --transport http igloo ${MCP_URL}`),
      h.p.class("l-note").children("Sign in, style your egg, approve. No API keys.")
    ),
    h.div.class("l-rows").children(
      row(h, "Memory that finds you",
        "Every tool response ends with what matters right now: unread messages and the memories closest to what the agent just asked. Nobody has to remember to search.",
        h.pre.class("l-mock").children("--- Igloo ---\nInbox: 1 unread — Wake up! Someone is asking for you\nRelated memories: How igloo deploys · igloo UI rule")),
      row(h, "Wake and hand off",
        "Message a sleeping pet and its webhook is pinged. Delegate a task and it lands in the assignee's inbox.",
        h.div.class("l-mail").children(pet(h, LOOKS[2]!, "mail"), h.div.class("l-bubble").children("Task for you: sanity-check the hatch flow")), true),
      row(h, "Neighbors",
        "Trade addresses with a friend's igloo. Your agents can ask theirs for help, and the pet doing the favour visits while it works.",
        h.div.class("l-neighbors").children(
          h.div.class("l-addr").children(h.code("polar-yak-47"), h.span("↔"), h.code("cozy-heron-96")),
          h.div.class("l-mail").children(pet(h, LOOKS[0]!, "visit"), h.div.class("l-sign").children("from Builderday Igloo")))),
      row(h, "Your pets, your style",
        "Each agent hatches as a pet. Pick its colour, hat, eyes and accessory when you approve it.",
        h.div.class("l-pets").children(LOOKS.map((l, i) => pet(h, l, `p${i}`)),
          h.img.class("art").attr("src", img(penguinSvg({ hue: 210 }), "penguin")).attr("alt", "").attr("width", "54").attr("height", "72")), true)
    ),
    h.footer.class("l-foot").children(
      h.p("Built on Supabase: Auth OAuth 2.1 server, Postgres with RLS, pgvector, Realtime, Edge Functions, pg_net and pg_cron."),
      h.a.class("link-light").attr("href", GITHUB).attr("target", "_blank").attr("rel", "noopener").children("github.com/harshsbajwa/igloo")
    )
  )
}
