import { Effect, Queue, Stream } from "effect"
import type { RealtimeChannel } from "@supabase/supabase-js"
import { supabase } from "./supabase.ts"

export interface Human { id: string; name: string; hue: number; x: number; z: number; isMe: boolean; guest: boolean }

const hashHue = (id: string) => {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0) % 360
}

let chan: RealtimeChannel | null = null
let self: Human | null = null
const state = new Map<string, Human>()
const list = () => [...state.values()]
const meta = (h: Human) => ({ name: h.name, hue: h.hue, x: h.x, z: h.z, guest: h.guest })

/** Live humans in one igloo via Realtime presence + broadcast (no tables). Topic is `room:<org>` so it can't clash with the postgres_changes channel. */
export const humansStream = (org: string, me: { id: string; name: string; guest: boolean }): Stream.Stream<ReadonlyArray<Human>> =>
  Stream.callback<ReadonlyArray<Human>>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        state.clear()
        const mine: Human = { id: me.id, name: me.name, hue: hashHue(me.id), x: 5.2, z: (Math.random() - 0.5) * 1.6, isMe: true, guest: me.guest }
        self = mine
        state.set(me.id, mine)
        const emit = () => Queue.offerUnsafe(queue, list())
        // supabase.channel() returns an existing channel for the same topic. A restarted subscription can run
        // before the previous release finished removing it, and adding listeners after subscribe() throws.
        // Drop any stale channel for this topic synchronously so we always get a fresh one.
        const topic = `realtime:room:${org}`
        const rt = supabase.realtime as unknown as { channels: Array<RealtimeChannel> }
        for (const stale of rt.channels.filter((c) => c.topic === topic)) {
          rt.channels = rt.channels.filter((c) => c !== stale)
          void stale.unsubscribe()
        }
        const ch = supabase.channel(`room:${org}`, { config: { presence: { key: me.id } } })
        const rebuild = () => {
          const ps = ch.presenceState() as Record<string, Array<Record<string, any>>>
          const next = new Map<string, Human>()
          for (const [id, metas] of Object.entries(ps)) {
            const p = metas[metas.length - 1]
            if (!p) continue
            next.set(id, id === me.id && self ? self : { id, name: String(p.name ?? "guest"), hue: Number(p.hue ?? hashHue(id)), x: Number(p.x ?? 5), z: Number(p.z ?? 0), isMe: false, guest: !!p.guest })
          }
          if (!next.has(me.id)) next.set(me.id, self!)
          state.clear(); next.forEach((v, k) => state.set(k, v))
          emit()
        }
        ch.on("presence", { event: "sync" }, rebuild)
          .on("presence", { event: "join" }, rebuild)
          .on("presence", { event: "leave" }, rebuild)
          .on("broadcast", { event: "move" }, ({ payload }) => {
            const p = payload as { id: string; x: number; z: number }
            const h = state.get(p.id)
            if (h && !h.isMe) { state.set(p.id, { ...h, x: p.x, z: p.z }); emit() }
          })
          .subscribe((status) => {
            if (status === "SUBSCRIBED") void ch.track(meta(mine))
          })
        chan = ch
        emit()
        return ch
      }),
      (ch) => Effect.promise(async () => {
        if (chan === ch) { chan = null; self = null }
        await ch.untrack()
        await supabase.removeChannel(ch)
      })
    )
  )

/** Optimistically move me, then tell everyone. Returns the new list. */
export const moveTo = (x: number, z: number): ReadonlyArray<Human> => {
  if (!chan || !self) return list()
  self = { ...self, x, z }
  state.set(self.id, self)
  void chan.track(meta(self))
  void chan.send({ type: "broadcast", event: "move", payload: { id: self.id, x, z } })
  return list()
}
