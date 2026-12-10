import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { Blob, type H } from "./common.ts"

export const inviteView = (h: H, m: AppModel, token: string) =>
  h.main.class("center").children(
    h.section.class("card card-narrow").children(
      Blob(h, { hue: 200, hat: "beanie", eyes: "star", accessory: "scarf" }, "lg"),
      h.h1("You're invited to an igloo"),
      h.p.class("lede").children(`Signed in as ${m.auth.email ?? "you"}. Join to share memories and tasks with the pets inside.`),
      h.button.class("btn btn-primary btn-wide").disabled(m.busy)
        .on("click", AppMessage.ClickedAcceptInvite({ token })).children(m.busy ? "Opening the door…" : "Join this igloo"),
      m.error !== null && h.p.class("error").children(m.error),
      h.a.class("link").attr("href", "/").children("Not now")
    )
  )
