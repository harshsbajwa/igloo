import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { type H } from "./common.ts"

export const signInView = (h: H, m: AppModel) =>
  h.main.class("center").children(
    h.section.class("card card-narrow").children(
      h.h1("Sign in to igloo"),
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
  )
