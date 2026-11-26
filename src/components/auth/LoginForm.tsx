'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';

type Props = {
  onSuccess?: () => void;
  className?: string;
  /** Compact = denser spacing for Settings panel */
  compact?: boolean;
  initialMode?: 'signin' | 'signup';
};

export function LoginForm({
  onSuccess,
  className,
  compact,
  initialMode = 'signin',
}: Props) {
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signin') {
        await auth.signInWithPassword(email.trim(), password);
      } else {
        await auth.signUpWithPassword(email.trim(), password);
      }
      setPassword('');
      // Wait a tick so onAuthStateChange can apply the new session before
      // navigating into RequireAuth-gated studio routes.
      await new Promise((r) => setTimeout(r, 0));
      onSuccess?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!auth.configured) {
    return (
      <p className="text-xs leading-relaxed text-[var(--bd-text-faint)]">
        Add{' '}
        <code className="text-[var(--bd-text-muted)]">
          NEXT_PUBLIC_SUPABASE_ANON_KEY
        </code>{' '}
        to the frontend env to enable sign-in.
      </p>
    );
  }

  return (
    <div className={cn(compact ? 'space-y-3' : 'space-y-4', className)}>
      <div className="flex gap-2 text-xs">
        <button
          type="button"
          onClick={() => setMode('signin')}
          className={
            mode === 'signin'
              ? 'text-[var(--bd-text)]'
              : 'text-[var(--bd-text-faint)]'
          }
        >
          Sign in
        </button>
        <span className="text-[var(--bd-border)]">/</span>
        <button
          type="button"
          onClick={() => setMode('signup')}
          className={
            mode === 'signup'
              ? 'text-[var(--bd-text)]'
              : 'text-[var(--bd-text-faint)]'
          }
        >
          Create account
        </button>
      </div>
      <Input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
        disabled={busy}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit();
        }}
      />
      <Input
        type="password"
        placeholder="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
        disabled={busy}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit();
        }}
      />
      {error && <p className="text-xs text-[var(--bd-danger)]">{error}</p>}
      <Button
        variant="primary"
        size={compact ? 'sm' : 'md'}
        disabled={busy || !email.trim() || !password}
        onClick={() => void submit()}
        className="w-full sm:w-auto"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        {mode === 'signin' ? 'Sign in' : 'Create account'}
      </Button>
    </div>
  );
}
