import { usePageTitle } from '../lib/use-page-title';
import { generationVisible } from '../lib/generation-ui';
import { Outlet, Link, useLocation, useNavigate } from "react-router";
import { FlaskConical, BarChart3, GitMerge, ClipboardList, LogOut, Lightbulb, ChevronDown, Settings, FileText, FolderKanban, Menu, BookOpenText } from "lucide-react";
import { useEffect, useRef, type FocusEvent } from "react";
import { useAuth } from "../contexts/auth-context";
import { useFoodType } from "../contexts/food-type-context";
import { parseBatchSelection } from "../lib/project-identity";
import { useImportBatches, usePendingImports, useProjects, useWorkspaceSettings } from "../lib/hooks";
import { currentPathToJourneyStep, legacyWorkflowPathToStep, projectPath } from "../lib/project-journey-routes";
import { resolveAdminWorkflowProjectId } from "../lib/project-switcher";
import { ConsentGate } from "./consent-gate";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { TenantOrNfiLogo } from "./nfi-brand";
import { ProjectSwitcher } from "./project-switcher";
import { applyBrandTheme } from "../lib/brand-theme";
import { resolveWorkspaceBrandIdentity } from "../lib/nfi-brand";

export function MainLayout() {
  const header = useRef<HTMLElement>(null);

  // Shift+Tab can land behind the sticky header without triggering native scrolling.
  function revealFocusedControl(event: FocusEvent<HTMLElement>) {
    const target = event.target;
    if (!header.current || !event.currentTarget.contains(target) || !target.matches(':focus-visible')) return;
    const bounds = target.getBoundingClientRect();
    if (bounds.top < header.current.getBoundingClientRect().bottom + 4 || bounds.bottom > window.innerHeight - 4) {
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
  }

  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { subCategory } = useFoodType();
  const { data: workspaceSettings } = useWorkspaceSettings();
  const { data: navImportBatches = [] } = useImportBatches(user?.role === 'admin');
  const { data: navProjects = [] } = useProjects(user?.role === 'admin');
  const shouldPollPendingImports = location.pathname === '/stage1'
    || currentPathToJourneyStep(location.pathname) === 'data';
  const { data: pendingImports = [] } = usePendingImports(
    user?.role === 'admin',
    { pollIntervalMs: shouldPollPendingImports ? 30_000 : false },
  );

  // The public demo is an NFI product demonstration, not a fictional tenant
  // brand. Its workspace name remains visible in context while the shell uses
  // the same NFI identity as the primary workspace.
  const brandIdentity = resolveWorkspaceBrandIdentity({
    workspaceName: workspaceSettings?.workspaceName,
    organizationName: workspaceSettings?.organizationName,
    organizationSlug: user?.orgSlug,
    demoModeEnabled: workspaceSettings?.demoModeEnabled,
    logoUrl: workspaceSettings?.logoUrl,
    primaryColor: workspaceSettings?.primaryColor,
    accentColor: workspaceSettings?.accentColor,
  });
  const brandLogo = brandIdentity.logoUrl;
  const brandName = brandIdentity.workspaceName;
  const brandPrimaryColor = brandIdentity.primaryColor;
  const brandAccentColor = brandIdentity.accentColor;

  // Drive the complete global tenant palette from the workspace record so
  // actions, focus states, navigation, and surfaces share one brand language.
  useEffect(() => {
    applyBrandTheme(document.documentElement.style, {
      primaryColor: brandPrimaryColor,
      accentColor: brandAccentColor,
    });
    return () => applyBrandTheme(document.documentElement.style);
  }, [brandPrimaryColor, brandAccentColor]);

  const activeAdminNavPath = (pathname: string) => {
    const normalized = pathname.replace(/\/+$/, '') || '/';
    const projectStep = normalized.match(/^\/project\/[^/]+(?:\/([^/]+))?(?:\/[^/]+)?$/)?.[1] ?? null;

    if (projectStep) {
      switch (projectStep) {
        case 'data':
          return '/stage1';
        case 'studies':
          return '/admin';
        case 'responses':
          return '/admin';
        case 'insights':
          return '/survey-analysis';
        case 'decision':
          return '/decision';
        case 'concept':
          return '/concept-testing';
        case 'report':
          return '/reports';
        default:
          return '/project';
      }
    }

    if (normalized === '/' || normalized === '/project') return '/';
    if (/^\/project\/[^/]+$/.test(normalized)) return '/';
    if (normalized === '/report' || normalized === '/commercialization-report') return '/reports';
    return normalized;
  };

  const isActive = (path: string) => {
    if (user?.role === 'admin') return activeAdminNavPath(location.pathname) === path;
    if (path !== "/" && location.pathname.startsWith(path)) return true;
    return false;
  };

  const getPanelistNavItems = () => [
    { path: "/panelist", label: "Tasting inbox", icon: ClipboardList },
  ];

  const selectedNavBatchId = parseBatchSelection(subCategory);
  const routeProjectId = location.pathname.match(/^\/project\/([^/]+)/)?.[1] ?? null;
  const selectedProjectId = resolveAdminWorkflowProjectId({
    routeProjectId,
    selectedBatchId: selectedNavBatchId,
    projects: navProjects,
    batches: navImportBatches,
  });
  const getAdminNavItems = () => [
    { path: "/",               label: "Overview",  icon: FolderKanban },
    { path: "/stage1",         label: "Data",      icon: FlaskConical },
    { path: "/admin",          label: "Studies",   icon: ClipboardList },
    { path: "/survey-analysis", label: "Insights", icon: BarChart3 },
    { path: "/decision",       label: "Decision",  icon: GitMerge },
    ...(generationVisible ? [
      { path: "/concept-testing", label: "Concept",  icon: Lightbulb },
      { path: "/reports",        label: "Report",    icon: FileText },
    ] : []),
    { path: "/literature",      label: "Literature", icon: BookOpenText },
  ];
  const navItems = user?.role === 'admin' ? getAdminNavItems() : getPanelistNavItems();
  const activeNavItem = navItems.find(item => isActive(item.path)) ?? navItems[0];
  const ActiveNavIcon = activeNavItem?.icon;
  const adminNavTarget = (path: string) => {
    if (!selectedProjectId) return path;
    if (path === '/') return '/';
    const step = legacyWorkflowPathToStep(path);
    return step ? projectPath(selectedProjectId, step) : path;
  };

  useEffect(() => {
    if (user?.role === 'panelist' && location.pathname === '/') navigate('/panelist');
  }, [user, location.pathname, navigate]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const focusedTasting = user?.role === 'panelist' && /^\/(questionnaire|multi-sample)\//.test(location.pathname)
    && (!(workspaceSettings?.requirePanelistConsent ?? true) || !!user.consentAcceptedAt);
  usePageTitle(focusedTasting ? 'Tasting questionnaire'
    : location.pathname === '/settings' ? 'Settings'
    : location.pathname === '/panelist/profile' ? 'Panelist profile'
    : location.pathname.startsWith('/questionnaire-info/') || location.pathname.startsWith('/multi-sample-info/') ? 'Tasting instructions'
    : activeNavItem?.label ?? 'Workspace');
  if (focusedTasting) return <main className="tenant-brand-surface min-h-screen bg-slate-50 px-2 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6"><Outlet key={location.pathname}/></main>;

  return (
    <div className="tenant-brand-surface min-h-screen">
      <header ref={header} className="sticky top-0 z-50 border-b border-[var(--brand-border)] bg-white">
        <div className="mx-auto max-w-[1600px] px-4 sm:px-6">

          {/* Top bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--brand-border)] py-3">
            <Link to={user?.role === 'panelist' ? '/panelist' : '/'} className="flex items-center gap-2.5 hover:opacity-75 transition-opacity">
              <TenantOrNfiLogo
                logoUrl={brandLogo}
                organizationName={brandName}
                tenant={!brandIdentity.usesNfiBrand}
                markSize={36}
                monochromeMark
                textClassName="text-slate-700 [&_div]:text-xs"
              />
            </Link>

            <div className="flex min-w-0 max-w-full items-center justify-end gap-2 sm:flex-wrap sm:gap-4">
              {user?.role === 'admin' && <ProjectSwitcher />}
              <div className="hidden text-right sm:block">
                <div className="text-sm font-semibold text-slate-900">{user?.name}</div>
                <div className="text-xs text-slate-500">
                  {user?.role === 'panelist' ? `Panelist ${user?.panelistId ?? ''}` : 'Administrator'}
                </div>
              </div>
              {user?.role === 'admin' && (
                <Link
                  to="/settings"
                  title="Settings"
                  aria-label="Settings"
                  className="flex size-11 shrink-0 items-center justify-center rounded-md border border-[var(--brand-border)] text-slate-500 transition-colors hover:bg-[var(--brand-soft)] hover:text-[var(--brand-strong)]"
                  style={{
                    background: isActive('/settings') ? 'var(--brand-soft)' : undefined,
                    color: isActive('/settings') ? 'var(--brand)' : undefined,
                  }}
                >
                  <Settings className="size-4" />
                </Link>
              )}
              <button
                onClick={handleLogout}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-[var(--brand-border)] px-3 py-1.5 text-sm text-slate-500 transition-colors hover:bg-[var(--brand-soft)] hover:text-[var(--brand-strong)]"
              >
                <LogOut className="size-3.5" />
                <span className="max-[370px]:sr-only">Sign out</span>
              </button>
            </div>
          </div>

          {/* Nav row */}
          <div className="flex items-center justify-between gap-3 py-2 md:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex max-w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
                  aria-label="Open main navigation"
                >
                  <Menu className="size-4 shrink-0" />
                  {ActiveNavIcon && <ActiveNavIcon className="size-4 shrink-0 text-slate-500" />}
                  <span className="truncate">{activeNavItem?.label ?? 'Menu'}</span>
                  <ChevronDown className="size-4 shrink-0 text-slate-500" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-[min(20rem,calc(100vw-2rem))]">
                <DropdownMenuLabel>Main navigation</DropdownMenuLabel>
                {navItems.map(item => {
                  const Icon = item.icon;
                  const active = isActive(item.path);
                  return (
                    <DropdownMenuItem key={item.path} asChild className={active ? 'bg-slate-50 text-slate-900' : undefined}>
                      <Link
                        to={user?.role === 'admin' ? adminNavTarget(item.path) : item.path}
                        className="flex w-full items-center gap-2"
                      >
                        {Icon && <Icon className="size-4" />}
                        <span className="flex-1">{item.label}</span>
                        {item.path === '/stage1' && pendingImports.length > 0 && (
                          <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--brand)] px-1 text-xs font-bold leading-none text-[var(--primary-foreground)]">
                            {pendingImports.length > 9 ? '9+' : pendingImports.length}
                          </span>
                        )}
                      </Link>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <nav aria-label="Main navigation" className="hidden w-full items-stretch overflow-x-auto md:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.path);
              return (
                <Link
                  key={item.path}
                  to={user?.role === 'admin' ? adminNavTarget(item.path) : item.path}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-12 min-w-24 flex-1 items-center justify-center gap-2 border-b-2 border-transparent px-4 py-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand)]/20 ${active ? 'font-semibold' : 'font-normal text-slate-500 hover:bg-[var(--brand-canvas)] hover:text-slate-800'}`}
                  style={active ? { color: 'var(--brand-strong)', backgroundColor: 'var(--brand-soft)', borderBottomColor: 'var(--brand)' } : undefined}
                >
                  {Icon && <Icon className="size-4 shrink-0" />}
                  {item.label}
                  {item.path === '/stage1' && pendingImports.length > 0 && (
                    <span className="ml-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--brand)] px-1 text-xs font-bold leading-none text-[var(--primary-foreground)]">
                      {pendingImports.length > 9 ? '9+' : pendingImports.length}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px] items-start px-4 py-6 sm:px-6 lg:py-8">
        <main className="flex-1 min-w-0" onFocusCapture={revealFocusedControl}>
          {/* Incomplete profiles are routed to setup, which collects research consent. */}
          {user?.role === 'panelist' && user.profileCompletedAt && user.eligibilityCompletedAt && location.pathname !== '/panelist/profile' && (workspaceSettings?.requirePanelistConsent ?? true) && !user.consentAcceptedAt ? <ConsentGate /> : <Outlet />}
        </main>
      </div>
    </div>
  );
}
