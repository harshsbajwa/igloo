import * as FrameLoop from "@effect/ui-three/FrameLoop"
import { ThreeRenderer } from "@effect/ui-three/ThreeRenderer"
import { Effect, Schema } from "effect"
import * as THREE from "three"
import { PALETTE } from "./palette.ts"
import type { DenBubble, DenHandoff, DenHuman, DenPet } from "./schema.ts"
import {
  bubbleTexture,
  dropTexture,
  gearTexture,
  hash,
  letterTexture,
  makeSprite,
  nameTagTexture,
  signTexture,
  rand01,
  truncate,
  zTexture
} from "./sprites.ts"

/** Walkable floor: a disc, minus the shelf area at the back, minus obstacles. */
const FLOOR_R = 4.7
const BACK_Z = -3.3
export const OBSTACLES: ReadonlyArray<readonly [number, number, number]> = [
  [3.7, 2.4, 0.95] // fire
]

const constrain = (p: THREE.Vector3) => {
  const r = Math.hypot(p.x, p.z)
  if (r > FLOOR_R) {
    p.x *= FLOOR_R / r
    p.z *= FLOOR_R / r
  }
  if (p.z < BACK_Z) p.z = BACK_Z
  for (const [ox, oz, or] of OBSTACLES) {
    const dx = p.x - ox
    const dz = p.z - oz
    const d = Math.hypot(dx, dz)
    if (d < or + 0.35) {
      const k = (or + 0.35) / (d || 0.001)
      p.x = ox + dx * k
      p.z = oz + dz * k
    }
  }
}

const lerpAngle = (a: number, b: number, t: number) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI
  if (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}


export interface Pose { y: number; sx: number; sy: number; rz: number; jx: number; jz: number }

/** Status -> body animation. `t` is seconds (with the pet's phase); `walking` only matters for idle. */
export const petPose = (status: DenPet["status"], t: number, walking = false, noise: () => number = Math.random): Pose => {
  const p: Pose = { y: 0, sx: 1, sy: 1, rz: 0, jx: 0, jz: 0 }
  switch (status) {
    case "asleep": {
      const b = Math.sin(t * 1.1)
      p.sx = 1.12 + b * 0.025
      p.sy = 0.72 - b * 0.04
      p.rz = 0.22
      break
    }
    case "working": {
      const s = Math.sin(t * 9)
      p.y = Math.abs(s) * 0.3
      p.sy = 1 + (s > 0 ? 0.05 : -0.1) * Math.abs(s)
      p.sx = 1 / Math.sqrt(p.sy)
      break
    }
    case "blocked":
      p.jx = (noise() - 0.5) * 0.07
      p.jz = (noise() - 0.5) * 0.07
      p.y = noise() * 0.02
      p.sy = 0.94
      p.sx = 1.04
      break
    default: {
      const b = Math.sin(t * 2.2)
      p.sy = 1 + b * 0.03
      p.sx = 1 - b * 0.02
      if (walking) {
        p.y = Math.abs(Math.sin(t * 7)) * 0.08
        p.rz = Math.sin(t * 7) * 0.1
      }
    }
  }
  return p
}

// ---- spawn slots and hatching
const GOLDEN = 2.39996323
let spawnCounter = 0
const knownIds = new Set<string>()
let firstSetupAt = -1
/** Pets that mount within this window of the first pet count as "present on first load". */
const INITIAL_WINDOW_MS = 2500
const HATCH_WOBBLE = 1.5
const HATCH_POP = 0.75

const easeOutBack = (x: number) => {
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}

const makeEgg = (hue: number) => {
  const g = new THREE.IcosahedronGeometry(0.5, 1).toNonIndexed()
  const pos = g.attributes.position as THREE.BufferAttribute
  const cols = new Float32Array(pos.count * 3)
  const base = new THREE.Color("#fff3df")
  const speck = new THREE.Color().setHSL(hue / 360, 0.65, 0.55)
  for (let i = 0; i < pos.count; i += 3) {
    const c = rand01(`egg${hue}`, i) < 0.28 ? speck : base
    for (let k = 0; k < 3; k++) {
      cols[(i + k) * 3] = c.r
      cols[(i + k) * 3 + 1] = c.g
      cols[(i + k) * 3 + 2] = c.b
    }
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3))
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6 }))
  m.scale.set(0.9, 1.2, 0.9)
  m.position.y = 0.6
  m.raycast = () => {}
  return m
}

