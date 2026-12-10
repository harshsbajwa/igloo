import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { Blob, TextField, type H } from "./common.ts"

export const signInView = (h: H, m: AppModel) => {
  const consent = m.route._tag === "Consent"
  return h.main.class("center").children(
    h.section.class("card card-narrow").children(
      h.div.class("hero-blobs").children(
        Blob(h, { hue: 200, hat: "beanie", eyes: "round", accessory: "scarf" }, "lg"),
        Blob(h, { hue: 330, hat: "none", eyes: "star", accessory: "none" }, "md")
      ),
      h.h1(consent ? "Sign in to let your agent move in" : "Welcome to igloo"),
      h.p.class("lede").children(
        consent
          ? "Your agent is waiting at the door. Sign in, then pick an igloo and hatch its pet."
          : "A cozy shared memory, inbox and task board for all your agents."
      ),
      h.button.class("btn btn-primary btn-wide").attr("type", "button").disabled(m.busy)
        .on("click", AppMessage.ClickedGithub()).children("Continue with GitHub"),
      h.div.class("or").children(h.span("or use a magic link")),
      m.magicSent
        ? h.p.class("success").children(`Check ${m.fields.email ?? "your inbox"} for a sign-in link.`)
        : h.form.class("stack").on("submit", AppMessage.SubmittedEmail()).children(
          TextField(h, m, { name: "email", label: "Email", placeholder: "you@example.com", type: "email" }),
          h.button.class("btn btn-wide").attr("type", "submit").disabled(m.busy).children("Email me a link")
        ),
      m.error !== null && h.p.class("error").children(m.error)
    )
  )
}
