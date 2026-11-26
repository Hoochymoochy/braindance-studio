'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getBrowserSupabase, isBrowserAuthConfigured } from '@/lib/supabaseBrowser';

export { authHeaders } from '@/lib/authHeaders';

export type AuthState = {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  accessToken: string | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

export function useAuth(): AuthState {
  const configured = isBrowserAuthConfigured();
  const [loading, setLoading] = useState(configured);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }
    const sb = getBrowserSupabase();
    if (!sb) {
      setLoading(false);
      return;
    }
    let mounted = true;
    void sb.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [configured]);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const sb = getBrowserSupabase();
    if (!sb) throw new Error('Auth is not configured (missing anon key)');
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUpWithPassword = useCallback(async (email: string, password: string) => {
    const sb = getBrowserSupabase();
    if (!sb) throw new Error('Auth is not configured (missing anon key)');
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) throw error;

    // Prefer the session from signUp (confirm-email off). Otherwise sign in
    // immediately so create-account lands in Studio without a second login.
    if (data.session) return;

    const { error: signInError } = await sb.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) {
      throw new Error(
        'Account created, but you still need to confirm your email before signing in. In Supabase → Authentication → Providers → Email, turn off “Confirm email” for instant Studio access.'
      );
    }
  }, []);

  const signOut = useCallback(async () => {
    const sb = getBrowserSupabase();
    if (!sb) return;
    await sb.auth.signOut();
  }, []);

  return {
    configured,
    loading,
    session,
    user: session?.user ?? null,
    accessToken: session?.access_token ?? null,
    signInWithPassword,
    signUpWithPassword,
    signOut,
  };
}
