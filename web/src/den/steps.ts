import * as FrameLoop from "@effect/ui-three/FrameLoop"
import { ThreeRenderer } from "@effect/ui-three/ThreeRenderer"
import { Effect, Schema } from "effect"
import * as THREE from "three"
import { PALETTE } from "./palette.ts"
import { Layout, dropLabel, placeLabel, publishActor, rectAt } from "./layout.ts"
import { DOOR_ANGLE, DOOR_POSITION, FIRE_POSITION, GUEST_SPOT, WALK_RADIUS } from "./room.ts"
import type { DenBubble, DenHandoff, DenHuman, DenPet } from "./schema.ts"
import {
  bubbleTexture,
  eggTexture,
  flameTexture,
  penguinTexture,
  petTexture,
  setLabel,
  dotTexture,
  shardTexture,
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
const FLOOR_R = WALK_RADIUS
const BACK_Z = -3.3
/** Static obstacles as screen-aware ellipses (x radius, z radius): the fire's flame reads tall from this camera. */
export const STATICS: ReadonlyArray<{ x: number; z: number; rx: number; rz: number }> = [
  { x: FIRE_POSITION.x, z: FIRE_POSITION.z, rx: 1.4, rz: 1.6 }
]
const DOOR_STATIC = { x: DOOR_POSITION.x, z: DOOR_POSITION.z, rx: 1.1, rz: 1.1 }

const pushOut = (p: THREE.Vector3, o: { x: number; z: number; rx: number; rz: number }) => {
  const u = (p.x - o.x) / o.rx
  const v = (p.z - o.z) / o.rz
  const d = Math.hypot(u, v)
  if (d < 1) {
    const k = 1 / (d || 0.001)
    p.x = o.x + (u || 0.001) * k * o.rx
    p.z = o.z + v * k * o.rz
  }
}

/** Clamp a point to the walkable floor and out of every static obstacle (fire, door). */
export const constrain = (p: THREE.Vector3, withDoor = true) => {
  const r = Math.hypot(p.x, p.z)
  if (r > FLOOR_R) {
    p.x *= FLOOR_R / r
    p.z *= FLOOR_R / r
  }
  if (p.z < BACK_Z) p.z = BACK_Z
  for (const o of STATICS) pushOut(p, o)
  if (withDoor) pushOut(p, DOOR_STATIC)
}

/** Two actors collide when closer than ACTOR_DX in x AND ACTOR_DZ in z: depth overlaps visually from this camera. */
export const ACTOR_DX = 1.0
export const ACTOR_DZ = 1.5
const isActor = (c: THREE.Object3D) => c.name.startsWith("pet-") || c.name.startsWith("human-")
export const overlapsActor = (x: number, z: number, others: Iterable<THREE.Object3D>, self?: THREE.Object3D) => {
  for (const c of others) {
    if (c === self || !c.visible || !isActor(c)) continue
    if (Math.abs(c.position.x - x) < ACTOR_DX && Math.abs(c.position.z - z) < ACTOR_DZ) return true
  }
  return false
}

/** Whether a floor point is free for an actor to stand on. */
export const freeAt = (x: number, z: number, others: Iterable<THREE.Object3D>, self?: THREE.Object3D) => {
  const p = new THREE.Vector3(x, 0, z)
  const q = p.clone()
  constrain(q)
  return q.distanceTo(p) < 0.01 && !overlapsActor(x, z, others, self)
}

/**
 * One shared occupancy rule for every actor (pets, visitor, penguins): the lower-ranked one
 * yields. Rank: you 4, working/blocked pets and visitors 3, other penguins 2.5, asleep 2, idle 1.
 */
const separate = (node: THREE.Object3D, rank: number, id: string, dt: number) => {
  const parent = node.parent
  if (!parent) return
  for (const c of parent.children) {
    if (c === node || !c.visible || !isActor(c)) continue
    const cr = c.userData.rank as number | undefined
    if (cr === undefined) continue
    const cid = String(c.userData.id ?? c.name)
    if (!(rank < cr || (rank === cr && id < cid))) continue
    const dx = node.position.x - c.position.x
    const dz = node.position.z - c.position.z
    const px = ACTOR_DX - Math.abs(dx)
    const pz = ACTOR_DZ - Math.abs(dz)
    if (px <= 0 || pz <= 0) continue
    const speed = 2.6 * dt
    if (px / ACTOR_DX < pz / ACTOR_DZ) node.position.x += (dx >= 0 ? 1 : -1) * Math.min(px, speed)
    else node.position.z += (dz >= 0 ? 1 : -1) * Math.min(pz, speed)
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
      // breathing only: at most +-4% on a 3s period, a gentle tilt, never flattened
      p.sy = 1 + 0.04 * Math.sin((t * Math.PI * 2) / 3)
      p.rz = 0.1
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
        p.y = Math.abs(Math.sin(t * 6)) * 0.14
        p.rz = Math.sin(t * 6) * 0.05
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

const DOOR = DOOR_POSITION
const OUTSIDE = DOOR_POSITION.clone().add(new THREE.Vector3(Math.sin(DOOR_ANGLE), 0, Math.cos(DOOR_ANGLE)).multiplyScalar(2.2))

/** Character sprites ignore scene lighting, keep SVG colours, and cut hard edges so they never sort-flicker. */
const charMaterial = (map?: THREE.Texture) =>
  new THREE.SpriteMaterial({ ...(map ? { map } : {}), transparent: true, alphaTest: 0.5, depthWrite: true, toneMapped: false })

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
      const SIZE = 1.5
      const spr = new THREE.Sprite(charMaterial())
      spr.center.set(0.5, 0.09)
      spr.scale.set(SIZE, SIZE, 1)
      spr.position.y = 0.03
      spr.renderOrder = 2
      body.add(spr)
      let lookKey = ""
      let faceDir = 1
      const setLook = (p: DenPet) => {
        const look: { hue?: number | undefined; hat?: string | undefined; eyes?: string | undefined; accessory?: string | undefined } = { ...p.appearance }
        if (p.status === "asleep") look.eyes = "sleepy"
        const k = JSON.stringify(look)
        if (k !== lookKey) {
          lookKey = k
          spr.material.map = petTexture(look)
          spr.material.needsUpdate = true
        }
      }
      setLook(first)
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
      const wallSpot = new THREE.Vector3(Math.cos(rand01(id, 11) * 6.283) * 4.3, 0, Math.sin(rand01(id, 11) * 6.283) * 4.3)
      constrain(wallSpot)

      // floating sprites
      const nameTag = makeSprite(nameTagTexture(first.name), 1.3, 0.325)
      nameTag.position.set(0, 1.45, 0)
      let nameKey = first.name
      const mail = makeSprite(letterTexture(1), 0.5, 0.3)
      mail.position.set(0.62, 1.2, 0.1)
      const dot = makeSprite(dotTexture(), 0.16, 0.16)
      let mailCount = 1
      const gear = makeSprite(gearTexture(), 0.42, 0.42)
      gear.position.set(-0.6, 1.2, 0)
      const drop = makeSprite(dropTexture(), 0.22, 0.22)
      const zs = [0, 1, 2].map(() => makeSprite(zTexture(), 0.3, 0.3))
      const bubble = makeSprite(bubbleTexture("chat", "", false), 2.3, 0.72)
      bubble.center.set(0.5, 0)
      bubble.position.set(0, 1.7, 0)
      const cloud = makeSprite(bubbleTexture("thought", "", true), 2.3, 0.72)
      cloud.center.set(0.5, 0)
      cloud.position.set(0, 1.7, 0)
      let cloudKey = ""
      node.add(nameTag, mail, dot, gear, drop, bubble, cloud, ...zs)

      // guest state
      const sign = makeSprite(signTexture(first.visitor ? `from ${truncate(first.visitor.fromIgloo, 22)}` : ""), 1.5, 0.3)
      sign.position.set(0, 1.78, 0)
      sign.visible = isGuest
      node.add(sign)
      const spot = GUEST_SPOT.clone().add(new THREE.Vector3(rand01(id, 9) * 1.0 - 0.5, 0, rand01(id, 10) * 0.8 - 0.4))
      let path: Array<THREE.Vector3> = isGuest ? [DOOR.clone(), spot] : []
      let guestArrived = false
      let wasLeaving = false
      let leaveAt = 0
      let gone = false
      let spotChosen = false
      /** The guest spot, or the nearest spot clear of every other actor and obstacle. */
      const freeSpot = () => {
        const kids = node.parent ? node.parent.children : []
        const probe = new THREE.Vector3()
        const ok = (v: THREE.Vector3) => freeAt(v.x, v.z, kids, node)
        if (ok(spot)) return spot
        for (const r of [1.2, 1.9, 2.6, 3.3]) {
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2
            probe.set(spot.x + Math.cos(a) * r, 0, spot.z + Math.sin(a) * r)
            if (ok(probe)) return probe.clone()
          }
        }
        return spot
      }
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
      let egg: THREE.Sprite | null = null
      let cracked = false
      const eggHue = first.appearance.hue ?? hash(id) % 360
      const shards: Array<{ m: THREE.Sprite; v: THREE.Vector3; spin: number }> = []
      if (hatching) {
        egg = new THREE.Sprite(charMaterial(eggTexture(eggHue, false)))
        egg.center.set(0.5, 0.09)
        egg.position.y = 0.03
        egg.renderOrder = 2
        egg.scale.set(1.25, 1.25, 1)
        egg.raycast = () => {}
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
            egg.material.rotation = Math.sin(h * (10 + w * 14)) * (0.05 + w * 0.28)
            egg.position.y = Math.abs(Math.sin(h * 14)) * w * 0.05
            if (!cracked && h > HATCH_WOBBLE * 0.65) {
              cracked = true
              egg.material.map = eggTexture(eggHue, true)
              egg.material.needsUpdate = true
            }
            if (h >= HATCH_WOBBLE) {
              node.remove(egg)
              egg.material.dispose()
              egg = null
              for (let i = 0; i < 9; i++) {
                const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: shardTexture(), transparent: true, depthWrite: false }))
                const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5
                m.scale.set(0.2, 0.2, 1)
                m.position.set(0, 0.5, 0)
                m.raycast = () => {}
                node.add(m)
                shards.push({ m, v: new THREE.Vector3(Math.cos(a) * 1.6, 2.6 + Math.random() * 1.6, Math.sin(a) * 1.2), spin: (Math.random() - 0.5) * 16 })
              }
              body.visible = true
            }
          }
          if (!egg) {
            const u = h - HATCH_WOBBLE
            for (let i = shards.length - 1; i >= 0; i--) {
              const sh = shards[i]!
              sh.v.y -= 9 * dt
              sh.m.position.addScaledVector(sh.v, dt)
              sh.m.material.rotation += sh.spin * dt
              if (sh.m.position.y < 0.06) {
                sh.m.position.y = 0.06
                sh.v.set(0, 0, 0)
                sh.spin = 0
              }
              sh.m.material.opacity = Math.max(0, Math.min(1, (1.6 - u) * 2))
              if (u > 1.6) {
                node.remove(sh.m)
                sh.m.material.dispose()
                shards.splice(i, 1)
              }
            }
            popK = Math.min(1, Math.max(0, u / HATCH_POP))
          }
        }
        if (gone) return
        if (egg) {
          for (const sp of [mail, dot, gear, drop, bubble, cloud, ...zs]) sp.visible = false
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
        const px0 = node.position.x
        let lookCam = false
        node.userData.status = status
        node.userData.id = id
        node.userData.rank = isGuest ? 3 : status === "working" || status === "blocked" ? 3 : status === "asleep" ? 2 : 1
        node.userData.guest = isGuest
        node.userData.arrived = guestArrived && !wasLeaving
        if (isGuest) {
          const leaving = args().leaving === true
          if (leaving && !wasLeaving) {
            wasLeaving = true
            leaveAt = t
            path = [DOOR.clone(), OUTSIDE.clone().add(new THREE.Vector3(0.5, 0, -0.2))]
            bubbleAt = t
            setLabel(bubble, bubbleTexture("chat", "bye!", false))
          }
          if (wasLeaving && t - leaveAt < 1.3) {
            heading = lerpAngle(heading, 0, Math.min(1, dt * 6))
            waveRz = Math.sin(t * 16) * 0.28
          } else if (path.length) {
            if (path.length === 1 && !wasLeaving && !spotChosen) {
              spotChosen = true
              path[0] = freeSpot()
            }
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
                    setLabel(bubble, bubbleTexture("chat", "Asking: " + truncate(first.visitor.taskTitle, 44), false))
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
        } else if (status === "idle" && !egg && args().showName === true) {
          // someone is looking at (or clicked) this pet: stop and look at the camera
          lookCam = true
          target = null
          wait = 2
        } else if (status === "idle" && !egg) {
          if (wait > 0) {
            wait -= dt
            const g = findGuest() ?? (Math.sin(t * 0.3 + phase) > 0 ? findHuman() : null)
            if (g && Math.hypot(g.x - node.position.x, g.z - node.position.z) < 4.5 && Math.abs(g.x - node.position.x) > 0.3) {
              faceDir = g.x > node.position.x ? 1 : -1
            }
          } else if (!target) {
            const g = findGuest()
            const roll = Math.random()
            if (g && roll < 0.3) target = new THREE.Vector3(g.x + (Math.random() - 0.5) * 1.8, 0, g.z - 0.9 + (Math.random() - 0.5) * 0.8)
            else if (roll < 0.5) target = new THREE.Vector3((Math.random() - 0.5) * 5, 0, -3.1) // look at the memory shelf
            else if (roll < 0.65) {
              const a = Math.random() * Math.PI * 2 // sit by the fire
              target = new THREE.Vector3(3.7 + Math.cos(a) * 1.7, 0, 2.4 + Math.sin(a) * 1.7)
            }
            if (target) constrain(target)
            for (let i = 0; i < 6 && !target; i++) {
              const a = Math.random() * Math.PI * 2
              const r = 0.8 + Math.random() * (FLOOR_R - 0.8)
              const c = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)
              if (freeAt(c.x, c.z, node.parent ? node.parent.children : [], node)) target = c
            }
            if (!target) wait = 1
          } else {
            const dx = target.x - node.position.x
            const dz = target.z - node.position.z
            const d = Math.hypot(dx, dz)
            if (d < 0.12) {
              target = null
              wait = 4 + Math.random() * 5
            } else {
              walking = true
              node.position.x += (dx / d) * 0.95 * dt
              node.position.z += (dz / d) * 0.95 * dt
            }
          }
        } else if (status === "asleep" && !egg) {
          // curl up near the wall
          const dx = wallSpot.x - node.position.x
          const dz = wallSpot.z - node.position.z
          const d = Math.hypot(dx, dz)
          if (d > 0.15) {
            walking = true
            node.position.x += (dx / d) * 0.9 * dt
            node.position.z += (dz / d) * 0.9 * dt
          }
        } else {
          heading = lerpAngle(heading, 0, Math.min(1, dt * 3))
        }
        // one shared occupancy rule: yield to higher-ranked actors (screen-depth aware)
        if (!isGuest) {
          const before = node.position.x + node.position.z
          separate(node, node.userData.rank as number, id, dt)
          if (target && Math.abs(node.position.x + node.position.z - before) > 1e-4 && wait <= 0) target = null
        }
        if (!isGuest) constrain(node.position)

        // --- body animation
        const tt = t + phase
        const pose = petPose(walking && status === "asleep" ? "idle" : status, tt, walking)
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
        const mdx = node.position.x - px0
        if (Math.abs(mdx) > 1e-4) faceDir = mdx > 0 ? 1 : -1
        if (lookCam) faceDir = 1
        setLook(pet)
        body.position.set(jx, y, jz)
        body.scale.set(sx, sy, sx)
        spr.material.rotation = rz
        spr.scale.set(SIZE * faceDir, SIZE, 1)

        // --- sprites
        if (pet.name !== nameKey) {
          nameKey = pet.name
          setLabel(nameTag, nameTagTexture(pet.name))
        }
        nameTag.position.y = status === "asleep" ? 0.95 : 1.5
        nameTag.visible = args().showName === true && !egg
        nameTag.position.x = 0
        sign.position.y = nameTag.visible ? nameTag.position.y + 0.3 : status === "asleep" ? 0.85 : 1.42

        // unread mail: a small dot, or the full badge only while hovered / selected
        const lit = args().showName === true
        mail.visible = pet.unread > 0 && lit
        dot.visible = pet.unread > 0 && !lit
        if (mail.visible) {
          if (pet.unread !== mailCount) {
            mailCount = pet.unread
            mail.material.map = letterTexture(pet.unread)
          }
          mail.position.y = (status === "asleep" ? 0.8 : 1.25) + Math.sin(t * 3 + phase) * 0.04
          mail.position.x = status === "asleep" ? 0.75 : 0.65
        }
        if (dot.visible) dot.position.set(status === "asleep" ? 0.5 : 0.5, status === "asleep" ? 0.65 : 1.08, 0.1)

        gear.visible = status === "working"
        if (gear.visible) {
          gear.material.rotation = t * 2.2
          gear.position.y = 1.2 + Math.sin(t * 4) * 0.03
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
          const text = kind === "wake" ? "wake up!" : truncate(fresh.text, 60)
          setLabel(bubble, bubbleTexture(kind, text, false))
        }
        const age = (t - bubbleAt) * 1000
        const showBubble = age < BUBBLE_MS
        bubble.visible = showBubble
        if (showBubble) {
          const pop = Math.min(1, age / 200)
          const out = Math.min(1, (BUBBLE_MS - age) / 400)
          bubble.material.opacity = Math.min(pop, out)
          const k = 0.6 + 0.4 * pop
          const bt = bubble.material.map!.userData
          bubble.scale.set(bt.ww * k, bt.wh * k, 1)
          const base = (status === "asleep" ? 1.1 : isGuest ? 1.95 : 1.7) + Math.sin(t * 2) * 0.02
          const pl = placeLabel(`b:${id}`, id, node.position.x, base, node.position.z, bt.ww * k, bt.wh * k, 4, dt)
          bubble.position.set(pl.dx, base + pl.dy, 0)
          bubble.material.opacity = Math.min(pop, out) * pl.opacity
        } else dropLabel(`b:${id}`)

        // thought cloud: what the agent is working on
        const act = pet.activity && pet.status === "working" ? truncate(pet.activity, 44) : ""
        const key = act
        if (key !== cloudKey) {
          cloudKey = key
          if (act) setLabel(cloud, bubbleTexture("thought", act, true))
        }
        cloud.visible = !!act && !showBubble
        if (cloud.visible) {
          const base = 1.75 + Math.sin(t * 1.6 + phase) * 0.03
          const ct = cloud.material.map!.userData
          const pl = placeLabel(`c:${id}`, id, node.position.x, base, node.position.z, ct.ww, ct.wh, lit ? 3 : 2, dt)
          cloud.position.set(pl.dx, base + pl.dy, 0)
          cloud.material.opacity = pl.opacity
        } else dropLabel(`c:${id}`)
        publishActor(id, node.visible ? rectAt(node.position.x, 0, node.position.z, 1.0, 1.45) : null)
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

/** Campfire: an illustrated flame sprite with a gentle scale flicker, and the warm key light. */
export const Flicker = FrameLoop.step(
  "Flicker",
  { args: { base: Schema.Number } },
  (node: THREE.Object3D, args) =>
    Effect.sync(() => {
      const light = node.getObjectByName("glow") as THREE.PointLight | undefined
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTexture(), transparent: true, depthWrite: false }))
      flame.center.set(0.5, 0.05)
      flame.position.set(0, 0.12, 0)
      flame.raycast = () => {}
      node.add(flame)
      return (frame) => {
        const t = frame.elapsed
        const f = 0.94 + Math.sin(t * 5) * 0.04 + Math.sin(t * 8.3) * 0.03
        if (light) light.intensity = args().base * f
        flame.scale.set(0.8 * (2 - f), 1.2 * f, 1)
      }
    })
)

