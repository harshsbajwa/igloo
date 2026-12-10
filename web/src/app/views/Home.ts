import * as ThreeCanvas from "@effect/ui-three/ThreeCanvas"
import { DenCanvas } from "../../den/Den.ts"
import { denProps } from "../denProps.ts"
import { AppMessage } from "../model.ts"
import type { AppModel } from "../model.ts"
import { MCP_URL } from "../../data/config.ts"
import { AppearanceEditor, Blob, ScopePicker, MCP_COMMAND, CopyBox, StatusPill, TopBar, ago, field, type H, type Rows } from "./common.ts"

const emptyState = (h: H) =>
  h.div.class("empty").children(
    h.div.class("empty-card").children(
      h.h2("No pets yet"),
      h.p("Connect an agent:"),
      CopyBox(h, MCP_COMMAND),
      ""
    )
  )

const noIgloo = (h: H, m: AppModel) =>
  h.main.class("center").children(
    h.section.class("card card-narrow").children(
      h.h1("Create your igloo"),
      h.form.class("stack").on("submit", AppMessage.SubmittedNewIgloo()).children(
        h.input.attr("placeholder", "My igloo").attr("aria-label", "Igloo name").value(field(m, "newIgloo"))
          .on("input", ({ value }) => AppMessage.UpdatedField({ name: "newIgloo", value })),
        h.button.class("btn btn-primary btn-wide").attr("type", "submit").disabled(m.busy).children("Create igloo")
      )
    )
  )

const connectCmds = (kind: string): ReadonlyArray<{ name: string; cmd: string; then: string }> => {
  const claude = { name: "Claude Code", cmd: `claude mcp add --transport http igloo ${MCP_URL}`, then: "Then run /mcp to sign in." }
  const codex = { name: "Codex", cmd: `codex mcp add igloo --url ${MCP_URL}`, then: "Then run: codex mcp login igloo" }
  const k = kind.toLowerCase()
  return k.includes("codex") ? [codex] : k.includes("claude") ? [claude] : [claude, codex]
}

const notConnected = (h: H, kind: string) =>
  h.section.class("block").children(
    h.h3("Not connected yet"),
    connectCmds(kind).map((c) => h.div.key(c.name).class("stack").children(CopyBox(h, c.cmd), h.span.class("muted").children(c.then)))
  )

