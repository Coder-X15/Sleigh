'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, Package } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Wishlist, WishlistStatus } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';

type DeliveryWishlist = Pick<Wishlist, 'id' | 'child_name' | 'address' | 'status' | 'created_at'>;

export function DeliveryDashboard() {
  const { toast } = useToast();
  const [wishlists, setWishlists] = useState<DeliveryWishlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadWishlists = useCallback(async () => {
    const { data, error } = await supabase
      .from('wishlists')
      .select('id, child_name, address, status, created_at')
      .eq('status', 'enlisted')
      .order('created_at', { ascending: false });

    if (error) {
      toast({ title: 'Could not load delivery list', description: error.message, variant: 'destructive' });
    } else {
      setWishlists((data ?? []) as DeliveryWishlist[]);
    }
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    loadWishlists();
  }, [loadWishlists]);

  const markDelivered = async (wishlist: DeliveryWishlist) => {
    setUpdatingId(wishlist.id);
    const { data, error } = await supabase
      .from('wishlists')
      .update({ status: 'delivered' })
      .eq('id', wishlist.id)
      .neq('status', 'delivered')
      .select('id')
      .maybeSingle();
    setUpdatingId(null);

    if (error || !data) {
      toast({
        title: 'Could not mark wishlist delivered',
        description: error?.message ?? 'This wishlist may already be marked delivered.',
        variant: 'destructive',
      });
      if (!error) loadWishlists();
      return;
    }

    setWishlists((current) => current.map((item) =>
      item.id === wishlist.id ? { ...item, status: 'delivered' as WishlistStatus } : item
    ));
    toast({ title: 'Delivery confirmed', description: `${wishlist.child_name}'s wishlist is marked delivered.` });
  };

  const deliveredCount = wishlists.filter((wishlist) => wishlist.status === 'delivered').length;

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-secondary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Wishlists delivered</CardDescription>
          <CardTitle className="flex items-center gap-2 text-3xl">
            <Package className="h-6 w-6 text-secondary" />
            {deliveredCount} <span className="text-base font-normal text-muted-foreground">of {wishlists.length}</span>
          </CardTitle>
        </CardHeader>
      </Card>

      <section>
        <div className="mb-3">
          <h2 className="text-lg font-bold">Delivery list</h2>
          <p className="text-sm text-muted-foreground">Confirm delivery when each wishlist reaches its destination.</p>
        </div>
        {wishlists.length === 0 ? (
          <p className="rounded-lg border bg-card py-6 text-center text-sm text-muted-foreground">
            No wishlists are ready for delivery yet.
          </p>
        ) : (
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Child</TableHead>
                  <TableHead>Delivery address</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Delivery</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {wishlists.map((wishlist) => (
                  <TableRow key={wishlist.id}>
                    <TableCell className="font-medium">{wishlist.child_name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        {wishlist.address}
                      </span>
                    </TableCell>
                    <TableCell>
                      {wishlist.status === 'delivered' ? (
                        <Badge className="bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/10">
                          Delivered
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Awaiting delivery</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {wishlist.status === 'delivered' ? (
                        <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700">
                          <CheckCircle2 className="h-4 w-4" /> Done
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          disabled={updatingId === wishlist.id}
                          onClick={() => markDelivered(wishlist)}
                        >
                          {updatingId === wishlist.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                          Mark delivered
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
