'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Link from 'next/link';
import { Snowflake, Gift, Package, Truck, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { UserRole } from '@/lib/types';

function LoginForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { session, profile, loading, signIn, signUp } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>(
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('santa');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && session && profile) {
      router.replace(profile.role === 'santa' ? '/santa' : '/elf');
    }
  }, [loading, session, profile, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const result =
      mode === 'signin'
        ? await signIn(email, password)
        : await signUp(email, password, displayName, role);
    setBusy(false);
    if (result.error) setError(result.error);
  };

  return (
    <main className="sleigh-pattern min-h-screen flex items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex items-center justify-center gap-2 text-primary mb-2">
            <Snowflake className="h-6 w-6" />
            <span className="text-2xl font-extrabold">Sleighh</span>
          </div>
          <CardTitle>{mode === 'signin' ? 'Sign in' : 'Join the team'}</CardTitle>
          <CardDescription>
            One login for the North Pole team. Your dashboard opens by role.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-2">
                <Label htmlFor="displayName">Your name</Label>
                <Input
                  id="displayName"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Nick or Jingle Bells"
                  required
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                required
              />
            </div>
            {mode === 'signup' && (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('santa')}
                  className={`flex flex-col items-center gap-2 rounded-lg border-2 p-3 text-center transition-colors ${
                    role === 'santa' ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'
                  }`}
                >
                  <Gift className={`h-6 w-6 ${role === 'santa' ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className="font-medium">Santa</span>
                  <span className="text-xs text-muted-foreground">Take wishlists</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRole('elf')}
                  className={`flex flex-col items-center gap-2 rounded-lg border-2 p-3 text-center transition-colors ${
                    role === 'elf' ? 'border-secondary bg-secondary/5' : 'border-border hover:border-secondary/40'
                  }`}
                >
                  <Package className={`h-6 w-6 ${role === 'elf' ? 'text-secondary' : 'text-muted-foreground'}`} />
                  <span className="font-medium">Elf</span>
                  <span className="text-xs text-muted-foreground">Source &amp; pack gifts</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRole('delivery')}
                  className={`flex flex-col items-center gap-2 rounded-lg border-2 p-3 text-center transition-colors ${
                    role === 'delivery' ? 'border-secondary bg-secondary/5' : 'border-border hover:border-secondary/40'
                  }`}
                >
                  <Truck className={`h-6 w-6 ${role === 'delivery' ? 'text-secondary' : 'text-muted-foreground'}`} />
                  <span className="font-medium">Delivery Elf</span>
                  <span className="text-xs text-muted-foreground">Confirm delivery</span>
                </button>
              </div>
            )}
            {error && (
              <p className="text-sm text-destructive" role="alert">{error}</p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === 'signin' ? 'Sign in' : 'Create account'}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            {mode === 'signin' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  className="text-primary underline underline-offset-2"
                  onClick={() => setMode('signup')}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already on the list?{' '}
                <button
                  type="button"
                  className="text-primary underline underline-offset-2"
                  onClick={() => setMode('signin')}
                >
                  Sign in
                </button>
              </>
            )}
          </p>
          <p className="mt-4 text-center text-xs">
            <Link href="/" className="text-muted-foreground hover:text-foreground">
              Back to home
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
