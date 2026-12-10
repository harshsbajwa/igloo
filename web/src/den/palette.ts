/** The one palette for the den (and the page background around it). */
export const PALETTE = {
  /** Scene clear colour and page background: deep night sky. */
  night: "#1d3a5c",
  /** Ice: clean white-blue, and the soft blue of its shadow side. */
  ice: "#f3f9ff",
  iceMid: "#d3e6f8",
  iceShadow: "#8db0d6",
  /** Outside snow, a touch bluer than the ice. */
  snow: "#c4d8ee",
  /** The one warm accent: fire, and anything that asks for attention. */
  fire: "#ff9a3c",
  fireDeep: "#e2601a",
  /** Text and line colour on light surfaces. */
  ink: "#17294a",
  paper: "#ffffff",
  wood: "#b98456",
  woodDark: "#6a4626"
} as const

/** Curated pet hues: pleasant and distinct. Deliberately no purple. */
export const SCENE_BG = "#1d3a5c"

export const PET_HUES = [8, 28, 46, 98, 160, 192, 214, 336] as const

const circ = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/** Snap any hue (or a hash when missing) to the curated set. */
export const snapHue = (hue: number | undefined, fallbackHash: number): number => {
  if (hue === undefined) return PET_HUES[fallbackHash % PET_HUES.length]!
  let best: number = PET_HUES[0]
  for (const h of PET_HUES) if (circ(h, hue) < circ(best, hue)) best = h
  return best
}
