/**
 * The pet's look, drawn once as SVG and used everywhere: the hatch preview, the side panel
 * and the 3D igloo (as a camera-facing sprite). Keeping one drawing keeps them consistent.
 */
export interface PetLook { hue?: number; hat?: string; eyes?: string; accessory?: string }

/** Pet preview, drawn as a small SVG so hats and accessories read as what they are. */
export const petSvg = (a: PetLook): string => {
  const hue = a.hue ?? 200
  const body = `hsl(${hue} 62% 66%)`, shade = `hsl(${hue} 55% 54%)`, light = `hsl(${hue} 80% 84%)`
  const ink = "#1d2b3f"
  const eyes =
    a.eyes === "sleepy"
      ? `<path d="M42 67q6 5 12 0M66 67q6 5 12 0" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>`
      : a.eyes === "star"
      ? [48, 72].map((x) => `<path transform="translate(${x} 66)" d="M0-6L1.8-1.9 6.3-1.9 2.6 1 4 5.6 0 2.8-4 5.6-2.6 1-6.3-1.9-1.8-1.9Z" fill="${ink}"/>`).join("")
      : [48, 72].map((x) => `<circle cx="${x}" cy="66" r="5" fill="${ink}"/><circle cx="${x - 1.6}" cy="64.2" r="1.6" fill="#fff"/>`).join("")
  const hats: Record<string, string> = {
    beanie: `<path d="M36 46c0-20 48-20 48 0z" fill="#e86a7a"/><rect x="33" y="42" width="54" height="9" rx="4.5" fill="#f4f1ea"/><circle cx="60" cy="31" r="5.5" fill="#f4f1ea"/>`,
    tophat: `<rect x="44" y="9" width="32" height="30" rx="2" fill="#263248"/><rect x="44" y="31" width="32" height="5" fill="#c9405a"/><ellipse cx="60" cy="40" rx="24" ry="4.5" fill="#263248"/>`,
    crown: `<path d="M41 44V26l9.5 9 9.5-13 9.5 13 9.5-9v18z" fill="#f2c14e" stroke="#d9a32f" stroke-width="1.5" stroke-linejoin="round"/>`,
    headphones: `<path d="M24 70V58c0-26 72-26 72 0v12" stroke="#4a5670" stroke-width="5" fill="none"/><rect x="17" y="62" width="11" height="18" rx="5" fill="#4a5670"/><rect x="92" y="62" width="11" height="18" rx="5" fill="#4a5670"/>`
  }
  const accs: Record<string, string> = {
    scarf: `<path d="M23 86q37 12 74 0v8q-37 12-74 0z" fill="#d94f5c"/><path d="M76 92l6 0 3 18-8 2z" fill="#c4434f"/>`,
    bowtie: `<path d="M60 92l-12-7v14zM60 92l12-7v14z" fill="#3f6fd8"/><circle cx="60" cy="92" r="3" fill="#2f5bc0"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
<ellipse cx="60" cy="108" rx="34" ry="5" fill="rgba(0,0,0,.12)"/>
<path d="M20 86c0-30 18-46 40-46s40 16 40 46c0 14-14 20-40 20s-40-6-40-20z" fill="${body}"/>
<path d="M28 90c4 8 16 12 32 12s28-4 32-12c-4 6-16 9-32 9s-28-3-32-9z" fill="${shade}"/>
<ellipse cx="46" cy="54" rx="9" ry="5" fill="${light}" opacity=".7"/>
${eyes}
<circle cx="40" cy="77" r="4.5" fill="#ff8fa3" opacity=".5"/><circle cx="80" cy="77" r="4.5" fill="#ff8fa3" opacity=".5"/>
<path d="M56 76q4 3 8 0" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>
${accs[a.accessory ?? ""] ?? ""}${hats[a.hat ?? ""] ?? ""}
</svg>`
}

