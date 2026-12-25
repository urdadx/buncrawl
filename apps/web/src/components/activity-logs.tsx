import { GlobeSpinner } from "@buncrawl/ui/components/globe-spinner";
import { Button, buttonVariants } from "@buncrawl/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@buncrawl/ui/components/dropdown-menu";
import {
  AltArrowDown,
  AltArrowLeft,
  AltArrowRight,
  Calendar,
  Download,
  Filter,
  Search,
} from "@buncrawl/ui/components/icons";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@buncrawl/ui/components/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@buncrawl/ui/components/table";
import type { PlaygroundKind } from "@buncrawl/ui/lib/playground";
import { cn } from "@buncrawl/ui/lib/utils";
import { type ComponentType, type ReactNode, useState } from "react";

import { ClearLogs } from "@/components/clear-logs";
import { iconButton } from "@/components/copy-button";
import { runsCsv, saveFile } from "@/lib/download";
import { type PastRun, type RunStatus, statusOf } from "@/lib/history";
import { modes } from "@/lib/modes";
import { usePlayground } from "@/lib/playground";
import { card, control } from "@/lib/site";

const PAGE_SIZE = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const endpoints = [
  { value: "all", label: "All endpoints" },
  ...modes.map((mode) => ({ value: mode.id as string, label: mode.label })),
];
const periods = [
  { value: "1", label: "Last 24 hours" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "all", label: "All time" },
];

const statusColor: Record<RunStatus | "running", string> = {
  completed: "text-green-ink",
  failed: "text-[#b42318]",
  stopped: "text-muted-foreground",
  running: "text-muted-foreground",
};

