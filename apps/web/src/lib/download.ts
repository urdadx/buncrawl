import { type PastRun, statusOf } from "@/lib/history";

export function saveFile(name: string, type: string, text: string) {
  const href = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Page titles come from other sites, so a cell must not start a formula when a sheet opens it. */
function cell(value: string | number): string {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : `${value}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function runsCsv(runs: PastRun[]): string {
  const rows = runs.map((run) => [
    run.kind,
    run.url,
    statusOf(run),
    run.summary,
    Math.round(run.elapsedMs),
    new Date(run.at).toISOString(),
    run.jobId ?? "",
  ]);
  return [["endpoint", "url", "status", "result", "duration_ms", "time", "job_id"], ...rows]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}
