import { createFileRoute } from "@tanstack/react-router";

import { ActivityLogs } from "@/components/activity-logs";
import { PageHeader } from "@/components/page-header";

export const Route = createFileRoute("/activity")({
  head: () => ({ meta: [{ title: "Activity logs | buncrawl playground" }] }),
  component: ActivityPage,
});

function ActivityPage() {
  return (
    <>
      <PageHeader title="Activity logs" />
      <div className="p-4 lg:p-6">
        <ActivityLogs />
      </div>
    </>
  );
}
