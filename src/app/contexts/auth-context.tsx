import { VerifyAuthenticator } from '../components/admin-authenticator';
import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { acceptPanelistConsent, CURRENT_CONSENT_VERSION, requestAdminAccess } from '../lib/database';
import { clearBrowserSessionArtifacts } from '../lib/session-artifacts';
import { checkTenantAccess, tenantAuthRedirectUrl } from '../lib/tenant';
import { clearPrivateQueryState } from '../lib/query-client';

export interface User {
  id: string;
  email: string;
  role: 'admin' | 'panelist' | 'pending_admin';
  name: string;
  orgId: string;
  orgSlug: string;
  panelistId?: string;
  createdPasswordAtSignup?: boolean;
  status?: 'active' | 'inactive' | 'archived';
  consentAcceptedAt?: string | null;
  consentVersion?: string | null;
  profileCompletedAt?: string | null;
  eligibilityCompletedAt?: string | null;
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<string | null>;
  loginWithGoogle: () => Promise<string | null>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<string | null>;
  updatePassword: (newPassword: string) => Promise<string | null>;
  acceptConsent: () => Promise<string | null>;
  refreshProfile: () => Promise<void>;
  isAuthenticated: boolean;
  isPasswordRecovery: boolean;
  loading: boolean;
  /** Why the last session was rejected (deactivated account, no workspace). Shown on the login page. */
  authNotice: string | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface ProfileResult {
  profile: User | null;
  blockedMessage: string | null;
}

const PROFILE_WITH_ORGANIZATION_SELECT = `
  id,
  role,
  name,
  org_id,
  panelist_id,
  status,
  consent_accepted_at,
  consent_version,
  profile_completed_at,
  eligibility_completed_at,
  organization:organizations!profiles_org_id_fkey(id, slug, status)
` as const;

async function loadProfile(supabaseUser: SupabaseUser): Promise<ProfileResult> {
  let { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_WITH_ORGANIZATION_SELECT)
    .eq('id', supabaseUser.id)
    .single();
  if ((error || !data) && supabaseUser.user_metadata?.account_type !== 'panelist_application') {
    try {
      await requestAdminAccess();
      const retry = await supabase
        .from('profiles')
        .select(PROFILE_WITH_ORGANIZATION_SELECT)
        .eq('id', supabaseUser.id)
        .single();
      data = retry.data;
      error = retry.error;
    } catch {
      // Keep the original blocked path for users whose domain is not linked.
    }
  }
  if (error || !data) return { profile: null, blockedMessage: null };
  if (data.status === 'pending') {
    return { profile: null, blockedMessage: 'Your panelist application is waiting for admin approval. Sign in again after approval to complete your profile.' };
  }
  if (data.status && data.status !== 'active') {
    return { profile: null, blockedMessage: 'This account has been deactivated. Contact your study administrator.' };
  }
  // org_id === null means the account isn't linked to any company workspace
  // (RLS would show it nothing anyway). undefined = pre-multi-tenancy DB; allow.
  if (data.org_id === null) {
    return {
      profile: null,
      blockedMessage: 'This account isn’t linked to a company workspace yet. Sign in with your company email address, or ask your administrator for an invite.',
    };
  }

  const organization = Array.isArray(data.organization)
    ? data.organization[0]
    : data.organization;
  if (!organization) {
    return {
      profile: null,
      blockedMessage: 'Your company workspace could not be verified. Contact your study administrator.',
    };
  }
  if (organization.status !== 'active') {
    return {
      profile: null,
      blockedMessage: 'This company workspace is inactive. Contact your study administrator.',
    };
  }

  const tenantAccess = checkTenantAccess(organization.slug);
  if (!tenantAccess.allowed) {
    return {
      profile: null,
      blockedMessage: `This account cannot access the ${tenantAccess.requestedTenant} workspace. Use your company’s sign-in address or the shared sign-in page.`,
    };
  }

  return {
    profile: {
      id: supabaseUser.id,
      email: supabaseUser.email ?? '',
      role: data.role as 'admin' | 'panelist' | 'pending_admin',
      name: data.name ?? supabaseUser.email ?? '',
      orgId: organization.id,
      orgSlug: organization.slug,
      // Presentation hint only. Membership and permissions come from the profile.
      createdPasswordAtSignup: ['panelist_application', 'panelist_box'].includes(supabaseUser.user_metadata?.account_type),
      panelistId: data.panelist_id ?? undefined,
      status: (data.status ?? 'active') as 'active' | 'archived' | 'inactive',
      consentAcceptedAt: data.consent_accepted_at ?? null,
      consentVersion: data.consent_version ?? null,
      profileCompletedAt: data.profile_completed_at ?? null,
      eligibilityCompletedAt: data.eligibility_completed_at ?? null,
    },
    blockedMessage: null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [sessionUser, setSessionUser] = useState<SupabaseUser | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const isPasswordRecoveryRef = useRef(false);
  const sessionSubjectRef = useRef<string | null | undefined>(undefined);

  // Step 1: listen for auth changes — sync only, no async db calls inside handler
  useEffect(() => {
    const applySessionUser = (nextUser: SupabaseUser | null) => {
      const nextSubject = nextUser?.id ?? null;
      if (sessionSubjectRef.current !== undefined && sessionSubjectRef.current !== nextSubject) {
        setUser(null);
        setChallenge(null);
        clearBrowserSessionArtifacts();
        void clearPrivateQueryState();
      }
      sessionSubjectRef.current = nextSubject;
      setSessionUser(nextUser);
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      applySessionUser(session?.user ?? null);
    }).catch(() => {
      applySessionUser(null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      applySessionUser(session?.user ?? null);
      if (!session?.user) setUser(null);
      if (event === 'TOKEN_REFRESHED' && !session) supabase.auth.signOut();
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
        isPasswordRecoveryRef.current = true;
      }
      if (event === 'SIGNED_IN' && isPasswordRecoveryRef.current) {
        setIsPasswordRecovery(false);
        isPasswordRecoveryRef.current = false;
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Step 2: load profile once we know the session user
  useEffect(() => {
    if (sessionUser === undefined) return; // still waiting for getSession
    if (!sessionUser) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing loading flag to async Supabase session
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    async function resolveSession(current: SupabaseUser) {
      const factor = current.factors?.find(f => f.factor_type === 'totp' && f.status === 'verified');
      if (factor) {
        const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (error) throw error;
        if (data.currentLevel !== 'aal2') {
          if (!cancelled) {
            setUser(null);
            setChallenge(factor.id);
          }
          return null;
        }
      }
      return loadProfile(current);
    }
    resolveSession(sessionUser).then(result => {
      if (cancelled || !result) return;
      const { profile, blockedMessage } = result;
      setChallenge(null);
      if (!profile) {
        setUser(null);
        if (blockedMessage) setAuthNotice(blockedMessage);
        void supabase.auth.signOut();
      } else {
        setUser(profile);
      }
      setLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setUser(null);
      setAuthNotice('Your workspace could not be verified. Please sign in again.');
      void supabase.auth.signOut();
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [sessionUser]);

  const login = async (email: string, password: string): Promise<string | null> => {
    setAuthNotice(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return error.message;
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Unknown error';
    }
  };

  const loginWithGoogle = async (): Promise<string | null> => {
    setAuthNotice(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: tenantAuthRedirectUrl('/'),
        },
      });
      if (error) return error.message;
      return null; // browser is redirecting to Google
    } catch (err) {
      return err instanceof Error ? err.message : 'Unknown error';
    }
  };

  const logout = async () => {
    clearBrowserSessionArtifacts();
    await clearPrivateQueryState();
    await supabase.auth.signOut();
    setUser(null);
  };

  const updatePassword = async (newPassword: string): Promise<string | null> => {
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return error.message;
      setIsPasswordRecovery(false);
      clearBrowserSessionArtifacts();
      await clearPrivateQueryState();
      await supabase.auth.signOut();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Unknown error';
    }
  };

  const resetPassword = async (email: string): Promise<string | null> => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: tenantAuthRedirectUrl('/reset-password'),
      });
      if (error) return error.message;
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Unknown error';
    }
  };

  const acceptConsent = async (): Promise<string | null> => {
    if (!user) return 'You must be signed in to accept consent.';
    try {
      const acceptedAt = await acceptPanelistConsent(user.id);
      setUser(prev => prev ? {
        ...prev,
        consentAcceptedAt: acceptedAt,
        consentVersion: CURRENT_CONSENT_VERSION,
      } : prev);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Unable to save consent.';
    }
  };

  const refreshProfile = async (): Promise<void> => {
    const { data: { user: currentUser } } = await supabase.auth.getUser();
    if (!currentUser) return;
    const { profile, blockedMessage } = await loadProfile(currentUser);
    if (profile) setUser(profile);
    else if (blockedMessage) setAuthNotice(blockedMessage);
  };

  return (
    <AuthContext.Provider value={{ user, login, loginWithGoogle, logout, resetPassword, updatePassword, acceptConsent, refreshProfile, isAuthenticated: !!user, isPasswordRecovery, loading, authNotice }}>
      {challenge ? (
        <main className="grid min-h-svh place-items-center bg-slate-50 p-4">
          <section className="w-full max-w-sm space-y-5 rounded-xl border bg-white p-6">
            <h1 className="text-xl font-semibold">Verify your sign-in</h1>
            <VerifyAuthenticator key={challenge} factorId={challenge} />
            <button type="button" className="min-h-11 underline" onClick={logout}>Sign out</button>
          </section>
        </main>
      ) : children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
