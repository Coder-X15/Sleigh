'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Loader2, PackageCheck, Plus, RefreshCw, Search, Sparkles, Star, Trash2, Wand2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Order, Wishlist, WishlistItem } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

export const STATUS_LABELS: Record<Wishlist['status'], { label: string; className: string }> = {
  submitted: { label: 'Submitted', className: 'bg-primary/10 text-primary' },
  sourcing: { label: 'Elves sourcing', className: 'bg-warning/15 text-yellow-700' },
  packed: { label: 'Packed', className: 'bg-secondary/10 text-secondary' },
  enlisted: { label: 'Enlisted', className: 'bg-blue-400/0 text-emerald-700' },
  delivered: { label: 'Delivered', className: 'bg-emerald-600/10 text-emerald-700' },
};

const NEXT_ORDER_STATUS: Partial<Record<Order['status'], Order['status']>> = {
  requested: 'approved',
  approved: 'purchased',
  purchased: 'packed',
};

const ORDER_STATUS_LABELS: Record<Order['status'], string> = {
  requested: 'Requested',
  approved: 'Approved',
  purchased: 'Purchased',
  packed: 'Packed',
};

const NEXT_ORDER_ACTIONS: Partial<Record<Order['status'], string>> = {
  requested: 'Approve order',
  approved: 'Mark purchased',
  purchased: 'Mark packed',
};

// Shape returned by the suggest system (unit_price is intentionally ignored).
interface SuggestedProduct {
  title: string;
  price: string | null; // e.g. "$25.95"
  photo: string | null;
  url: string;
  rating: number | null;
}

// The system currently returns a single product in `content`; it is expected to
// return the top 3 as an array later. Handle both.
function normalizeContent(json: unknown): SuggestedProduct[] {
  const raw = Array.isArray(json)
    ? json
    : (json as { content?: unknown })?.content;

  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.filter(
    (p): p is SuggestedProduct =>
      !!p &&
      typeof p === 'object' &&
      'url' in p &&
      typeof p.url === 'string' &&
      'title' in p &&
      typeof p.title === 'string'
  );
}


