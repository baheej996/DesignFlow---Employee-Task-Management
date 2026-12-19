"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  CheckSquare,
  ClipboardCheck,
  Columns3,
  Download,
  History as HistoryIcon,
  Inbox,
  Layers,
  Lock,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { ManagerInboxProvider, useManagerInboxState } from "./ManagerInbox";
import { lockPagesAction } from "@/app/unlock/actions";
import { isLockedPath } from "@/lib/page-lock-paths";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface AppShellProps {
  managerName: string;
  managerEmail: string;
  /** "designer" shows the read-only designer navigation. */
  variant?: "manager" | "designer";
  /** Shown under the logo, so a lead always sees whose data this is. */
  teamName?: string;
  /** Adds the All Teams page to the menu. */
  isOwner?: boolean;
  /** Use the full page width with slimmer side padding (task dashboard). */
  wide?: boolean;
  /** Server time of this page load (`Date.now()`), so a reused copy can be refreshed. */
  renderedAt?: number;
  children: React.ReactNode;
}

const MANAGER_NAV_ITEMS = [
  { href: "/", label: "Task Dashboard", icon: CheckSquare },
  { href: "/designer-board", label: "Team Board", icon: Columns3 },
  { href: "/erp-requests", label: "ERP Requests", icon: ClipboardCheck },
  { href: "/unassigned", label: "Unassigned Tasks", icon: Inbox },
  { href: "/history", label: "History", icon: HistoryIcon },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/performance", label: "Performance", icon: Trophy },
  { href: "/team", label: "My Team", icon: Users },
];

/** The most used pages, in the bar at the bottom of phone screens. */
const PHONE_BAR_ITEMS = [
  { href: "/", label: "Dashboard", icon: CheckSquare },
  { href: "/designer-board", label: "Board", icon: Columns3 },
  { href: "/erp-requests", label: "ERP", icon: ClipboardCheck },
  { href: "/unassigned", label: "Unassigned", icon: Inbox },
];

const OWNER_NAV_ITEM = { href: "/teams", label: "All Teams", icon: ShieldCheck };

const DESIGNER_NAV_ITEMS = [
  { href: "/", label: "My Tasks", icon: CheckSquare },
];

