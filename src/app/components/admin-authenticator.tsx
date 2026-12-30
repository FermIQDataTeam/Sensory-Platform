import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Button } from './ui/button';
import { Input } from './ui/input';

export function VerifyAuthenticator({ factorId }: { factorId: string }) {
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <form className="space-y-3" onSubmit={async event => {
      event.preventDefault();
      if (pending || code.length !== 6) return;
      setPending(true);
      setFailed(false);
      try {
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
        if (error) throw error;
        // The auth state listener replaces this screen with the new session.
      } catch {
        setCode('');
        setFailed(true);
        setPending(false);
      }
    }}>
      <label className="block text-sm font-medium" htmlFor="authenticator-code">Six-digit authenticator code</label>
      <Input id="authenticator-code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
        required maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
      {failed && <p role="alert" className="text-sm text-red-700">Verification failed. Try the latest code from your app.</p>}
      <Button type="submit" disabled={pending || code.length !== 6}>{pending ? 'Verifying…' : 'Verify code'}</Button>
    </form>
  );
}

export function AdminAuthenticator() {
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [setup, setSetup] = useState<{ id: string; qr: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (!active) return;
      if (error) { setFailed(true); return; }
      setEnabled(data.totp.length > 0);
      setReady(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  async function enroll() {
    setBusy(true);
    setFailed(false);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Sensory Platform' });
      if (error) throw error;
      setSetup({ id: data.id, qr: data.totp.qr_code });
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  async function cancel() {
    if (!setup) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: setup.id });
      if (error) throw error;
      setSetup(null);
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  return (
    <section className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold">Two-step verification</h2>
      {enabled ? <p role="status">Your authenticator app is connected.</p> : setup ? <>
        <p>Scan this private QR code in your authenticator app. Keep the device available for your next sign-in.</p>
        <img width="192" height="192" src={setup.qr} alt="Private QR code for authenticator setup" />
        <VerifyAuthenticator factorId={setup.id} />
        <Button variant="outline" disabled={busy} onClick={cancel}>Cancel setup</Button>
      </> : <>
        <p>Add a second step when you sign in. Confirm your account recovery contact before you begin.</p>
        <Button disabled={!ready || busy} onClick={enroll}>Set up authenticator</Button>
      </>}
      {failed && <p role="alert">Unable to update verification. Refresh and try again.</p>}
    </section>
  );
}
