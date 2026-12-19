'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Package, ShoppingCart } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Order, Wishlist } from '@/lib/types';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { STATUS_LABELS, ElfWishlistDetail } from '@/components/elf-wishlist-detail';

export function ElfDashboard() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [wishlists, setWishlists] = useState<Wishlist[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [wlRes, orRes] = await Promise.all([
      supabase.from('wishlists').select('*, wishlist_items(*)').order('created_at', { ascending: false }),
      supabase.from('orders').select('*').order('created_at', { ascending: false }),
    ]);
    if (!wlRes.error && wlRes.data) setWishlists(wlRes.data as Wishlist[]);
    if (!orRes.error && orRes.data) setOrders(orRes.data as Order[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selected = wishlists.find((w) => w.id === selectedId) ?? null;

  const setWishlistStatus = async (wishlist: Wishlist, status: Wishlist['status']) => {
    const { error } = await supabase.from('wishlists').update({ status }).eq('id', wishlist.id);
    if (error) {
      toast({ title: 'Could not update status', description: error.message, variant: 'destructive' });
      return;
    }
    setWishlists((prev) => prev.map((w) => (w.id === wishlist.id ? { ...w, status } : w)));
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-secondary" />
      </div>
    );
  }

  if (selected) {
    return (
      <ElfWishlistDetail
        wishlist={selected}
        orders={orders}
        onOrdersChange={setOrders}
        onWishlistStatus={setWishlistStatus}
        onBack={() => setSelectedId(null)}
      />
    );
  }

  const openOrders = orders.filter((o) => o.status !== 'packed').length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Wishlists in queue</CardDescription>
            <CardTitle className="text-3xl flex items-center gap-2">
              <Package className="h-6 w-6 text-secondary" />{wishlists.length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Open orders</CardDescription>
            <CardTitle className="text-3xl flex items-center gap-2">
              <ShoppingCart className="h-6 w-6 text-primary" />{openOrders}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div>
        <h2 className="text-lg font-bold mb-3">Wishlists</h2>
        {wishlists.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">No wishlists yet. Santas are still at the mall.</p>
        ) : (
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Child</TableHead>
                  <TableHead>Delivery address</TableHead>
                  <TableHead className="text-center">Items</TableHead>
                  <TableHead className="text-center">Orders</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {wishlists.map((w) => (
                  <TableRow
                    key={w.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedId(w.id)}
                  >
                    <TableCell className="font-medium">{w.child_name}</TableCell>
                    <TableCell className="max-w-64 truncate text-muted-foreground">{w.address}</TableCell>
                    <TableCell className="text-center">{(w.wishlist_items ?? []).length}</TableCell>
                    <TableCell className="text-center">
                      {orders.filter((o) => o.wishlist_id === w.id).length}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={STATUS_LABELS[w.status].className}>
                        {STATUS_LABELS[w.status].label}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
