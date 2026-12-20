'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Snowflake } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { Button } from '@/components/ui/button';

export default function HomePage() {
  const { session, profile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && session && profile) {
      router.replace(profile.role === 'santa' ? '/santa' : '/elf');
    }
  }, [loading, session, profile, router]);

  return (
    <main className="sleigh-pattern min-h-screen flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="flex items-center gap-3 text-primary">
        <Snowflake className="h-10 w-10" />
        <h1 className="text-5xl md:text-6xl font-extrabold">Sleighh</h1>
      </div>
      <p className="mt-6 max-w-xl text-lg text-muted-foreground leading-relaxed">
        The North Pole&apos;s delivery desk. Santas take wishlists, elves source and pack gifts,
        and delivery elves confirm each wishlist reaches its destination.
      </p>
      <div className="mt-10 flex flex-col sm:flex-row gap-4">
        <Link href="/login">
          <Button size="lg" className="min-w-48">Sign in</Button>
        </Link>
        <Link href="/login?mode=signup">
          <Button size="lg" variant="secondary" className="min-w-48">Create an account</Button>
        </Link>
      </div>
      <p className="mt-12 text-sm text-muted-foreground">
        One login for everyone. Your dashboard opens by role: Santa Workshop, Elf Workbench, or Delivery Workbench.
      </p>
    </main>
  );
}
