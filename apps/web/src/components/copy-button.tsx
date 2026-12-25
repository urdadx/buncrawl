import { Button } from "@buncrawl/ui/components/button";
import { CheckCircleBold, Copy } from "@buncrawl/ui/components/icons";
import { copyText } from "@buncrawl/ui/lib/code";
import { useEffect, useState } from "react";

export const iconButton =
  "size-8 rounded-[4px] border-[#e5e7eb] bg-card text-foreground hover:bg-muted active:not-aria-[haspopup]:translate-y-0 [&_svg]:size-4";

export function CopyButton({ text, label }: { text: () => string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={copied ? "Copied" : label}
      title={label}
      onClick={async () => {
        await copyText(text());
        setCopied(true);
      }}
      className={iconButton}
    >
      {copied ? <CheckCircleBold className="text-ring" /> : <Copy />}
    </Button>
  );
}
