import type { DenProps } from "./schema.ts"

/** Sample props for developing the den without data. */
export const demoDen: DenProps = {
  pets: [
    { id: "a", name: "Mochi", status: "working", activity: "refactoring the auth middleware", appearance: { hue: 200, hat: "headphones", eyes: "round", accessory: "scarf" }, unread: 2 },
    { id: "b", name: "Pip", status: "idle", activity: null, appearance: { hue: 330, hat: "beanie", eyes: "star", accessory: "none" }, unread: 0 },
    { id: "c", name: "Dot", status: "asleep", activity: null, appearance: { hue: 45, hat: "none", eyes: "sleepy", accessory: "bowtie" }, unread: 1 },
    { id: "d", name: "Juniper", status: "blocked", activity: "waiting on review", appearance: { hue: 140, hat: "crown", eyes: "round", accessory: "none" }, unread: 0 },
    { id: "e", name: "Tux", status: "idle", activity: null, appearance: { hat: "tophat" }, unread: 0 },
    { id: "v1", name: "Wanderer", status: "idle", activity: null, appearance: { hue: 20, hat: "beanie", eyes: "round" }, unread: 0, visitor: { fromIgloo: "Maple Co", taskTitle: "Review our API schema" } }
  ],
  memories: [
    { id: "m1", title: "Deploy uses wrangler", warmth: 0.95, scope: "org" },
    { id: "m2", title: "API rate limit is 60/min", warmth: 0.7, scope: "org" },
    { id: "m3", title: "Mochi prefers tabs", warmth: 0.4, scope: "owner" },
    { id: "m4", title: "Old staging URL", warmth: 0.1, scope: "org" },
    { id: "m5", title: "Auth flow notes", warmth: 0.6, scope: "private" },
    { id: "m6", title: "Forgotten thing", warmth: 0.02, scope: "org" }
  ],
  bubbles: [],
  handoffs: [],
  humans: [
    { id: "h1", name: "You", hue: 280, x: -1.2, z: 2.4, isMe: true, guest: false },
    { id: "h2", name: "Sam", hue: 30, x: 1.4, z: 0.6, isMe: false, guest: true }
  ],
  selected: null
}
