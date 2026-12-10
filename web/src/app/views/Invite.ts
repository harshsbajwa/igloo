import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { type H } from "./common.ts"

export const inviteView = (h: H, m: AppModel, token: string) =>
  h.main.class("center").children(
    h.section.class("card card-narrow").children(
      h.h1("Join this igloo"),
      h.button.class("btn btn-primary btn-wide").disabled(m.busy)
        .on("click", AppMessage.ClickedAcceptInvite({ token })).children(m.busy ? "Joining…" : "Join"),
      m.error !== null && h.p.class("error").children(m.error),
      h.a.class("link").attr("href", "/").children("Not now")
    )
  )