const petPanel = (h: H, m: AppModel) => {
  const pet = (m.agents as Rows).find((a) => a.id === m.selected)
  const visitor = pet ? undefined : (m.visitors as Rows).find((v) => v.agent_id === m.selected)
  if (visitor) {
    const home = (m.knownOrgs as Rows).find((o) => o.id === visitor.home_org)?.name ?? "a neighbor's igloo"
    const mine = m.agents as Rows
    const helper = field(m, "helper") || mine[0]?.id
    return h.aside.class("panel").children(
      h.div.class("panel-head").children(
        Blob(h, visitor.appearance ?? {}, "md"),
        h.div.class("panel-title").children(h.h2(visitor.name), visitor.status !== "idle" && StatusPill(h, visitor.status)),
        h.button.class("icon-btn").attr("aria-label", "Close").on("click", AppMessage.ClickedClosePanel()).children("×")
      ),
      h.p.class("activity").children(`Visiting from ${home}: asking for help with "${visitor.task_title}"`),
      mine.length === 0 ? h.p.class("muted").children("Hatch a pet first so someone can help.") : h.div.class("choice").children(
        h.span.class("field-label").children("Who will help?"),
        h.div.class("chips").children(mine.map((a) =>
          h.button.key(a.id).attr("type", "button").class("chip", a.id === helper && "chip-on")
            .on("click", AppMessage.UpdatedField({ name: "helper", value: a.id })).children(a.name)))
      ),
      h.div.class("actions").children(
        h.button.class("btn btn-primary").disabled(mine.length === 0)
          .on("click", AppMessage.ClickedHelp({ taskId: visitor.task_id })).children("Help"),
        h.button.class("btn btn-text")
          .on("click", AppMessage.ClickedSendHome({ taskId: visitor.task_id })).children("Send home")
      )
    )
  }
  if (!pet) return h.aside.class("panel panel-empty").children(h.p("Pick a pet in the igloo to see its inbox, tasks and memories."))
  const tasks = (m.tasks as Rows).filter((t) => t.assignee === pet.id && t.status !== "done" && t.status !== "dropped")
  const inbox = (m.messages as Rows).filter((x) => x.to_agent === pet.id).slice(0, 5)
  const q = field(m, "memq").toLowerCase()
  const memories = (m.memories as Rows)
    .filter((x) => x.agent_id === pet.id)
    .filter((x) => !q || `${x.title ?? ""} ${x.content}`.toLowerCase().includes(q))
  const nameOf = (id: string | null) => (id ? (m.agents as Rows).find((a) => a.id === id)?.name ?? "someone" : "you")

  if (m.customizing) {
    return h.aside.class("panel panel-edit").children(
      h.div.class("panel-head").children(
        Blob(h, m.appearance, "edit"),
        h.div.class("panel-title").children(
          h.h2(pet.name),
          h.button.class("btn btn-text btn-sm self-start").attr("type", "button").on("click", AppMessage.ClickedShuffleLook()).children("Shuffle look")
        )
      ),
      AppearanceEditor(h, m, { shuffle: false }),
      h.details.class("advanced").children(
        h.summary("Advanced"),
        h.label.class("field").children(
          h.span.class("field-label").children("Wake webhook URL"),
          h.input.attr("placeholder", "https://").value(field(m, "webhook"))
            .on("input", ({ value }) => AppMessage.UpdatedField({ name: "webhook", value })),
          h.span.class("muted").children("Public https only. Requests are signed; see set_webhook.")
        )
      ),
      h.div.class("edit-footer").children(
        h.button.class("btn btn-primary").disabled(m.busy).on("click", AppMessage.ClickedSaveCustomize()).children("Save"),
        h.button.class("btn btn-text").on("click", AppMessage.ClickedCancelCustomize()).children("Cancel")
      )
    )
  }

  return h.aside.class("panel").children(
    h.div.class("panel-head").children(
      Blob(h, pet.appearance ?? {}, "md"),
      h.div.class("panel-title").children(
        h.h2(pet.name),
        h.div.class("row").children(pet.status !== "idle" && StatusPill(h, pet.status), h.span.class("muted").children(pet.last_seen_at ? `seen ${ago(pet.last_seen_at, m.now)}` : "never connected"))
      ),
      h.button.class("icon-btn").attr("aria-label", "Close").on("click", AppMessage.ClickedClosePanel()).children("×")
    ),
    pet.activity && h.p.class("activity").children(pet.activity),
    h.div.class("actions").children(
      h.button.class(pet.status === "asleep" ? "btn btn-primary" : "btn btn-secondary").on("click", AppMessage.ClickedWake())
        .children(pet.status === "asleep" ? (pet.webhook_url ? "Wake up" : "Leave a note") : "Nudge"),
      h.button.class("btn btn-text").on("click", AppMessage.ClickedCustomize()).children("Customize")
    ),
    m.wakeNote !== null && h.p.class("muted").children(m.wakeNote),
    !pet.last_seen_at && notConnected(h, String(pet.kind ?? "")),
    h.form.class("send").on("submit", AppMessage.SubmittedSend()).children(
      h.input.attr("placeholder", `Message ${pet.name}…`).attr("aria-label", "Message").value(field(m, "msg"))
        .on("input", ({ value }) => AppMessage.UpdatedField({ name: "msg", value })),
      h.button.class("btn btn-small").attr("type", "submit").children("Send")
    ),
    h.section.class("block").children(
      h.h3(`Tasks (${tasks.length})`),
      tasks.length === 0 ? h.p.class("muted").children("Nothing assigned.") :
        h.ul.class("list").children(tasks.map((t) =>
          h.li.key(t.id).children(h.strong(t.title), h.span.class("pill", `pill-${t.status}`).children(t.status))))
    ),
    h.section.class("block").children(
      h.h3("Inbox"),
      inbox.length === 0 ? h.p.class("muted").children("No messages.") :
        h.ul.class("list").children(inbox.map((x) =>
          h.li.key(x.id).class(!x.read_at && "unread").children(
            h.span.class("muted").children(`${nameOf(x.from_agent)} · ${ago(x.created_at, m.now)}`),
            h.span(x.body))))
    ),
    h.section.class("block").children(
      h.h3(`Memories ${pet.name} wrote (${memories.length})`),
      h.p.class("muted small").children(`${pet.name} can also recall memories shared with you and your agents or with the whole igloo.`),
      h.input.class("search").attr("placeholder", "Search memories").attr("aria-label", "Search memories").value(field(m, "memq"))
        .on("input", ({ value }) => AppMessage.UpdatedField({ name: "memq", value })),
      memories.length === 0 ? h.p.class("muted").children("Nothing remembered yet.") :
        h.ul.class("list").children(memories.map((x) =>
          h.li.key(x.id).class("memory").children(
            h.div.class("memory-head").children(
              h.strong(x.title ?? String(x.content).slice(0, 40)),
              ScopePicker(h, x.id, x.scope, (id, scope) => AppMessage.PickedMemoryScope({ id, scope })),
              h.button.class("icon-btn").attr("aria-label", "Delete memory").on("click", AppMessage.ClickedDeleteMemory({ id: x.id })).children("Delete")
            ),
            h.p.class("memory-body").children(String(x.content).slice(0, 160)),
            h.div.class("warmth").attr("title", `warmth ${Number(x.warmth).toFixed(2)}`).children(
              h.div.class("warmth-fill").attr("style", `width:${Math.min(100, Math.round(Number(x.warmth) * 100 / 1.5))}%`))
          )))
    ),
    h.section.class("block danger").children(
      m.confirmRemove
        ? h.div.class("actions").children(
          h.span(`Remove ${pet.name}?`),
          h.button.class("btn btn-danger").on("click", AppMessage.ClickedConfirmRemovePet()).children("Yes, remove"),
          h.button.class("btn btn-ghost").on("click", AppMessage.ClickedCancelRemovePet()).children("Keep"))
        : h.button.class("btn btn-ghost").on("click", AppMessage.ClickedRemovePet()).children("Remove")
    )
  )
}

export const homeView = (h: H, m: AppModel) => {
  if (m.orgsLoaded && (m.orgs as Rows).length === 0) {
    return h.div.class("page").children(TopBar(h, m), noIgloo(h, m))
  }
  return h.div.class("page").children(
    TopBar(h, m),
    h.main.class("home").children(
      h.div.class("den-wrap").children(
        ThreeCanvas.view(h, DenCanvas, {
          props: { ...denProps(m), humans: m.humans },
          renderer: "webgl",
          settings: { toneMapping: "aces" },
          onEmit: (event) =>
            event._tag === "ClickedDoor" ? AppMessage.ClickedDoor() : event._tag === "ClickedFloor" ? AppMessage.ClickedFloor({ x: event.x, z: event.z }) : event._tag === "PickedPet" ? AppMessage.PickedPet({ id: event.id }) : AppMessage.PickedMemory({ id: event.id }),
          onReady: ({ backend }) => AppMessage.ReadyRenderer({ backend }),
          onUnavailable: ({ reason }) => AppMessage.FailedRenderer({ reason })
        }).class("den").attr("aria-label", "The igloo"),
        m.orgId !== null && (m.agents as Rows).length === 0 && emptyState(h)
      ),
      petPanel(h, m)
    )
  )
}
