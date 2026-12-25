import { EXAMPLE_URL, QueryBox, queryModes, Segmented } from "@buncrawl/ui/components/query-box";
import {
  defaultPlaygroundOptions,
  type QueryMode,
  type PlaygroundOptions,
  URL_ERROR,
  websiteUrl,
} from "@buncrawl/ui/lib/playground";
import { QuerySettings } from "@/components/QuerySettings";
import { PLAYGROUND_URL } from "@/lib/playground";
import { useState } from "react";

// The hero's query box: pick a mode and its settings here, then Run opens the playground (apps/web),
// which starts the request.

export function QueryConsole() {
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<QueryMode>("scrape");
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<PlaygroundOptions>(defaultPlaygroundOptions);

  function submit() {
    const target = websiteUrl(url || EXAMPLE_URL);
    setError(target ? null : URL_ERROR);
    if (!target) return;
    const link = new URL(`${PLAYGROUND_URL}/${mode}`, window.location.href);
    link.searchParams.set("url", target);
    link.searchParams.set("options", JSON.stringify(options[mode]));
    link.searchParams.set("run", "true");
    window.location.assign(link);
  }

  return (
    <QueryBox
      label={`Website to ${mode}`}
      value={url}
      onChange={(value) => {
        setUrl(value);
        setError(null);
      }}
      onSubmit={submit}
      error={error}
    >
      <Segmented
        label="Mode"
        value={mode}
        onChange={setMode}
        options={queryModes.map((m) => ({
          value: m.id,
          tip: m.tip,
          label: (
            <>
              <m.icon aria-hidden="true" />
              {m.label}
            </>
          ),
        }))}
      />
      <QuerySettings mode={mode} options={options} onChange={setOptions} />
    </QueryBox>
  );
}
