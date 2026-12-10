import { Effect, Queue, Stream } from "effect"
import { supabase } from "./supabase.ts"

export interface Change { readonly table: string; readonly event: string; readonly row: unknown; readonly old: unknown }
export interface AuthState { readonly userId: string | null; readonly email: string | null; readonly name: string | null }

export const TABLES = ["agents", "messages", "tasks", "memories"] as const

/** Realtime postgres_changes for one igloo, as a Stream of changes. */
export const changesStream = (org: string): Stream.Stream<Change> =>
  Stream.callback<Change>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let ch = supabase.channel(`igloo:${org}`)
        for (const table of TABLES) {
          ch = ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `org_id=eq.${org}` }, (p) => {
            Queue.offerUnsafe(queue, { table, event: p.eventType, row: p.new, old: p.old })
          })
        }
        for (const col of ["from_org", "to_org"]) {
          ch = ch.on("postgres_changes", { event: "*", schema: "public", table: "neighbors", filter: `${col}=eq.${org}` }, (p) => {
            Queue.offerUnsafe(queue, { table: "neighbors", event: p.eventType, row: p.new, old: p.old })
          })
        }
        ch.subscribe()
        return ch
      }),
      (ch) => Effect.promise(() => supabase.removeChannel(ch))
    )
  )

export const authStream: Stream.Stream<AuthState> =
  Stream.callback<AuthState>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => supabase.auth.onAuthStateChange((_e, s) => {
        const md = (s?.user.user_metadata ?? {}) as Record<string, unknown>
        const name = (md.user_name ?? md.preferred_username ?? s?.user.email?.split("@")[0] ?? null) as string | null
        Queue.offerUnsafe(queue, { userId: s?.user.id ?? null, email: s?.user.email ?? null, name })
      }).data.subscription),
      (sub) => Effect.sync(() => sub.unsubscribe())
    )
  )