export const DOOR = new THREE.Vector3(6.15, 0, -1.0)
export const OUTSIDE = new THREE.Vector3(8.6, 0, -1.5)
const GUEST_SPOT = new THREE.Vector3(1.9, 0, 1.3)

const BUBBLE_MS = 5000

/** Everything a pet does over time: wander, sleep, bounce, jitter, and its floating sprites. */
export const PetLife = FrameLoop.step(
  "PetLife",
  { args: { pet: Schema.Any, bubbles: Schema.Any, leaving: Schema.Any, showName: Schema.Any } },
  (node: THREE.Group, args) =>
    Effect.sync(() => {
      const first = args().pet as DenPet
      const id = first.id
      const phase = rand01(id, 1) * 10
      const body = node.getObjectByName("body") as THREE.Object3D
      const now = performance.now()
      if (firstSetupAt < 0) firstSetupAt = now
      const hatching = !first.visitor && !knownIds.has(id) && now - firstSetupAt > INITIAL_WINDOW_MS
      knownIds.add(id)
      const isGuest = !!first.visitor
      const slot = isGuest ? 0 : spawnCounter++
      const spawn = slot * GOLDEN + rand01(id, 2) * 0.4
      const spawnR = Math.min(3.9, 1.2 + 0.85 * Math.sqrt(slot + 1))
      if (isGuest) node.position.copy(OUTSIDE).add(new THREE.Vector3(rand01(id, 7) * 0.8, 0, rand01(id, 8) * 0.8 - 0.4))
      else {
        node.position.set(Math.cos(spawn) * spawnR, 0, Math.sin(spawn) * spawnR)
        constrain(node.position)
      }
      let heading = rand01(id, 4) * Math.PI * 2 - Math.PI
      let target: THREE.Vector3 | null = null
      let wait = rand01(id, 5) * 2
      let lastStatus = first.status

      // floating sprites
      const nameTag = makeSprite(nameTagTexture(first.name), 1.3, 0.325)
      nameTag.position.set(0, 1.45, 0)
      let nameKey = first.name
      const mail = makeSprite(letterTexture(1), 0.5, 0.3)
      mail.position.set(0.62, 1.2, 0.1)
      let mailCount = 1
      const gear = makeSprite(gearTexture(), 0.42, 0.42)
      gear.position.set(-0.55, 1.35, 0)
      const drop = makeSprite(dropTexture(), 0.22, 0.22)
      const zs = [0, 1, 2].map(() => makeSprite(zTexture(), 0.3, 0.3))
      const bubble = makeSprite(bubbleTexture("chat", "", false), 2.3, 0.72)
      bubble.position.set(0, 2.35, 0)
      const cloud = makeSprite(bubbleTexture("thought", "", true), 2.3, 0.72)
      cloud.position.set(0, 2.35, 0)
      let cloudKey = ""
      node.add(nameTag, mail, gear, drop, bubble, cloud, ...zs)

      // guest state
      const sign = makeSprite(signTexture(first.visitor ? `from ${first.visitor.fromIgloo}` : ""), 1.5, 0.3)
      sign.position.set(0, 1.78, 0)
      sign.visible = isGuest
      node.add(sign)
      const spot = GUEST_SPOT.clone().add(new THREE.Vector3(rand01(id, 9) * 1.0 - 0.5, 0, rand01(id, 10) * 0.8 - 0.4))
      let path: Array<THREE.Vector3> = isGuest ? [DOOR.clone(), spot] : []
      let guestArrived = false
      let wasLeaving = false
      let leaveAt = 0
      let gone = false
      const hostWorking = () => {
        if (!node.parent) return false
        for (const c of node.parent.children) if (c !== node && c.userData.guest !== true && c.userData.status === "working") return true
        return false
      }
      const findHuman = () => {
        if (!node.parent) return null
        let best: THREE.Vector3 | null = null
        let bd = 3.5
        for (const c of node.parent.children) {
          if (c.userData.human !== true || !c.visible) continue
          const d = Math.hypot(c.position.x - node.position.x, c.position.z - node.position.z)
          if (d < bd) {
            bd = d
            best = c.position
          }
        }
        return best
      }
      const findGuest = () => {
        if (!node.parent) return null
        for (const c of node.parent.children) if (c !== node && c.userData.guest === true && c.userData.arrived === true) return c.position
        return null
      }

      const seen = new Set<string>((args().bubbles as ReadonlyArray<DenBubble>).map((b) => b.id))
      let bubbleAt = -1e9

      const others: Array<THREE.Object3D> = []

      // hatching: egg -> wobble -> crack -> pop
      let hatchStart = -1
      let egg: THREE.Mesh | null = null
      const shards: Array<{ m: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3 }> = []
      if (hatching) {
        egg = makeEgg(first.appearance.hue ?? hash(id) % 360)
        node.add(egg)
        body.visible = false
        nameTag.visible = false
      }

      return (frame) => {
        const dt = Math.min(frame.delta, 0.05)
        const t = frame.elapsed
        const pet = args().pet as DenPet
        const status = pet.status
        let popK = 1
        if (egg || shards.length) {
          if (hatchStart < 0) hatchStart = t
          const h = t - hatchStart
          if (egg) {
            const w = Math.min(1, h / HATCH_WOBBLE)
            egg.rotation.z = Math.sin(h * (10 + w * 14)) * (0.05 + w * 0.28)
            egg.rotation.x = Math.sin(h * 13) * w * 0.08
            egg.position.y = 0.6 + Math.abs(Math.sin(h * 14)) * w * 0.05
            if (h >= HATCH_WOBBLE) {
              node.remove(egg)
              egg.geometry.dispose()
              ;(egg.material as THREE.Material).dispose()
              egg = null
              const shardGeo = new THREE.TetrahedronGeometry(0.13, 0)
              for (let i = 0; i < 9; i++) {
                const m = new THREE.Mesh(shardGeo, new THREE.MeshStandardMaterial({ color: "#fff3df", flatShading: true, transparent: true }))
                const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5
                m.position.set(0, 0.6, 0)
                m.raycast = () => {}
                node.add(m)
                shards.push({ m, v: new THREE.Vector3(Math.cos(a) * 1.8, 2.6 + Math.random() * 1.6, Math.sin(a) * 1.8), spin: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12) })
              }
              body.visible = true
              nameTag.visible = true
            }
          }
          if (!egg) {
            const u = h - HATCH_WOBBLE
            for (let i = shards.length - 1; i >= 0; i--) {
              const sh = shards[i]!
              sh.v.y -= 9 * dt
              sh.m.position.addScaledVector(sh.v, dt)
              sh.m.rotation.x += sh.spin.x * dt
              sh.m.rotation.y += sh.spin.y * dt
              if (sh.m.position.y < 0.06) {
                sh.m.position.y = 0.06
                sh.v.set(0, 0, 0)
                sh.spin.set(0, 0, 0)
              }
              ;(sh.m.material as THREE.MeshStandardMaterial).opacity = Math.max(0, Math.min(1, (1.6 - u) * 2))
              if (u > 1.6) {
                node.remove(sh.m)
                ;(sh.m.material as THREE.Material).dispose()
                shards.splice(i, 1)
              }
            }
            popK = Math.min(1, Math.max(0, u / HATCH_POP))
          }
        }
        if (gone) return
        if (egg) {
          for (const sp of [mail, gear, drop, bubble, cloud, ...zs]) sp.visible = false
          return
        }
        if (status !== lastStatus) {
          lastStatus = status
          target = null
          wait = 0.3
        }

        // --- movement
        let walking = false
        let waveRz = 0
        node.userData.status = status
        node.userData.guest = isGuest
        node.userData.arrived = guestArrived && !wasLeaving
        if (isGuest) {
          const leaving = args().leaving === true
          if (leaving && !wasLeaving) {
            wasLeaving = true
            leaveAt = t
            path = [DOOR.clone(), OUTSIDE.clone().add(new THREE.Vector3(0.5, 0, -0.2))]
            bubbleAt = t
            bubble.material.map = bubbleTexture("chat", "bye!", false)
          }
          if (wasLeaving && t - leaveAt < 1.3) {
            heading = lerpAngle(heading, 0, Math.min(1, dt * 6))
            waveRz = Math.sin(t * 16) * 0.28
          } else if (path.length) {
            const wp = path[0]!
            const dx = wp.x - node.position.x
            const dz = wp.z - node.position.z
            const d = Math.hypot(dx, dz)
            if (d < 0.15) {
              path.shift()
              if (!path.length) {
                if (wasLeaving) {
                  gone = true
                  node.visible = false
                } else {
                  guestArrived = true
                  if (hostWorking() && first.visitor) {
                    bubbleAt = t
                    bubble.material.map = bubbleTexture("chat", "Asking: " + truncate(first.visitor.taskTitle, 22), false)
                  }
                }
              }
            } else {
              walking = true
              node.position.x += (dx / d) * 1.25 * dt
              node.position.z += (dz / d) * 1.25 * dt
              heading = lerpAngle(heading, Math.atan2(dx, dz), Math.min(1, dt * 6))
            }
          } else {
            heading = lerpAngle(heading, status === "working" ? 0 : Math.atan2(-node.position.x, 0.2 - node.position.z), Math.min(1, dt * 3))
          }
        } else if (status === "idle" && !egg) {
          if (wait > 0) {
            wait -= dt
            const g = findGuest() ?? (Math.sin(t * 0.3 + phase) > 0 ? findHuman() : null)
            if (g && Math.hypot(g.x - node.position.x, g.z - node.position.z) < 4.5) {
              heading = lerpAngle(heading, Math.atan2(g.x - node.position.x, g.z - node.position.z), Math.min(1, dt * 3))
            }
          } else if (!target) {
            const g = findGuest()
            if (g && Math.random() < 0.35) target = new THREE.Vector3(g.x + (Math.random() - 0.5) * 1.8, 0, g.z - 0.9 + (Math.random() - 0.5) * 0.8)
            if (target) constrain(target)
            for (let i = 0; i < 6 && !target; i++) {
              const a = Math.random() * Math.PI * 2
              const r = 0.8 + Math.random() * (FLOOR_R - 0.8)
              const c = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)
              const probe = c.clone()
              constrain(probe)
              if (probe.distanceTo(c) < 0.01) target = c
            }
            if (!target) wait = 1
          } else {
            const dx = target.x - node.position.x
            const dz = target.z - node.position.z
            const d = Math.hypot(dx, dz)
            if (d < 0.12) {
              target = null
              wait = 1.5 + Math.random() * 4
            } else {
              walking = true
              node.position.x += (dx / d) * 0.6 * dt
              node.position.z += (dz / d) * 0.6 * dt
              heading = lerpAngle(heading, Math.atan2(dx, dz), Math.min(1, dt * 5))
            }
          }
        } else {
          heading = lerpAngle(heading, 0, Math.min(1, dt * 3))
        }
        // keep roughly apart from other pets
        if (node.parent) {
          others.length = 0
          for (const c of node.parent.children) if (c !== node && c.name.startsWith("pet-")) others.push(c)
          for (const o of others) {
            const dx = node.position.x - o.position.x
            const dz = node.position.z - o.position.z
            const d = Math.hypot(dx, dz)
            if (d < 1.0 && d > 0.001 && status === "idle" && !isGuest) {
              const push = (1 - d) * 1.5 * dt
              node.position.x += (dx / d) * push
              node.position.z += (dz / d) * push
              if (d < 0.7) target = null
            }
          }
        }
        if (!isGuest) constrain(node.position)

        // --- body animation
        const tt = t + phase
        const pose = petPose(status, tt, walking)
        let { y, sx, sy } = pose
        const { jx, jz } = pose
        const rz = pose.rz + waveRz
        // happy hop after receiving a parcel
        const hopAt = (node.userData.hopAt as number | undefined) ?? -1e9
        const hu = (t - hopAt) / 0.8
        if (hu >= 0 && hu < 1) y += Math.abs(Math.sin(hu * Math.PI * 2)) * 0.4 * (1 - hu * 0.4)
        if (popK < 1) {
          const sz = Math.max(0.001, easeOutBack(popK))
          const wob = 1 + 0.3 * Math.sin(popK * Math.PI * 3) * (1 - popK)
          sy *= sz * wob
          sx *= sz / Math.sqrt(wob)
        }
        body.position.set(jx, y, jz)
        body.scale.set(sx, sy, sx)
        body.rotation.set(0, heading, rz)

        // --- sprites
        if (pet.name !== nameKey) {
          nameKey = pet.name
          nameTag.material.map = nameTagTexture(pet.name)
        }
        nameTag.position.y = status === "asleep" ? 0.95 : 1.4
        nameTag.visible = args().showName === true && !egg
        nameTag.position.x = 0
        sign.position.y = nameTag.position.y + 0.33

        mail.visible = pet.unread > 0
        if (mail.visible) {
          if (pet.unread !== mailCount) {
            mailCount = pet.unread
            mail.material.map = letterTexture(pet.unread)
          }
          mail.position.y = (status === "asleep" ? 0.8 : 1.25) + Math.sin(t * 3 + phase) * 0.04
          mail.position.x = status === "asleep" ? 0.75 : 0.65
        }

        gear.visible = status === "working"
        if (gear.visible) {
          gear.material.rotation = t * 2.2
          gear.position.y = 1.4 + Math.sin(t * 4) * 0.03
        }

        drop.visible = status === "blocked"
        if (drop.visible) {
          const f = (t * 1.1 + phase) % 1
          drop.position.set(0.32, 1.12 - f * 0.45, 0.25)
          drop.material.opacity = 1 - f * f
        }

        for (let i = 0; i < zs.length; i++) {
          const z = zs[i]!
          z.visible = status === "asleep"
          if (z.visible) {
            const f = (t * 0.35 + i / zs.length + phase) % 1
            z.position.set(0.25 + f * 0.35 + Math.sin(f * 6) * 0.05, 0.7 + f * 0.9, 0.1)
            z.material.opacity = Math.sin(f * Math.PI)
            const s = 0.2 + f * 0.22
            z.scale.set(s, s, 1)
          }
        }

        // newest unseen bubble for this pet
        const mine = args().bubbles as ReadonlyArray<DenBubble>
        let fresh: DenBubble | undefined
        for (const b of mine) {
          if (!seen.has(b.id)) {
            seen.add(b.id)
            fresh = b
          }
        }
        if (fresh) {
          bubbleAt = t
          const kind = fresh.kind
          const text = kind === "wake" ? "wake up!" : truncate(fresh.text, 70)
          bubble.material.map = bubbleTexture(kind, text, false)
        }
        const age = (t - bubbleAt) * 1000
        const showBubble = age < BUBBLE_MS
        bubble.visible = showBubble
        if (showBubble) {
          const pop = Math.min(1, age / 200)
          const out = Math.min(1, (BUBBLE_MS - age) / 400)
          bubble.material.opacity = Math.min(pop, out)
          const k = 0.6 + 0.4 * pop
          bubble.scale.set(2.3 * k, 0.72 * k, 1)
          bubble.position.y = (status === "asleep" ? 1.5 : 2.3) + Math.sin(t * 2) * 0.03
        }

        // thought cloud: what the agent is working on
        const act = pet.activity && pet.status === "working" ? truncate(pet.activity, 28) : ""
        const key = act
        if (key !== cloudKey) {
          cloudKey = key
          if (act) cloud.material.map = bubbleTexture("thought", act, true)
        }
        cloud.visible = !!act && !showBubble
        if (cloud.visible) {
          cloud.position.y = 2.3 + Math.sin(t * 1.6 + phase) * 0.05
          cloud.material.opacity = 1
        }
      }
    })
)

