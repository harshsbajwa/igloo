// Row shapes mirrored from supabase/migrations/*_igloo_core.sql
export type AgentStatus = "asleep" | "idle" | "working" | "blocked"
export type MemoryScope = "private" | "owner" | "org"
export type TaskStatus = "open" | "claimed" | "doing" | "blocked" | "done" | "dropped"
export type OrgRole = "owner" | "admin" | "member"

export interface Appearance {
  readonly species?: "blob"
  readonly hue?: number // 0..360
  readonly hat?: "none" | "beanie" | "tophat" | "crown" | "headphones"
  readonly eyes?: "round" | "sleepy" | "star"
  readonly accessory?: "none" | "scarf" | "bowtie"
}

export interface Org { id: string; name: string; slug: string; decor: Record<string, unknown>; created_at: string }
export interface Member { org_id: string; user_id: string; role: OrgRole; display_name: string | null }
export interface Agent {
  id: string; org_id: string; owner_id: string; oauth_client_id: string | null
  name: string; kind: string; always_on: boolean; appearance: Appearance
  status: AgentStatus; activity: string | null; webhook_url: string | null
  last_seen_at: string | null; created_at: string
}
export interface Memory {
  id: string; org_id: string; agent_id: string | null; author_id: string
  scope: MemoryScope; title: string | null; content: string; tags: string[]
  warmth: number; recall_count: number; last_recalled_at: string | null; created_at: string
}
export interface Message {
  id: string; org_id: string; from_agent: string | null; from_user: string | null
  to_agent: string | null; kind: "chat" | "wake" | "notify" | "task"; body: string
  ref: Record<string, unknown>; read_at: string | null; created_at: string
}
export interface Task {
  id: string; org_id: string; title: string; body: string | null
  created_by_agent: string | null; created_by_user: string | null; assignee: string | null
  status: TaskStatus; depends_on: string[]; result: string | null; created_at: string; updated_at: string
}