function isActivePath(pathname: string, href: string) {
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** A page whose data is older than this when shown is refreshed in the background. */
const STALE_AFTER_MS = 10_000;
/**
 * Smallest gap seen between this device's clock and a page's server time. It stands for
 * clock difference plus delivery time, so a page's age is its gap minus this.
 */
let smallestGap = Infinity;
/** Last background refresh of each path, so a page is never refreshed over and over. */
const lastRefresh = new Map<string, number>();

export function AppShell({
  managerName,
  managerEmail,
  variant = "manager",
  teamName = "Team Workload Hub",
  isOwner = false,
  wide = false,
  renderedAt,
  children,
}: AppShellProps) {
  const NAV_ITEMS =
    variant === "designer"
      ? DESIGNER_NAV_ITEMS
      : isOwner
        ? [...MANAGER_NAV_ITEMS, OWNER_NAV_ITEM]
        : MANAGER_NAV_ITEMS;
  const pathname = usePathname();
  const router = useRouter();
  const inbox = useManagerInboxState(variant === "manager");
  /** Items waiting for the manager, by menu link. */
  const waiting: Record<string, number> =
    variant === "manager"
      ? { "/erp-requests": inbox.requests.length, "/unassigned": inbox.unassignedCount }
      : {};
  const hasPhoneBar = variant === "manager";
  const onBarPage = PHONE_BAR_ITEMS.some((item) => isActivePath(pathname, item.href));
  const showLock = variant === "manager" && isLockedPath(pathname);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // Going back to a recent page reuses its stored copy (or one fetched ahead of time), so it
  // shows at once. When that copy isn't fresh, fetch the latest in the background; the page
  // stays on screen meanwhile.
  useEffect(() => {
    if (renderedAt === undefined) return;
    const now = Date.now();
    const gap = now - renderedAt;
    smallestGap = Math.min(smallestGap, gap);
    if (gap - smallestGap <= STALE_AFTER_MS) return;
    if (now - (lastRefresh.get(pathname) ?? 0) <= STALE_AFTER_MS) return;
    lastRefresh.set(pathname, now);
    router.refresh();
  }, [pathname, renderedAt, router]);

  useEffect(() => {
    function handleBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    }

    function handleAppInstalled() {
      setInstallPrompt(null);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  async function handleInstallClick() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
    }
  }

  const displayName =
    managerName || (variant === "designer" ? "Team Member" : "Manager");
  const initial = displayName.trim().charAt(0).toUpperCase() || "M";

  function renderSidebarBody(isCompact: boolean, onNavigate?: () => void) {
    return (
      <>
        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const count = waiting[item.href] ?? 0;
            const active = isActivePath(pathname, item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={
                  isCompact ? `${item.label}${count > 0 ? ` (${count} waiting)` : ""}` : undefined
                }
                aria-current={active ? "page" : undefined}
                className={`relative flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isCompact ? "justify-center" : "gap-3"
                } ${
                  active
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                {!isCompact ? (
                  <span className="truncate">{item.label}</span>
                ) : null}
                {count > 0 ? (
                  <CountBadge
                    count={count}
                    className={isCompact ? "absolute right-0.5 top-0.5" : "ml-auto"}
                  />
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 space-y-2.5">
          {installPrompt ? (
            <button
              type="button"
              onClick={handleInstallClick}
              title={isCompact ? "Install App" : undefined}
              className={`w-full inline-flex items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100 transition-colors cursor-pointer ${
                isCompact ? "" : "gap-2"
              }`}
            >
              <Download className="h-4 w-4 shrink-0" />
              {!isCompact ? <span>Install App</span> : null}
            </button>
          ) : null}

          <div
            className={`flex items-center rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2 ${
              isCompact ? "justify-center" : "gap-2.5"
            }`}
            title={isCompact ? `${displayName} (${managerEmail})` : undefined}
          >
            <span className="h-8 w-8 shrink-0 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center text-xs font-semibold">
              {initial}
            </span>
            {!isCompact ? (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-900 truncate leading-none">
                  {displayName}
                </p>
                <p className="text-[11px] text-slate-500 mt-1 truncate leading-none">
                  {managerEmail}
                </p>
              </div>
            ) : null}
          </div>

          {showLock ? (
            <form action={lockPagesAction}>
              <button
                type="submit"
                title={isCompact ? "Lock Pages" : "Lock this page again (needs the secret code to reopen)"}
                className={`w-full inline-flex items-center justify-center rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer ${
                  isCompact ? "" : "gap-2"
                }`}
              >
                <Lock className="h-4 w-4 shrink-0" />
                {!isCompact ? <span>Lock Pages</span> : null}
              </button>
            </form>
          ) : null}

          <form action="/auth/signout" method="post">
            <button
              type="submit"
              title={isCompact ? "Sign Out" : undefined}
              className={`w-full inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer ${
                isCompact ? "" : "gap-2"
              }`}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!isCompact ? <span>Sign Out</span> : null}
            </button>
          </form>
        </div>
      </>
    );
  }

  return (
    <ManagerInboxProvider value={inbox}>
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen shrink-0 border-r border-slate-200 bg-white transition-[width] duration-200 ${
          collapsed ? "w-[74px]" : "w-64"
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-slate-200 px-3.5 ${
            collapsed ? "justify-center" : "justify-between gap-2"
          }`}
        >
          <Link
            href="/"
            className="flex items-center gap-2.5 group min-w-0"
            title={collapsed ? `DesignFlow — ${teamName}` : undefined}
          >
            <div className="h-9 w-9 shrink-0 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs group-hover:bg-indigo-700 transition-colors">
              <Layers className="h-4.5 w-4.5" />
            </div>
            {!collapsed ? (
              <div className="min-w-0">
                <span className="text-sm font-semibold text-slate-900 tracking-tight block leading-none truncate">
                  DesignFlow
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block truncate">
                  {teamName}
                </span>
              </div>
            ) : null}
          </Link>

          {!collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {collapsed ? (
          <div className="px-3 pt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-full flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {renderSidebarBody(collapsed)}
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="flex h-14 items-center justify-between px-4 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {!hasPhoneBar ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Menu className="h-5 w-5" />
              </button>
            ) : null}

            <Link href="/" className="flex items-center gap-2 min-w-0">
              <div className="h-8 w-8 shrink-0 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <Layers className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <span className="text-sm font-semibold text-slate-900 tracking-tight block leading-none truncate">
                  DesignFlow
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block truncate">
                  {teamName}
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {installPrompt ? (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Install</span>
              </button>
            ) : null}
            {showLock ? (
              <form action={lockPagesAction}>
                <button
                  type="submit"
                  aria-label="Lock pages"
                  title="Lock pages"
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Lock</span>
                </button>
              </form>
            ) : null}
            <span
              title={`${displayName} (${managerEmail})`}
              className="h-8 w-8 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center text-xs font-semibold"
            >
              {initial}
            </span>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Bar */}
      {hasPhoneBar ? (
        <nav
          aria-label="Main pages"
          className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid h-15 grid-cols-5">
            {PHONE_BAR_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = isActivePath(pathname, href);
              const count = waiting[href] ?? 0;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={phoneBarItemClass(active)}
                >
                  <span className="relative">
                    <Icon className="h-5 w-5" />
                    {count > 0 ? (
                      <CountBadge count={count} className="absolute left-3 -top-2" />
                    ) : null}
                  </span>
                  <span>{label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
              className={`${phoneBarItemClass(!onBarPage)} cursor-pointer`}
            >
              <Menu className="h-5 w-5" />
              <span>More</span>
            </button>
          </div>
        </nav>
      ) : null}

      {/* Mobile Left Drawer */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white h-full shadow-xl border-r border-slate-200 pb-[env(safe-area-inset-bottom)]">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5"
              >
                <div className="h-8 w-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Layers className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-sm font-semibold text-slate-900 tracking-tight block leading-none">
                    DesignFlow
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">
                    {teamName}
                  </span>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            {renderSidebarBody(false, () => setMobileMenuOpen(false))}
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <main
        className={`flex-1 min-w-0 py-6 sm:py-8 ${
          hasPhoneBar ? "max-md:pb-[calc(5.25rem+env(safe-area-inset-bottom))]" : ""
        } ${
          wide ? "px-3 sm:px-4 lg:px-5" : "px-4 sm:px-6 lg:px-8"
        }`}
      >
        <div className={`mx-auto ${wide ? "max-w-[1800px]" : "max-w-7xl"}`}>
          {children}
        </div>
      </main>
    </div>
    </ManagerInboxProvider>
  );
}

function phoneBarItemClass(active: boolean) {
  return `flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] leading-none font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500 ${
    active ? "text-indigo-700" : "text-slate-600"
  }`;
}

/** Red count of waiting items, with a pulse so new work is noticed. */
function CountBadge({ count, className }: { count: number; className: string }) {
  return (
    <span className={`inline-flex ${className}`}>
      <span className="relative inline-flex">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-rose-500 opacity-60 animate-ping motion-reduce:hidden"
        />
        <span className="relative inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-semibold leading-none text-white">
          {count > 99 ? "99+" : count}
          <span className="sr-only"> waiting</span>
        </span>
      </span>
    </span>
  );
}