/** Parcels flying between pets when tasks are handed off. */
export const Handoffs = FrameLoop.step(
  "Handoffs",
  { args: { handoffs: Schema.Any } },
  (node: THREE.Object3D, args) =>
    Effect.sync(() => {
      const seen = new Set<string>((args().handoffs as ReadonlyArray<DenHandoff>).map((h) => h.id))
      type Flight = { obj: THREE.Group; from: string; to: string; t0: number; landed?: boolean }
      const flights: Array<Flight> = []
      const boxGeo = new THREE.BoxGeometry(0.3, 0.24, 0.3)
      const ribGeo = new THREE.BoxGeometry(0.06, 0.26, 0.32)
      const ribGeo2 = new THREE.BoxGeometry(0.32, 0.26, 0.06)
      const paper = new THREE.MeshStandardMaterial({ color: "#d9a066", flatShading: true })
      const ribbon = new THREE.MeshStandardMaterial({ color: "#e8504a", flatShading: true })
      const DUR = 2.0

      const posOf = (id: string, out: THREE.Vector3) => {
        const o = node.getObjectByName(`pet-${id}`)
        if (!o) return false
        out.copy(o.position)
        return true
      }
      const a = new THREE.Vector3()
      const b = new THREE.Vector3()

      let sceneSet = false
      return (frame) => {
        if (!sceneSet && node.parent instanceof THREE.Scene) {
          sceneSet = true
          node.parent.background = new THREE.Color(PALETTE.night)
          node.parent.fog = new THREE.Fog(PALETTE.night, 26, 52)
        }
        for (const h of args().handoffs as ReadonlyArray<DenHandoff>) {
          if (seen.has(h.id)) continue
          seen.add(h.id)
          const g = new THREE.Group()
          g.add(new THREE.Mesh(boxGeo, paper), new THREE.Mesh(ribGeo, ribbon), new THREE.Mesh(ribGeo2, ribbon))
          g.raycast = () => {}
          g.visible = false
          node.add(g)
          flights.push({ obj: g, from: h.from, to: h.to, t0: frame.elapsed })
        }
        for (let i = flights.length - 1; i >= 0; i--) {
          const f = flights[i]!
          const u = (frame.elapsed - f.t0) / DUR
          if (u < 1) {
            if (!posOf(f.from, a) || !posOf(f.to, b)) {
              node.remove(f.obj)
              flights.splice(i, 1)
              continue
            }
            const e = u * u * (3 - 2 * u)
            f.obj.visible = true
            f.obj.position.set(
              a.x + (b.x + 0.5 - a.x) * e,
              0.9 + Math.sin(Math.PI * e) * 1.6 - 0.75 * e,
              a.z + (b.z + 0.5 - a.z) * e
            )
            f.obj.rotation.y = u * 8
            f.obj.scale.setScalar(Math.max(0.01, Math.min(1, u * 6)))
            continue
          }
          // landing: small decaying bounce, then it fades away; the receiver hops
          const lu = (u - 1) * DUR / 0.9
          if (!f.landed) {
            f.landed = true
            const target = node.getObjectByName(`pet-${f.to}`)
            if (target) target.userData.hopAt = frame.elapsed
          }
          if (lu >= 1) {
            node.remove(f.obj)
            flights.splice(i, 1)
            continue
          }
          f.obj.position.y = 0.15 + Math.abs(Math.sin(lu * Math.PI * 3)) * 0.35 * (1 - lu)
          f.obj.rotation.y += 0.02
          f.obj.scale.setScalar(lu > 0.75 ? Math.max(0.01, (1 - lu) * 4) : 1)
        }
      }
    })
)

