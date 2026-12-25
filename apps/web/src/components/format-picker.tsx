import { Camera, CheckCircleBold } from "@buncrawl/ui/components/icons";
import { type PlaygroundFormat, playgroundFormats } from "@buncrawl/ui/lib/playground";
import { cn } from "@buncrawl/ui/lib/utils";
import type { ReactNode } from "react";

// The scrape outputs as pictures of what each one returns; any number can be picked.

const Line = ({ className }: { className: string }) => (
  <span className={cn("block h-[3px] rounded-full bg-[#dcdad7]", className)} />
);

const Sheet = ({ className, children }: { className?: string; children: ReactNode }) => (
  <span
    className={cn(
      "block w-[78%] rounded-[4px] border border-[#e5e7eb] bg-card p-2.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]",
      className,
    )}
  >
    {children}
  </span>
);

const pictures: Record<PlaygroundFormat, ReactNode> = {
  markdown: (
    <Sheet className="space-y-[5px]">
      <span className="block h-1 w-5 rounded-full bg-[#5c5a57]" />
      <Line className="w-full" />
      <Line className="w-4/5" />
      <Line className="w-3/5" />
    </Sheet>
  ),
  html: (
    <Sheet className="font-code text-[10px] leading-[15px] tracking-normal whitespace-pre text-muted-foreground">
      {"<html>\n <body> …\n</html>"}
    </Sheet>
  ),
  links: (
    <span className="block w-[70%] space-y-2.5">
      {["w-full", "w-4/5", "w-11/12"].map((width) => (
        <span key={width} className="flex items-center gap-2">
          <span className="size-1 shrink-0 rounded-full bg-[#5c5a57]" />
          <Line className={width} />
        </span>
      ))}
    </span>
  ),
  screenshots: (
    <Sheet className="relative p-0">
      <span className="flex gap-[3px] border-b border-[#e5e7eb] px-2 py-1.5">
        {[0, 1, 2].map((dot) => (
          <span key={dot} className="size-[3px] rounded-full bg-[#dcdad7]" />
        ))}
      </span>
      <span className="block space-y-[5px] p-2">
        <Line className="w-1/2" />
        <span className="block h-3.5 rounded-[2px] bg-muted" />
      </span>
      <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-[#5c5a57] text-white">
        <Camera className="size-2.5" />
      </span>
    </Sheet>
  ),
};

export function FormatPicker({
  value,
  onChange,
}: {
  value: PlaygroundFormat[];
  onChange: (formats: PlaygroundFormat[]) => void;
}) {
  const chosen = new Set(value);
  return (
    <div className="@container">
      <div role="group" aria-label="Outputs" className="grid grid-cols-2 gap-2 @md:grid-cols-4">
        {playgroundFormats.map((format) => {
          const on = chosen.has(format.id);
          // The API needs at least one format, so the last one stays on.
          const last = on && chosen.size === 1;
          return (
            <button
              key={format.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              aria-disabled={last || undefined}
              title={last ? "At least one output stays on" : format.hint}
              onClick={() => {
                if (last) return;
                onChange(
                  playgroundFormats
                    .map((f) => f.id)
                    .filter((id) => (id === format.id ? !on : chosen.has(id))),
                );
              }}
              className="group min-w-0 cursor-pointer rounded-[6px] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span
                className={cn(
                  "relative grid h-[84px] place-items-center rounded-[6px] border transition-colors duration-150",
                  on
                    ? "border-[#46a818] bg-green-tint"
                    : "border-transparent bg-muted group-hover:bg-secondary",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid w-full place-items-center transition-opacity",
                    !on && "opacity-70",
                  )}
                >
                  {pictures[format.id]}
                </span>
                {on && (
                  <CheckCircleBold className="absolute top-1 right-1 size-[18px] text-[#46a818]" />
                )}
              </span>
              <span
                className={cn(
                  "mt-1.5 block px-0.5 text-sm leading-5 font-medium tracking-[-0.02em]",
                  !on && "text-muted-foreground",
                )}
              >
                {format.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
