import { SidebarInset, SidebarProvider } from "@buncrawl/ui/components/sidebar";
import { createRootRoute, HeadContent, Outlet, redirect } from "@tanstack/react-router";

import { AppSidebar } from "@/components/app-sidebar";
import { modes } from "@/lib/modes";
import { PlaygroundProvider } from "@/lib/playground";

export const Route = createRootRoute({
  component: RootComponent,
  // An address that doesn't exist: start at the first endpoint.
  notFoundComponent: () => null,
  beforeLoad: ({ location }) => {
    const page = location.pathname.replace(/^\/|\/$/g, "");
    if (page !== "activity" && !modes.some((mode) => mode.id === page))
      throw redirect({ to: "/scrape", replace: true });
  },
});

function RootComponent() {
  return (
    <PlaygroundProvider>
      <HeadContent />
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
    </PlaygroundProvider>
  );
}