/** Gives the dome vertex colors so it reads as stacked ice blocks. */
export const IceBlocks = FrameLoop.step(
  "IceBlocks",
  { args: {}, invalidate: "never" },
  (node: THREE.Mesh, _args) =>
    Effect.sync(() => {
      const g = (node.geometry as THREE.BufferGeometry).toNonIndexed()
      const pos = g.attributes.position as THREE.BufferAttribute
      const colors = new Float32Array(pos.count * 3)
      const rings = 7
      const segs = 16
      const base = new THREE.Color(PALETTE.ice)
      const c = new THREE.Color()
      const warm = new THREE.Color("#ffe3c4")
      for (let i = 0; i < pos.count; i += 3) {
        const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3
        const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3
        const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3
        const r = Math.hypot(cx, cy, cz) || 1
        const ring = Math.min(rings - 1, Math.floor(Math.acos(Math.min(1, cy / r)) / (Math.PI / 2 / rings)))
        let phi = Math.atan2(cz, -cx)
        if (phi < 0) phi += Math.PI * 2
        const seg = Math.floor(phi / ((Math.PI * 2) / segs))
        const v = 0.9 + (hash(`${ring}:${seg}`) % 1000) / 1000 * 0.12
        c.copy(base).multiplyScalar(v).lerp(warm, Math.exp(-(((cx - 4.5) ** 2 + (cz - 3.5) ** 2 + (cy - 1.5) ** 2)) / 22) * 0.35)
        for (let k = 0; k < 3; k++) {
          colors[(i + k) * 3] = c.r
          colors[(i + k) * 3 + 1] = c.g
          colors[(i + k) * 3 + 2] = c.b
        }
      }
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
      node.geometry = g
      const m = node.material as THREE.MeshStandardMaterial
      m.vertexColors = true
      m.needsUpdate = true
      return () => {}
    })
)

