import { useId } from "react";

// shared by How it works and Performance
export function Grain() {
  const id = useId().replace(/:/g, "");
  // film grain like Deepgram's cards: one pixel-fine, colourless noise with both light and dark
  // specks, contrast pushed so it reads, laid over the colour. Overlay leaves near-white alone, so
  // the grain fades out on its own where the card fades to white behind the text. Drawn once.
  return (
    <svg className="pointer-events-none absolute inset-0 size-full opacity-[0.7] mix-blend-overlay" aria-hidden="true">
      <filter id={`g${id}`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="1" seed="7" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer>
          <feFuncR type="linear" slope="3" intercept="-1" />
          <feFuncG type="linear" slope="3" intercept="-1" />
          <feFuncB type="linear" slope="3" intercept="-1" />
          <feFuncA type="linear" slope="0" intercept="1" />
        </feComponentTransfer>
      </filter>
      <rect width="100%" height="100%" filter={`url(#g${id})`} />
    </svg>
  );
}
