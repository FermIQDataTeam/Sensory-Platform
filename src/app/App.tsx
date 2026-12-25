import { useState } from "react";
import { RouterProvider } from "react-router";
import { router } from "./routes.tsx";
import { AuthProvider, useAuth } from "./contexts/auth-context.tsx";
import { FoodTypeProvider } from "./contexts/food-type-context.tsx";
import { LoginPage } from "./components/login-page.tsx";
import { SignupPage } from "./components/signup-page.tsx";
import { ResetPasswordPage } from "./components/reset-password-page.tsx";
import { PendingAdminAccessPage } from "./components/pending-admin-access-page.tsx";
import { PublicWorkspaceError } from "./components/public-workspace-error.tsx";
import { usePublicWorkspaceConfig } from "./lib/hooks.ts";
import { getTenantSlug } from "./lib/tenant.ts";

function AppContent() {
  const { isAuthenticated, isPasswordRecovery, loading, user } = useAuth();
  const {
    data: workspaceConfig,
    error: workspaceConfigError,
    isFetching: workspaceConfigFetching,
    isLoading: workspaceConfigLoading,
    refetch: refetchWorkspaceConfig,
  } = usePublicWorkspaceConfig();
  const tenantSlug = getTenantSlug();
  const allowPanelistSignup = !tenantSlug || tenantSlug === 'nfi';
  const [signup, setSignup] = useState<'company' | 'panelist' | null>(() =>
    allowPanelistSignup && window.location.pathname === '/' && new URLSearchParams(window.location.search).get('signup') === 'panelist'
      ? 'panelist' : null,
  );
  function closeSignup() {
    const url = new URL(window.location.href);
    if (url.searchParams.get('signup') === 'panelist') {
      url.searchParams.delete('signup');
      window.history.replaceState(window.history.state, '', url);
    }
    setSignup(null);
  }
  const isPublicLegalRoute = ['/privacy', '/terms', '/panelist-consent'].includes(window.location.pathname);
  const isPublicKitRoute = window.location.pathname === '/join' || window.location.pathname.startsWith('/join/');
  const allowSelfSignup = workspaceConfig?.allowSelfSignup ?? false;
  const publicBranding = workspaceConfig ? {
    workspaceName: workspaceConfig.workspaceName,
    logoUrl: workspaceConfig.logoUrl ?? null,
    primaryColor: workspaceConfig.primaryColor ?? null,
    accentColor: workspaceConfig.accentColor ?? null,
  } : undefined;

  // Do not render the default NFI login while a tenant's public brand is still
  // resolving. That creates a misleading cross-brand flash on cold loads.
  if (loading || (!isAuthenticated && workspaceConfigLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-slate-500 text-sm">Loading...</div>
      </div>
    );
  }

  if (isPasswordRecovery) return <ResetPasswordPage branding={publicBranding} />;

  if (isPublicLegalRoute || isPublicKitRoute) return <RouterProvider router={router} />;

  if (!isAuthenticated && tenantSlug && workspaceConfigError) {
    return (
      <PublicWorkspaceError
        workspaceSlug={tenantSlug}
        retrying={workspaceConfigFetching}
        onRetry={() => { void refetchWorkspaceConfig(); }}
      />
    );
  }

  if (!isAuthenticated) {
    if (signup && (signup === 'panelist' ? allowPanelistSignup : allowSelfSignup)) {
      return <SignupPage panelist={signup === 'panelist'} onBack={closeSignup} branding={publicBranding} />;
    }
    return (
      <LoginPage
        onPanelistSignup={allowPanelistSignup ? () => setSignup('panelist') : undefined}
        onSignup={allowSelfSignup ? () => setSignup('company') : undefined}
        branding={publicBranding}
      />
    );
  }

  if (user?.role === 'pending_admin') return <PendingAdminAccessPage />;

  return <RouterProvider router={router} />;
}

export default function App() {
  return (
    <AuthProvider>
      <FoodTypeProvider>
        <AppContent />
      </FoodTypeProvider>
    </AuthProvider>
  );
}