/** A signed-in human: a penguin sprite that walks to its target, pops in at the door, fades out when removed. */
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
      node.userData.id = first.id
      let still = 0
      let hface = 1
      const born = { t: -1 }
      let leaveAt = -1
      let name = first.name

      const hspr = new THREE.Sprite(charMaterial(penguinTexture({ hue: first.hue })))
      hspr.center.set(0.5, 0.06)
      hspr.scale.set(1.2, 1.6, 1)
      hspr.position.y = 0.03
      hspr.renderOrder = 2
      body.add(hspr)

      const nameTag = makeSprite(nameTagTexture(first.name), 1.3, 0.325)
      nameTag.position.set(0, 1.85, 0)
      node.add(nameTag)
      const flag = makeSprite(signTexture("visiting"), 0.9, 0.18)
      flag.position.set(0, 2.1, 0)
      flag.visible = first.guest
      node.add(flag)

      const target = new THREE.Vector3()

      return (frame) => {
        const dt = Math.min(frame.delta, 0.05)
        const t = frame.elapsed
        if (born.t < 0) born.t = t
        const h = args().human as DenHuman
        if (h.name !== name) {
          name = h.name
          setLabel(nameTag, nameTagTexture(h.name))
        }
        flag.visible = h.guest

        target.set(h.x, 0, h.z)
        constrain(target)
        node.userData.rank = h.isMe ? 4 : 2.5
        const dx = target.x - node.position.x
        const dz = target.z - node.position.z
        const d = Math.hypot(dx, dz)
        const age = t - born.t
        const walking = d > 0.06 && age > 0.5
        if (walking) {
          const step = Math.min(d, 1.6 * dt)
          node.position.x += (dx / d) * step
          node.position.z += (dz / d) * step
          if (Math.abs(dx) > 0.01) hface = dx > 0 ? 1 : -1
          still = 0
        } else still += dt

        // never stand in the fire or on another actor, even while walking past
        if (age > 0.9) {
          for (const o of STATICS) pushOut(node.position, o)
          separate(node, node.userData.rank as number, first.id, dt)
        }
        publishActor(`human-${first.id}`, node.visible ? rectAt(node.position.x, 0, node.position.z, 0.9, 1.6) : null)

        const tt = t * 9 + phase
        const rock = walking ? Math.sin(tt) * 0.13 : 0
        const bob = walking ? Math.abs(Math.sin(tt)) * 0.06 : 0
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
        hspr.material.opacity = fade
        nameTag.material.opacity = fade
        flag.material.opacity = fade

        body.position.set(0, y, 0)
        body.scale.setScalar(scale * (1 + (walking ? 0 : Math.sin(t * 2 + phase) * 0.015)))
        hspr.material.rotation = rock
        hspr.scale.set(1.2 * hface, 1.6, 1)
        nameTag.position.y = 1.85 * scale
        flag.position.y = nameTag.position.y + 0.28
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
        node.updateMatrixWorld()
        Layout.camera = node as THREE.PerspectiveCamera
        if (Math.abs(yaw - curYaw) + Math.abs(pitch - curPitch) > 0.0005) frame.invalidate()
      }
    })
)