/** Every run made in this browser, newest first. */
export function ActivityLogs() {
  const { history, runs } = usePlayground();
  const [search, setSearch] = useState("");
  const [endpoint, setEndpoint] = useState("all");
  const [period, setPeriod] = useState("7");
  const [page, setPage] = useState(0);

  const text = search.trim().toLowerCase();
  const matches = (kind: PlaygroundKind, url: string, jobId?: string) =>
    (endpoint === "all" || endpoint === kind) &&
    (url.toLowerCase().includes(text) || Boolean(jobId?.toLowerCase().includes(text)));
  const since = period === "all" ? 0 : Date.now() - Number(period) * DAY_MS;
  const found = history.filter((run) => run.at >= since && matches(run.kind, run.url, run.jobId));
  const running = modes.flatMap(({ id }) => {
    const run = runs[id];
    return run.status === "running" && matches(id, run.url) ? [{ kind: id, url: run.url }] : [];
  });

  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = found.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  /** A new filter starts from its first page. */
  const filter = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(0);
  };

  return (
    <section aria-label="Activity logs" className={cn(card, "overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <InputGroup className="h-9 rounded-[4px] border-[#e5e7eb] bg-card shadow-none sm:w-72">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search by URL or job ID"
            placeholder="Search by URL or job ID"
            value={search}
            onChange={(event) => filter(setSearch)(event.target.value)}
            className="text-sm tracking-[-0.02em]"
          />
        </InputGroup>
        <Choice
          label="Endpoint"
          icon={Filter}
          options={endpoints}
          value={endpoint}
          onChange={filter(setEndpoint)}
        />
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Choice
            label="Period"
            icon={Calendar}
            options={periods}
            value={period}
            onChange={filter(setPeriod)}
          />
          <Button
            variant="secondary"
            disabled={found.length === 0}
            onClick={() => saveFile("buncrawl-activity.csv", "text/csv", runsCsv(found))}
            className={cn(control, "h-9 gap-2 px-3 hover:bg-[#e0ddd9]")}
          >
            <Download />
            Export CSV
          </Button>
          <ClearLogs />
        </div>
      </div>

      <Table className="sm:min-w-[860px] tracking-[-0.02em]">
        <TableHeader>
          <TableRow>
            {["Endpoint", "URL", "Status", "Result", "Duration", "Time"].map((name) => (
              <Heading key={name}>{name}</Heading>
            ))}
            <Heading className="text-right">Actions</Heading>
          </TableRow>
        </TableHeader>
        <TableBody>
          {current === 0 &&
            running.map((run) => (
              <TableRow key={run.kind}>
                <Endpoint kind={run.kind} />
                <TableCell className="max-w-36 sm:max-w-72 truncate" title={run.url}>
                  {run.url}
                </TableCell>
                <Status status="running" />
                <TableCell colSpan={4} />
              </TableRow>
            ))}
          {shown.map((run) => (
            <LogRow key={run.id} run={run} />
          ))}
          {found.length + running.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={7}
                className="py-16 text-center whitespace-normal text-muted-foreground"
              >
                {history.length === 0
                  ? "No runs yet. Try an endpoint and it shows up here."
                  : "No runs match these filters."}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <div className="flex items-center justify-between gap-4 border-t border-border p-3 pl-4 text-[13px] leading-[18px] text-muted-foreground">
        <p>
          Page {current + 1} of {pages}
          <span className="max-sm:hidden">. Runs and results are kept in this browser only.</span>
        </p>
        <div className="flex gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous page"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
            className={iconButton}
          >
            <AltArrowLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next page"
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
            className={iconButton}
          >
            <AltArrowRight />
          </Button>
        </div>
      </div>
    </section>
  );
}

function LogRow({ run }: { run: PastRun }) {
  const { reopen, hasResult, loadResult } = usePlayground();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const at = new Date(run.at);
  const available = hasResult(run) && !failed;

  async function download() {
    setLoading(true);
    try {
      const result = await loadResult(run);
      const host = new URL(run.url).hostname;
      saveFile(`${run.kind}-${host}.json`, "application/json", JSON.stringify(result, null, 2));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <TableRow className="hover:bg-[#fafaf9]">
      <Endpoint kind={run.kind} />
      <TableCell className="max-w-36 sm:max-w-72">
        <button
          type="button"
          onClick={() => reopen(run)}
          title={`Open ${run.url} in the playground`}
          className="block max-w-full cursor-pointer truncate rounded-[2px] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {run.url}
        </button>
      </TableCell>
      <Status status={statusOf(run)} />
      <TableCell className="max-w-56 truncate text-muted-foreground" title={run.summary}>
        {run.summary}
      </TableCell>
      <TableCell className="tabular-nums">{(run.elapsedMs / 1000).toFixed(1)}s</TableCell>
      <TableCell>
        <time dateTime={at.toISOString()} className="block leading-5">
          {at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          <span className="block text-muted-foreground">
            {at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
          </span>
        </time>
      </TableCell>
      <TableCell className="text-right">
        <span
          title={
            available
              ? "Download result as JSON"
              : run.ok
                ? "This result is no longer saved"
                : "This run has no result"
          }
        >
          <Button
            variant="outline"
            size="icon"
            aria-label={`Download the result of ${run.url}`}
            disabled={!available || loading}
            onClick={download}
            className={iconButton}
          >
            {loading ? <GlobeSpinner /> : <Download />}
          </Button>
        </span>
      </TableCell>
    </TableRow>
  );
}

const Heading = ({ className, children }: { className?: string; children: ReactNode }) => (
  <TableHead className={cn("text-xs text-muted-foreground uppercase", className)}>
    {children}
  </TableHead>
);

const Endpoint = ({ kind }: { kind: PlaygroundKind }) => (
  <TableCell className="font-code text-xs tracking-normal text-muted-foreground uppercase">
    /{kind}
  </TableCell>
);

const Status = ({ status }: { status: RunStatus | "running" }) => (
  <TableCell className={cn("font-code text-xs tracking-normal uppercase", statusColor[status])}>
    {status}
  </TableCell>
);

function Choice({
  label,
  icon: Icon,
  options,
  value,
  onChange,
}: {
  label: string;
  icon: ComponentType;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const chosen = options.find((option) => option.value === value)?.label;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${label}: ${chosen}`}
        className={cn(
          buttonVariants({ variant: "secondary" }),
          control,
          "h-9 cursor-pointer gap-2 px-3 hover:bg-[#e0ddd9]",
        )}
      >
        <Icon />
        {chosen}
        <AltArrowDown className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-40 rounded-[6px] p-1">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              closeOnClick
              className="cursor-pointer rounded-[4px] text-sm tracking-[-0.02em]"
            >
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
