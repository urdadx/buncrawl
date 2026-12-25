import { Palette } from "@buncrawl/ui/components/icons";
import { queryModes } from "@buncrawl/ui/components/query-box";
import type { PlaygroundKind } from "@buncrawl/ui/lib/playground";

/** The playground's pages, in sidebar order. */
export const modes = [...queryModes, { id: "branding", label: "Branding", icon: Palette }] as const;

export const modeOf = (kind: PlaygroundKind) => modes.find((mode) => mode.id === kind)!;
