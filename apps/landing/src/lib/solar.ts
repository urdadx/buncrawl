// Solar icons (the landing page's icon pack), inlined as SVG at build time.
// Use the -linear (outline) or -bold styles only.
import solar from "@iconify-json/solar/icons.json";

export function solarSvg(name: string, cls = "size-5"): string {
  const icon = (solar.icons as Record<string, { body: string }>)[name];
  if (!icon) throw new Error(`Unknown Solar icon: ${name}`);
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${icon.body}</svg>`;
}
