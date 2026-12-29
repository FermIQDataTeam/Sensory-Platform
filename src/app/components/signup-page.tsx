import { usePageTitle } from '../lib/use-page-title';
import { useState, type CSSProperties } from 'react';
import { Card, CardContent, CardHeader } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { supabase } from '../lib/supabase';
import { AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Alert, AlertDescription } from './ui/alert';
import { emailDomainHasWorkspace } from '../lib/database';
import type { LoginBranding } from './login-page';
import { TenantOrNfiLogo } from './nfi-brand';
import { brandThemeVariables } from '../lib/brand-theme';
import { resolveWorkspaceBrandIdentity } from '../lib/nfi-brand';
import { getTenantSlug, tenantAuthRedirectUrl } from '../lib/tenant';

interface Props {
  panelist?: boolean;
  onBack: () => void;
  branding?: LoginBranding;
}

export function SignupPage({ panelist = false, onBack, branding }: Props) {
  const tenantSlug = getTenantSlug();
  const brandIdentity = resolveWorkspaceBrandIdentity({
    ...branding,
    organizationSlug: tenantSlug,
  });
  const hasTenantBranding = Boolean(tenantSlug) && !brandIdentity.usesNfiBrand;
  const brandStyles = brandThemeVariables(brandIdentity) as CSSProperties;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const validatePassword = (pw: string): string | null => {
    if (pw.length < 8) return 'Password must be at least 8 characters.';
    if (!/[A-Z]/.test(pw)) return 'Password must include at least one uppercase letter.';
    if (!/[0-9]/.test(pw)) return 'Password must include at least one number.';
    return null;
  };

  function mapSignupError(msg: string): string {
    const m = msg.toLowerCase();
    if (m.includes('user already registered') || m.includes('already registered') || m.includes('already exists'))
      return 'An account with this email already exists. Try signing in instead.';
    if (m.includes('invalid email') || m.includes('unable to validate email'))
      return 'Please enter a valid email address.';
    if (m.includes('password') && m.includes('weak'))
      return 'Password is too weak. Use at least 8 characters, one uppercase letter, and one number.';
    if (m.includes('too many requests') || m.includes('rate limit'))
      return 'Too many attempts. Please wait a few minutes and try again.';
    if (m.includes('fetch') || m.includes('network') || m.includes('failed to fetch'))
      return 'Connection failed. Please check your internet connection.';
    return 'We could not submit your request. Please try again or contact the study team.';
  }

  usePageTitle(panelist ? 'Panelist signup' : 'Request workspace access');
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    if (!name.trim()) { setError('Enter your full name.'); return; }
    if (!consentGiven) { setError('You must agree to the data processing terms to request access.'); return; }
    const pwError = validatePassword(password);
    if (pwError) { setError(pwError); return; }
    setLoading(true);

    try {
      const domainRecognized = panelist || await emailDomainHasWorkspace(email.trim());
      if (!domainRecognized) {
        setError("This email domain isn't linked to a company workspace. Use your company email address, or ask an existing admin for help.");
        setLoading(false);
        return;
      }
    } catch {
      setError('We could not verify your company workspace. Please try again in a moment.');
      setLoading(false);
      return;
    }

    // Workspace access requests do not constitute consent to sensory research.
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: tenantAuthRedirectUrl('/'),
        data: panelist ? { name: name.trim(), account_type: 'panelist_application' } : {
          name: name.trim(),
          workspace_terms_accepted_at: new Date().toISOString(),
        },
      },
    });

    if (signUpError) {
      setError(mapSignupError(signUpError.message));
      setLoading(false);
      return;
    }

    if (panelist && data.session) {
      onBack();
      return;
    }

    setSuccess(true);
    setLoading(false);
  };

  if (success) {
    return (
      <div className="tenant-auth-form flex min-h-svh items-center justify-center p-3 sm:p-6" style={brandStyles}>
        <div className="max-w-md w-full">
          <Card className="border-[var(--brand-border)] shadow-sm">
            <CardContent className="pt-8 pb-8 text-center space-y-4">
              <CheckCircle2 className="size-16 text-emerald-600 mx-auto" />
              <h2 className="text-2xl font-bold text-slate-900">Request sent</h2>
              <p className="text-slate-700">
                {panelist
                  ? 'Check your inbox for a confirmation link. Once an admin approves your application, sign in to complete your panelist profile.'
                  : 'Your company email is recognized. An existing admin needs to approve your access before you can enter the workspace.'}
              </p>
              <Button onClick={onBack} className="tenant-auth-primary min-h-11 w-full">
                Sign in
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="tenant-auth-form flex min-h-svh items-center justify-center p-3 sm:p-6" style={brandStyles}>
      <div className="max-w-md w-full">
        <Card className="border-[var(--brand-border)] shadow-sm">
          <CardHeader className="space-y-2">
            <button
              type="button"
              onClick={onBack}
              className="tenant-auth-link inline-flex min-h-11 w-fit items-center gap-1.5 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/20"
            >
              <ArrowLeft className="size-4" />
              Back to sign in
            </button>
            <div className="flex flex-col items-start gap-3">
              <div className="inline-flex shrink-0 items-center">
                <TenantOrNfiLogo
                  logoUrl={brandIdentity.logoUrl}
                  organizationName={brandIdentity.organizationName}
                  tenant={hasTenantBranding}
                  logoClassName="h-9 max-w-36"
                  monochromeMark
                  markSize={36}
                />
              </div>
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">{panelist ? 'Panelist signup' : 'Request workspace access'}</h1>
                <p className="mt-1 text-sm text-slate-700">
                  {panelist ? 'No invitation or box code needed. An admin will review your application.' : 'Use your company email. An administrator will review your request.'}
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Full name</Label>
                <Input
                  className="h-11 text-base"
                  id="name" autoComplete="name" maxLength={120}
                  type="text"
                  placeholder="Your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">{panelist ? 'Email' : 'Company email'}</Label>
                <Input
                  className="h-11 text-base"
                  id="email" autoComplete="email"
                  type="email"
                  placeholder={panelist ? 'you@example.com' : 'you@company.com'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  className="h-11 text-base"
                  id="password" autoComplete="new-password"
                  aria-describedby="signup-password-hint"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
                <p id="signup-password-hint" className="text-sm text-slate-600">Use at least 8 characters, one uppercase letter and one number.</p>
              </div>
              <div className="tenant-brand-soft space-y-2 rounded-lg border border-[var(--brand-border)] p-3">
                <p className="text-sm text-slate-700 font-medium">{panelist ? 'Panelist application' : 'Workspace access terms'}</p>
                <p className="text-sm text-slate-600">
                  Your name and email will be stored so an admin can review your {panelist ? 'panelist application' : 'workspace access request'}.
                </p>
                <label className="flex min-h-11 items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentGiven}
                    onChange={e => setConsentGiven(e.target.checked)}
                    className="mt-0.5 size-5 shrink-0"
                    style={{ accentColor: 'var(--brand)' }}
                    required
                  />
                  <span className="text-sm text-slate-700">
                    I agree to the{' '}
                    <a href="/privacy" className="tenant-auth-link font-semibold underline underline-offset-2">Privacy Policy</a> and{' '}
                    <a href="/terms" className="tenant-auth-link font-semibold underline underline-offset-2">Terms of Use</a>.
                  </span>
                </label>
              </div>
              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <Button
                type="submit"
                className="tenant-auth-primary min-h-11 w-full"
                disabled={loading || !consentGiven}
              >
                {loading ? 'Sending request…' : panelist ? 'Submit application' : 'Request workspace access'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
