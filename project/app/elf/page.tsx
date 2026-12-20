'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, LogOut, Package, Snowflake } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { Button } from '@/components/ui/button';
import { DeliveryDashboard } from '@/components/delivery-dashboard';
import { ElfDashboard } from '@/components/elf-dashboard';

export default function ElfPage() {
  const { session, profile, loading, signOut } = useAuth();
  const router = useRouter();

  const redirecting =
    !loading && (!session || !profile || (profile.role !== 'elf' && profile.role !== 'delivery'));

  useEffect(() => {
    if (redirecting) {
      router.replace(profile?.role === 'santa' ? '/santa' : '/login');
    }
  }, [redirecting, profile, router]);

  if (loading || redirecting || !session || !profile) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-secondary" />
      </main>
    );
  }

  return (
    <main className="sleigh-pattern min-h-screen">
      <header className="bg-secondary text-secondary-foreground">
        <div className="mx-auto max-w-6xl px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Snowflake className="h-5 w-5" />
            <span className="text-lg font-bold">Sleighh</span>
            <span className="hidden sm:inline text-sm opacity-80">
              · {profile.role === 'delivery' ? 'Delivery Elf Workbench' : 'Elf Workbench'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm opacity-90">{profile.display_name}</span>
            <Button variant="ghost" size="sm" onClick={() => signOut()} className="text-secondary-foreground hover:bg-secondary-foreground/10">
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-8">
        {profile.role === 'delivery' ? <DeliveryDashboard /> : <ElfDashboard />}
      </div>
      <footer className="pb-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-1">
        <Package className="h-3 w-3" />
        {profile.role === 'delivery' ? 'Every delivery brings a little Christmas magic' : 'Busy elves make happy children — Christmas Eve is coming'}
      </footer>
    </main>
  );
}