/** Campfire / lamp flicker. */
export const Flicker = FrameLoop.step(
  "Flicker",
  { args: { base: Schema.Number } },
  (node: THREE.Object3D, args) =>
    Effect.sync(() => {
      const light = node.getObjectByName("glow") as THREE.PointLight | undefined
      const flames = node.getObjectByName("flames")
      return (frame) => {
        const t = frame.elapsed
        const f = 0.92 + Math.sin(t * 5) * 0.04 + Math.sin(t * 8.3) * 0.03
        if (light) light.intensity = args().base * f
        if (flames) {
          flames.scale.set(1 + Math.sin(t * 9) * 0.06, f * 1.1, 1 + Math.cos(t * 8) * 0.06)
          flames.rotation.y = t * 0.8
        }
      }
    })
)

/** A signed-in human: a penguin-ish waddler that walks to its target, pops in at the door, fades out when removed. */
export const HumanLife = FrameLoop.step(
  "HumanLife",
  { args: { human: Schema.Any, leaving: Schema.Any } },
  (node: THREE.Group, args) =>
    Effect.sync(() => {
      const first = args().human as DenHuman
      const phase = rand01(first.id, 1) * 10
      const body = node.getObjectByName("body") as THREE.Object3D
      node.position.copy(DOOR).multiplyScalar(0.92)
      node.position.y = 0
      node.userData.human = true
      let heading = Math.atan2(-node.position.x, -node.position.z)
      let still = 0
      const born = { t: -1 }
      let leaveAt = -1
      let name = first.name

      const nameTag = makeSprite(nameTagTexture(first.name), 1.3, 0.325)
      nameTag.position.set(0, 2.0, 0)
      node.add(nameTag)
      const flag = makeSprite(signTexture("visiting"), 0.9, 0.18)
      flag.position.set(0, 1.78, 0)
      flag.visible = first.guest
      node.add(flag)

      type M = THREE.Material & { opacity: number; transparent: boolean }
      let mats: Array<{ m: M; base: number }> | null = null
      const collect = () => {
        const out: Array<{ m: M; base: number }> = []
        node.traverse((o) => {
          const m = (o as THREE.Mesh).material as M | undefined
          if (m && "opacity" in m && !(o instanceof THREE.Sprite)) out.push({ m, base: m.opacity })
        })
        for (const e of out) e.m.transparent = true
        return out
      }
      const flipL = node.getObjectByName("flipL")
      const flipR = node.getObjectByName("flipR")
      const target = new THREE.Vector3()

      return (frame) => {
        const dt = Math.min(frame.delta, 0.05)
        const t = frame.elapsed
        if (born.t < 0) born.t = t
        const h = args().human as DenHuman
        if (!mats) mats = collect()
        if (h.name !== name) {
          name = h.name
          nameTag.material.map = nameTagTexture(h.name)
        }
        flag.visible = h.guest

        target.set(h.x, 0, h.z)
        constrain(target)
        const dx = target.x - node.position.x
        const dz = target.z - node.position.z
        const d = Math.hypot(dx, dz)
        const age = t - born.t
        const walking = d > 0.06 && age > 0.5
        if (walking) {
          const step = Math.min(d, 1.6 * dt)
          node.position.x += (dx / d) * step
          node.position.z += (dz / d) * step
          heading = lerpAngle(heading, Math.atan2(dx, dz), Math.min(1, dt * 8))
          still = 0
        } else {
          still += dt
          if (still > 1.2) heading = lerpAngle(heading, 0, Math.min(1, dt * 2))
        }

        const tt = t * 9 + phase
        const rock = walking ? Math.sin(tt) * 0.13 : 0
        const bob = walking ? Math.abs(Math.sin(tt)) * 0.06 : Math.sin(t * 2 + phase) * 0.01
        let scale = 1
        let y = bob
        if (age < 0.7) {
          scale = Math.max(0.001, easeOutBack(Math.min(1, age / 0.7)))
          y += Math.sin(Math.min(1, age / 0.7) * Math.PI) * 0.35
        }

        let fade = 1
        if (args().leaving === true) {
          if (leaveAt < 0) leaveAt = t
          fade = Math.max(0, 1 - (t - leaveAt) / 0.7)
          if (fade <= 0) node.visible = false
        }
        for (const e of mats) e.m.opacity = e.base * fade
        nameTag.material.opacity = fade
        flag.material.opacity = fade

        body.position.set(0, y, 0)
        body.rotation.set(0, heading, rock)
        body.scale.setScalar(scale * (1 + (walking ? 0 : Math.sin(t * 2 + phase) * 0.015)))
        const sw = walking ? Math.sin(tt) * 0.7 : Math.sin(t * 1.5 + phase) * 0.05
        if (flipL) flipL.rotation.z = 0.35 + sw
        if (flipR) flipR.rotation.z = -0.35 + sw
        nameTag.position.y = 2.0 * scale
        flag.position.y = nameTag.position.y + 0.3
      }
    })
)