function parsePrice(price: string | null): number {
  const n = parseFloat((price ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

interface ElfWishlistDetailProps {
  wishlist: Wishlist;
  orders: Order[];
  onOrdersChange: (updater: (prev: Order[]) => Order[]) => void;
  onBack: () => void;
}

export function ElfWishlistDetail({
  wishlist,
  orders,
  onOrdersChange,
  onBack,
}: ElfWishlistDetailProps) {
  const { toast } = useToast();
  const router = useRouter();
  const items = useMemo(
    () => [...(wishlist.wishlist_items ?? [])].sort((a: WishlistItem, b: WishlistItem) => a.position - b.position),
    [wishlist.wishlist_items]
  );
  const wishlistOrders = useMemo(() => orders.filter((o) => o.wishlist_id === wishlist.id), [orders, wishlist.id]);
  const totalSpend = useMemo(
    () => wishlistOrders.reduce((sum, o) => sum + o.price * o.quantity, 0),
    [wishlistOrders]
  );

  type LoadState = 'idle' | 'loading' | 'done' | 'error';

  const [suggestions, setSuggestions] = useState<Record<string, SuggestedProduct[]>>({});
  const [loadState, setLoadState] = useState<Record<string, LoadState>>({});
  const controllers = useRef<Record<string, AbortController>>({});
  const [findingAll, setFindingAll] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  // Cancel any in-flight requests when leaving the page.
  useEffect(() => {
    const active = controllers.current;
    return () => Object.values(active).forEach((c) => c.abort());
  }, []);

  const fetchSuggestions = async (item: WishlistItem) => {
    if (loadState[item.id] === 'loading') return;
    const controller = new AbortController();
    controllers.current[item.id] = controller;
    setLoadState((prev) => ({ ...prev, [item.id]: 'loading' }));

    try {
      const res = await fetch(`/api/suggest?query=${encodeURIComponent(item.name)}`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const products = normalizeContent(await res.json());
      setSuggestions((prev) => ({ ...prev, [item.id]: products }));
      setLoadState((prev) => ({ ...prev, [item.id]: 'done' }));
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setLoadState((prev) => ({ ...prev, [item.id]: 'error' }));
    }
  };

  // One item at a time, so the LLM backend is never hit in parallel.
  const fetchAll = async () => {
    setFindingAll(true);
    for (const item of items) {
      if (loadState[item.id] === 'done') continue;
      await fetchSuggestions(item);
    }
    setFindingAll(false);
  };

  const addOrder = async (product: SuggestedProduct) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    const { data, error } = await supabase
      .from('orders')
      .insert({
        wishlist_id: wishlist.id,
        item_name: product.title,
        product_url: product.url,
        price: parsePrice(product.price),
        quantity: 1,
        requested_by: user.id,
      })
      .select()
      .maybeSingle();
    if (error || !data) {
      toast({ title: 'Could not add order', description: error?.message, variant: 'destructive' });
      return;
    }
    onOrdersChange((prev) => [data as Order, ...prev]);
    toast({ title: 'Order added', description: `${product.title} added to this wishlist's buy-in.` });
  };

  const updateOrderStatus = async (order: Order, status: Order['status']) => {
    setUpdatingOrderId(order.id);
    const { error } = await supabase.from('orders').update({ status }).eq('id', order.id);
    setUpdatingOrderId(null);
    if (error) {
      toast({ title: 'Could not update order', description: error.message, variant: 'destructive' });
      return;
    }
    onOrdersChange((prev) => prev.map((o) => (o.id === order.id ? { ...o, status } : o)));
  };

  const removeOrder = async (id: string) => {
    const { error } = await supabase.from('orders').delete().eq('id', id);
    if (error) {
      toast({ title: 'Could not remove order', description: error.message, variant: 'destructive' });
      return;
    }
    onOrdersChange((prev) => prev.filter((o) => o.id !== id));
  };

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" /> All wishlists
      </Button>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-2xl">Wishlist for {wishlist.child_name}</CardTitle>
              <CardDescription>Deliver to: {wishlist.address}</CardDescription>
            </div>
            <Badge variant="secondary" className={STATUS_LABELS[wishlist.status].className}>
              {STATUS_LABELS[wishlist.status].label}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="list-disc list-inside text-sm space-y-1 mb-2">
            {items.map((item) => (
              <li key={item.id}>{item.name}</li>
            ))}
          </ul>
          {wishlist.notes && <p className="text-xs text-muted-foreground italic mt-2">“{wishlist.notes}”</p>}
        </CardContent>
      </Card>

            <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-secondary" /> Product suggestions
              </CardTitle>
              <CardDescription>
                Find matches for each item on demand. Searches can take a little while.
              </CardDescription>
            </div>
            <Button size="sm" onClick={fetchAll} disabled={findingAll || items.length === 0}>
              {findingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              Find for all items
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {items.map((item) => {
            const state = loadState[item.id] ?? 'idle';
            const products = suggestions[item.id] ?? [];
            return (
              <div key={item.id} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Search className="h-4 w-4 text-muted-foreground" />
                    <h3 className="font-semibold">{item.name}</h3>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={state === 'loading'}
                    onClick={() => fetchSuggestions(item)}
                  >
                    {state === 'loading' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : state === 'idle' ? (
                      <Search className="h-4 w-4" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    {state === 'idle' ? 'Find suggestions' : state === 'loading' ? 'Searching…' : 'Search again'}
                  </Button>
                </div>

                {state === 'loading' && (
                  <p className="text-sm text-muted-foreground">Searching the web for matches…</p>
                )}
                {state === 'error' && (
                  <p className="text-sm text-destructive">Could not fetch suggestions. Try again.</p>
                )}
                {state === 'done' && products.length === 0 && (
                  <p className="text-sm text-muted-foreground">No suggestions found.</p>
                )}

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {products.map((p) => (
                    <div key={p.url} className="flex flex-col overflow-hidden rounded-lg border">
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex flex-1 flex-col gap-2 p-3 transition-colors hover:bg-muted/50"
                      >
                        {p.photo && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.photo}
                            alt={p.title}
                            loading="lazy"
                            className="h-40 w-full rounded-md bg-white object-contain"
                          />
                        )}
                        <p className="line-clamp-3 text-sm font-medium leading-snug">{p.title}</p>
                        <div className="mt-auto flex items-center justify-between text-sm">
                          {p.price && <span className="font-semibold">{p.price}</span>}
                          {p.rating != null && (
                            <span className="flex items-center gap-1 text-muted-foreground">
                              <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" />
                              {p.rating.toFixed(1)}
                            </span>
                          )}
                        </div>
                      </a>
                      <div className="flex justify-end border-t p-2">
                        <Button size="sm" variant="secondary" onClick={() => addOrder(p)}>
                          <Plus className="h-4 w-4" /> Order
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Buy-in &amp; packing list</CardTitle>
          <CardDescription>
            Requests for buy-in, then track each purchase through to the sleigh. Total: ${totalSpend.toFixed(2)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {wishlistOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">No orders yet — add products from the suggestions above.</p>
          ) : (
            <div className="space-y-2">
              {wishlistOrders.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{o.item_name}</p>
                    <p className="text-xs text-muted-foreground">${o.price.toFixed(2)} · qty {o.quantity}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{ORDER_STATUS_LABELS[o.status]}</Badge>
                    {NEXT_ORDER_STATUS[o.status] && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={updatingOrderId === o.id}
                        onClick={() => updateOrderStatus(o, NEXT_ORDER_STATUS[o.status]!)}
                      >
                        {updatingOrderId === o.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : o.status === 'purchased' ? (
                          <PackageCheck className="h-4 w-4" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        {NEXT_ORDER_ACTIONS[o.status]}
                      </Button>
                    )}
                    {o.status === 'packed' && <CheckCircle2 className="h-4 w-4 text-secondary" />}
                    <Button variant="ghost" size="icon" onClick={() => removeOrder(o.id)} aria-label="Remove order">
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}