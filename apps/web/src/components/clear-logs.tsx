import { Button } from "@buncrawl/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@buncrawl/ui/components/dialog";
import { TrashBin } from "@buncrawl/ui/components/icons";
import { cn } from "@buncrawl/ui/lib/utils";

import { usePlayground } from "@/lib/playground";
import { control } from "@/lib/site";

/** Deletes every run and saved result, after asking: they can't be brought back. */
export function ClearLogs() {
  const { history, clearHistory } = usePlayground();
  return (
    <Dialog>
      <DialogTrigger
        disabled={history.length === 0}
        render={
          <Button
            variant="secondary"
            className={cn(control, "h-9 gap-2 px-3 hover:bg-[#e0ddd9]")}
          />
        }
      >
        <TrashBin />
        Clear all
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="gap-0 rounded-[8px] p-5 text-sm tracking-[-0.02em] sm:max-w-[400px]"
      >
        <DialogTitle className="text-base font-medium">Clear all activity?</DialogTitle>
        <DialogDescription className="mt-1.5 text-sm leading-5 text-muted-foreground">
          This deletes every run and saved result from this browser, for all endpoints. It can't be
          undone.
        </DialogDescription>
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose
            render={
              <Button variant="secondary" className={cn(control, "h-9 px-3 hover:bg-[#e0ddd9]")} />
            }
          >
            Cancel
          </DialogClose>
          <DialogClose
            onClick={() => clearHistory()}
            render={
              <Button
                className={cn(control, "h-9 bg-[#b42318] px-3 text-white hover:bg-[#912018]")}
              />
            }
          >
            Clear all
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
