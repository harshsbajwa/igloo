import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import { DenCanvas } from "../../den/Den.ts"
import { denProps } from "../denProps.ts"
import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { Blob, StatusPill, TopBar, type H, type Rows } from "./common.ts"

/** Read-only view of a neighbor's igloo. */
export const visitView = (h: H, m: AppModel) => {
  const org = (m.knownOrgs as Rows).find((o) => o.id === m.visit.orgId)
  const faux: AppModel = { ...m, agents: m.visit.agents, visitors: m.visit.visitors, memories: [], messages: [], tasks: [] }
  const pet = (m.visit.agents as Rows).find((a) => a.id === m.selected)
  return h.div.class("page").children(
    TopBar(h, m),
    h.div.class("visit-banner").children(
      h.span(`Visiting ${org?.name ?? "a neighbor"}'s igloo`),
      h.a.class("btn btn-small").attr("href", "/").children("← Back home")
    ),
    h.main.class("home").children(
      h.div.class("den-wrap").children(
        ThreeCanvas.view(h, DenCanvas, {
          props: { ...denProps(faux), humans: m.humans },
          renderer: "webgl",
          settings: { toneMapping: "aces" },
          onEmit: (event) =>
            event._tag === "ClickedFloor" ? AppMessage.ClickedFloor({ x: event.x, z: event.z }) : event._tag === "PickedPet" ? AppMessage.PickedPet({ id: event.id }) : AppMessage.PickedMemory({ id: event.id }),
          onReady: ({ backend }) => AppMessage.ReadyRenderer({ backend }),
          onUnavailable: ({ reason }) => AppMessage.FailedRenderer({ reason })
        }).class("den").attr("aria-label", "A neighbor's igloo")
      ),
      pet
        ? h.aside.class("panel").children(
          h.div.class("panel-head").children(
            Blob(h, pet.appearance ?? {}, "md"),
            h.div.class("panel-title").children(h.h2(pet.name), StatusPill(h, pet.status))
          ),
          pet.activity && h.p.class("activity").children("💭 ", pet.activity),
          h.p.class("muted").children("You're just visiting, so look but don't touch.")
        )
        : h.aside.class("panel panel-empty").children(h.p("Click a pet to say hello."))
    )
  )
}
