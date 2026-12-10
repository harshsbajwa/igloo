import type { DenProps } from "../den/schema.ts"
import type { AppModel } from "./model.ts"

type Rows = ReadonlyArray<any>
const BUBBLE_MS = 25_000
const HANDOFF_MS = 20_000

/** Map live igloo rows to the den scene's props. */
export const denProps = (m: AppModel): DenProps => {
  const agents = m.agents as Rows
  const unread = new Map<string, number>()
  for (const x of m.messages as Rows) {
    if (x.to_agent && !x.read_at && x.kind !== "wake") unread.set(x.to_agent, (unread.get(x.to_agent) ?? 0) + 1)
  }
  const now = m.now || Date.now()
  const recent = (iso: string, ms: number) => now - new Date(iso).getTime() < ms
  return {
    pets: [...agents, ...(m.visitors as Rows).filter((v) => !agents.some((a) => a.id === v.agent_id)).map((v) => ({
      id: v.agent_id, name: v.name, status: v.status, activity: v.activity, appearance: v.appearance,
      visitor: { fromIgloo: (m.knownOrgs as Rows).find((o) => o.id === v.home_org)?.name ?? "a neighbor", taskTitle: v.task_title }
    }))].map((a) => ({
      id: a.id, name: a.name,
      status: ["asleep", "idle", "working", "blocked"].includes(a.status) ? a.status : "idle",
      activity: a.activity ?? null,
      appearance: a.appearance ?? {},
      unread: unread.get(a.id) ?? 0,
      ...(a.visitor ? { visitor: a.visitor } : {})
    })),
    memories: (m.memories as Rows).slice(0, 24).map((x) => ({
      id: x.id, title: x.title ?? String(x.content).slice(0, 40), warmth: Number(x.warmth ?? 1), scope: x.scope
    })),
    bubbles: (m.messages as Rows)
      .filter((x) => x.kind === "chat" && recent(x.created_at, BUBBLE_MS) && (x.from_agent || x.to_agent))
      .slice(0, 6)
      .map((x) => ({ id: x.id, agentId: x.from_agent ?? x.to_agent, text: String(x.body).slice(0, 90), kind: x.from_agent ? "say" : "hear" })),
    handoffs: (m.tasks as Rows)
      .filter((t) => t.assignee && t.created_by_agent && t.created_by_agent !== t.assignee && recent(t.created_at, HANDOFF_MS))
      .slice(0, 3)
      .map((t) => ({ id: t.id, from: t.created_by_agent, to: t.assignee, title: t.title })),
    selected: m.selected
  }
}
