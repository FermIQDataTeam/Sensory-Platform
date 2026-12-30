import { useState } from 'react';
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
