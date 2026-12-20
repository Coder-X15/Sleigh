'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Gift, Loader2, LogOut, Snowflake } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SantaDashboard } from '@/components/santa-dashboard';

export default function SantaPage() {
  const { session, profile, loading, signOut } = useAuth();
  const router = useRouter();

  const redirecting =
    !loading && (!session || !profile || profile.role !== 'santa');

  useEffect(() => {
    if (redirecting) {
      router.replace(profile?.role === 'elf' || profile?.role === 'delivery' ? '/elf' : '/login');
    }
  }, [redirecting, profile, router]);

  if (loading || redirecting || !session || !profile) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </main>
    );
  }

  return (
    <main className="sleigh-pattern min-h-screen">
      <header className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-5xl px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Snowflake className="h-5 w-5" />
            <span className="text-lg font-bold">Sleighh</span>
            <span className="hidden sm:inline text-sm opacity-80">· Santa Workshop</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm opacity-90">{profile.display_name}</span>
            <Button variant="ghost" size="sm" onClick={() => signOut()} className="text-primary-foreground hover:bg-primary-foreground/10">
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-8">
        <SantaDashboard />
      </div>
      <footer className="pb-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-1">
        <Gift className="h-3 w-3" /> Ho ho ho — every wishlist delivered by Christmas Eve
      </footer>
    </main>
  );
}
