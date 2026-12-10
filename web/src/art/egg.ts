/** A speckled egg for hatching, in the same style as `petSvg`. `cracked` adds a zigzag crack. */
export const eggSvg = (hue: number, cracked: boolean): string => {
  const speck = `hsl(${hue} 55% 60%)`
  const dots = [[48, 46, 3], [70, 58, 3.5], [56, 76, 3], [78, 82, 2.5], [42, 70, 2.5], [64, 38, 2.5], [52, 94, 2.5]]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${speck}" opacity=".75"/>`)
    .join("")
  const crack = cracked
    ? `<path d="M30 62l10 8 8-10 10 10 8-10 10 10 8-8 8 8" stroke="#1d2b3f" stroke-width="2.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`
    : ""
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
<ellipse cx="60" cy="108" rx="30" ry="5" fill="rgba(0,0,0,.12)"/>
<path d="M60 12c24 0 38 38 38 66 0 20-16 30-38 30S22 98 22 78c0-28 14-66 38-66z" fill="#f6efe2"/>
<path d="M28 90c4 10 16 16 32 16s28-6 32-16c-4 8-16 11-32 11s-28-3-32-11z" fill="#e3d6bf"/>
<ellipse cx="46" cy="40" rx="7" ry="11" fill="#fff" opacity=".6" transform="rotate(-20 46 40)"/>
${dots}${crack}
</svg>`
}
