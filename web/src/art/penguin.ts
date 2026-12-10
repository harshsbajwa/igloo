/** The human avatar: a taller, rounded penguin in the same hand-drawn style as `petSvg`. */
export interface PenguinLook { hue?: number }

export const penguinSvg = (a: PenguinLook): string => {
  const hue = a.hue ?? 200
  const cap = `hsl(${hue} 62% 60%)`
  const ink = "#1d2b3f"
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">
<ellipse cx="60" cy="152" rx="32" ry="5" fill="rgba(0,0,0,.12)"/>
<path d="M60 144c-24 0-38-12-38-34 0-30 12-72 38-72s38 42 38 72c0 22-14 34-38 34z" fill="#34445f"/>
<path d="M30 120c4 14 16 20 30 20s26-6 30-20c-4 8-16 12-30 12s-26-4-30-12z" fill="#27354e"/>
<path d="M60 144c-18 0-28-8-28-26 0-20 8-42 28-42s28 22 28 42c0 18-10 26-28 26z" fill="#f4f1ea"/>
<path d="M26 86c-12 12-14 32-8 40 8-6 12-22 14-36z" fill="#27354e"/>
<path d="M94 86c12 12 14 32 8 40-8-6-12-22-14-36z" fill="#27354e"/>
<ellipse cx="46" cy="56" rx="8" ry="4.5" fill="#fff" opacity=".18"/>
<circle cx="49" cy="66" r="5" fill="#fff"/><circle cx="71" cy="66" r="5" fill="#fff"/>
<circle cx="50" cy="67" r="3" fill="${ink}"/><circle cx="70" cy="67" r="3" fill="${ink}"/>
<circle cx="40" cy="79" r="4.5" fill="#ff8fa3" opacity=".5"/><circle cx="80" cy="79" r="4.5" fill="#ff8fa3" opacity=".5"/>
<path d="M53 73q7-2 14 0q-2 9-7 9q-5 0-7-9z" fill="#f2a03d"/>
<ellipse cx="46" cy="150" rx="11" ry="5" fill="#f2a03d"/><ellipse cx="74" cy="150" rx="11" ry="5" fill="#f2a03d"/>
<path d="M34 50c0-26 52-26 52 0z" fill="${cap}"/><rect x="32" y="46" width="56" height="9" rx="4.5" fill="#f4f1ea"/><circle cx="60" cy="27" r="5.5" fill="#f4f1ea"/>
</svg>`
}
