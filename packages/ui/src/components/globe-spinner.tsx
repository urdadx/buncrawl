import { cn } from "@buncrawl/ui/lib/utils";
import type { SVGProps } from "react";

const TURN_SECONDS = 2.4;
const MERIDIANS = 3;

/**
 * Loading indicator: Solar's outline globe, turning on its axis. Each meridian crosses the front
 * from the left edge to the right one; with reduced motion they stand still.
 */
export function GlobeSpinner({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      aria-hidden="true"
      className={cn("shrink-0", className)}
      {...props}
    >
      <circle cx="12" cy="12" r="10" vectorEffect="non-scaling-stroke" />
      <path d="M2 12H22" vectorEffect="non-scaling-stroke" />
      {Array.from({ length: MERIDIANS }, (_, i) => (
        <path
          key={i}
          d="M12 2a10 10 0 0 1 0 20"
          vectorEffect="non-scaling-stroke"
          className="globe-meridian"
          style={{
            animationDuration: `${TURN_SECONDS}s`,
            // Half a step in, so a globe standing still shows them evenly spread.
            animationDelay: `${(-TURN_SECONDS * (i + 0.5)) / MERIDIANS}s`,
          }}
        />
      ))}
    </svg>
  );
}