const ORBIT_LIMIT = (25 * Math.PI) / 180

/** Drag to orbit the fixed camera by at most 25 degrees each way. It stays where you leave it. */
export const Orbit = FrameLoop.step(
  "Orbit",
  { args: { dist: Schema.Number, height: Schema.Number, lookY: Schema.Number }, invalidate: "never" },
  (node: THREE.Camera, args) =>
    Effect.gen(function*() {
      const { renderer } = yield* ThreeRenderer
      const el = (renderer as unknown as { domElement?: HTMLElement }).domElement
      let yaw = 0
      let pitch = 0
      let curYaw = 0
      let curPitch = 0
      let drag: { x: number; y: number; yaw: number; pitch: number } | null = null
      const clamp = (v: number) => Math.max(-ORBIT_LIMIT, Math.min(ORBIT_LIMIT, v))
      if (el) {
        el.addEventListener("pointerdown", (e) => {
          if (e.button === 0) drag = { x: e.clientX, y: e.clientY, yaw, pitch }
        })
        el.addEventListener("pointermove", (e) => {
          if (!drag) return
          yaw = clamp(drag.yaw - (e.clientX - drag.x) * 0.004)
          pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.003)
        })
        const end = () => {
          drag = null
        }
        el.addEventListener("pointerup", end)
        el.addEventListener("pointercancel", end)
      }
      const look = new THREE.Vector3()
      return (frame) => {
        const { dist, height, lookY } = args()
        curYaw += (yaw - curYaw) * Math.min(1, frame.delta * 10)
        curPitch += (pitch - curPitch) * Math.min(1, frame.delta * 10)
        const base = Math.atan2(height - lookY, dist)
        const r = Math.hypot(dist, height - lookY)
        const p = base + curPitch
        look.set(0, lookY, 0)
        node.position.set(Math.sin(curYaw) * Math.cos(p) * r, lookY + Math.sin(p) * r, Math.cos(curYaw) * Math.cos(p) * r)
        node.lookAt(look)
        if (Math.abs(yaw - curYaw) + Math.abs(pitch - curPitch) > 0.0005) frame.invalidate()
      }
    })
)
