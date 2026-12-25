"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@buncrawl/ui/lib/utils";

// shadcn's switch in exa's shape: a rounded rectangle with a square thumb, green when on
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "relative inline-flex h-5 w-[34px] shrink-0 items-center rounded-[6px] bg-[#dcdad7] p-[3px] transition-colors duration-150 outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-checked:bg-[#46a818] data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="size-3.5 rounded-[4px] bg-white transition-transform duration-150 data-checked:translate-x-[14px] motion-reduce:transition-none"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
