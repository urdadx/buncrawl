import { buttonVariants } from "@buncrawl/ui/components/button";
import { ArrowRightUp, Book, History, ServerSquare } from "@buncrawl/ui/components/icons";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@buncrawl/ui/components/sidebar";
import { cn } from "@buncrawl/ui/lib/utils";
import { Link, useLocation } from "@tanstack/react-router";

import { GitHubLogo } from "@/components/brand-logos";
import { modes } from "@/lib/modes";
import { usePlayground } from "@/lib/playground";
import { control, site } from "@/lib/site";

const item =
  "h-9 gap-2.5 rounded-[4px] px-2.5 text-[15px] tracking-[-0.02em] text-muted-foreground data-active:text-foreground [&_svg]:size-[18px]";
const groupLabel = "px-2.5 text-[13px] font-medium tracking-[-0.01em] text-muted-foreground";

const resources = [
  { label: "Docs", href: site.docs, icon: Book },
  { label: "Self-hosting", href: site.selfHosting, icon: ServerSquare },
  { label: "GitHub", href: site.github, icon: GitHubLogo },
];

export function AppSidebar() {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  const { runs } = usePlayground();

  return (
    <Sidebar>
      <SidebarHeader className="h-14 flex-row items-center justify-between pr-2 pl-4">
        <a
          href={site.home}
          className="flex w-fit items-center gap-2 rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="buncrawl home"
        >
          <span className="grid size-5 place-items-center bg-primary" aria-hidden="true">
            <span className="size-2 bg-foreground" />
          </span>
          <span className="font-display text-[26px] leading-none">buncrawl</span>
        </a>
        <SidebarTrigger className="rounded-[4px] text-muted-foreground [&_svg]:size-5" />
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className={groupLabel}>Endpoints</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {modes.map((mode) => (
                <SidebarMenuItem key={mode.id}>
                  <SidebarMenuButton
                    isActive={pathname.startsWith(`/${mode.id}`)}
                    onClick={() => setOpenMobile(false)}
                    className={item}
                    render={<Link to={`/${mode.id}`} />}
                  >
                    <mode.icon />
                    <span>{mode.label}</span>
                    {runs[mode.id].status === "running" && (
                      <i className="ml-auto size-1.5 shrink-0 animate-pulse rounded-full bg-[#46a818]">
                        <span className="sr-only">Running</span>
                      </i>
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className={groupLabel}>Management</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={pathname.startsWith("/activity")}
                  onClick={() => setOpenMobile(false)}
                  className={item}
                  render={<Link to="/activity" />}
                >
                  <History />
                  <span>Activity logs</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className={groupLabel}>Resources</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {resources.map((link) => (
                <SidebarMenuItem key={link.label}>
                  <SidebarMenuButton
                    className={item}
                    render={
                      <a href={link.href} target="_blank" rel="noopener">
                        <link.icon />
                        <span>{link.label}</span>
                        <ArrowRightUp className="ml-auto size-4!" />
                      </a>
                    }
                  />
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-3">
        <div className="rounded-[8px] border border-[#e5e7eb] p-3">
          <p className="text-sm font-medium tracking-[-0.02em]">Need bigger crawls?</p>
          <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
            Run Buncrawl on your own server, without the playground's limits.
          </p>
          <a
            href={site.quickstart}
            className={cn(buttonVariants(), control, "mt-3 h-8 w-full hover:bg-[#6cc832]")}
          >
            Get started
          </a>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
