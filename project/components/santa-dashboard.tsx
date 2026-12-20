'use client';

import { useCallback, useEffect, useState } from 'react';
import { Gift, Loader2, Plus, Trash2, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Wishlist, WishlistItem } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

const STATUS_LABELS: Record<Wishlist['status'], { label: string; className: string }> = {
  submitted: { label: 'Submitted', className: 'bg-primary/10 text-primary' },
  sourcing: { label: 'Elves sourcing', className: 'bg-warning/15 text-yellow-700' },
  packed: { label: 'Packed', className: 'bg-secondary/10 text-secondary' },
  enlisted: { label: 'Enlisted', className: 'bg-emerald-600/10 text-emerald-700' },
  delivered: { label: 'Delivered', className: 'bg-emerald-600/10 text-emerald-700' },
};

export function SantaDashboard() {
  const { toast } = useToast();
  const [childName, setChildName] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<string[]>(['']);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [wishlists, setWishlists] = useState<Wishlist[]>([]);

  const loadWishlists = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error } = await supabase
      .from('wishlists')
      .select('*, wishlist_items(*)')
      .eq('santa_id', user.id)
      .order('created_at', { ascending: false });
    if (!error && data) setWishlists(data as Wishlist[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadWishlists();
  }, [loadWishlists]);

  const setItem = (index: number, value: string) => {
    setItems((prev) => prev.map((it, i) => (i === index ? value : it)));
  };

  const addItemRow = () => setItems((prev) => [...prev, '']);
  const removeItemRow = (index: number) =>
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanItems = items.map((i) => i.trim()).filter(Boolean);
    if (!childName.trim() || !address.trim() || cleanItems.length === 0) {
      toast({ title: 'Missing details', description: 'Add the child, an address and at least one item.', variant: 'destructive' });
      return;
    }
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setBusy(false);
      return;
    }
    const { data: wishlist, error } = await supabase
      .from('wishlists')
      .insert({ child_name: childName.trim(), address: address.trim(), notes: notes.trim() || null })
      .select()
      .maybeSingle();
    if (error || !wishlist) {
      toast({ title: 'Could not save wishlist', description: error?.message, variant: 'destructive' });
      setBusy(false);
      return;
    }
    const { error: itemsError } = await supabase.from('wishlist_items').insert(
      cleanItems.map((name, position) => ({ wishlist_id: wishlist.id, name, position }))
    );
    setBusy(false);
    if (itemsError) {
      toast({ title: 'Wishlist saved but items failed', description: itemsError.message, variant: 'destructive' });
      return;
    }
    setChildName('');
    setAddress('');
    setNotes('');
    setItems(['']);
    toast({ title: 'Wishlist sent to the workshop!', description: `The elves are on ${childName.trim()}'s list.` });
    loadWishlists();
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('wishlists').delete().eq('id', id);
    if (error) {
      toast({ title: 'Could not remove wishlist', description: error.message, variant: 'destructive' });
      return;
    }
    setWishlists((prev) => prev.filter((w) => w.id !== id));
  };

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Gift className="h-5 w-5 text-primary" /> New wishlist
          </CardTitle>
          <CardDescription>Type up what the child asked for and where to deliver on Christmas Eve.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="childName">Child&apos;s name</Label>
                <Input id="childName" value={childName} onChange={(e) => setChildName(e.target.value)} placeholder="e.g. Emma" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address">Delivery address</Label>
                <Input id="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, city..." required />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Wishlist items</Label>
              {items.map((item, index) => (
                <div key={index} className="flex gap-2">
                  <Input value={item} onChange={(e) => setItem(index, e.target.value)} placeholder={`Item ${index + 1}`} />
                  {items.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeItemRow(index)} aria-label="Remove item">
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  )}
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={addItemRow}>
                <Plus className="h-4 w-4" /> Add item
              </Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">Notes for the elves (optional)</Label>
              <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything special to know before delivery..." rows={2} />
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Submit wishlist
            </Button>
          </form>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-xl font-bold mb-4">Submitted wishlists</h2>
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : wishlists.length === 0 ? (
          <p className="text-muted-foreground text-sm py-6 text-center">No wishlists yet — take your first order above.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {wishlists.map((w) => {
              const statusInfo = STATUS_LABELS[w.status];
              return (
                <Card key={w.id}>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">{w.child_name}</CardTitle>
                      <Badge variant="secondary" className={statusInfo.className}>{statusInfo.label}</Badge>
                    </div>
                    <CardDescription>{w.address}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="list-disc list-inside text-sm space-y-1 mb-3">
                      {(w.wishlist_items ?? []).sort((a: WishlistItem, b: WishlistItem) => a.position - b.position).map((item) => (
                        <li key={item.id}>{item.name}</li>
                      ))}
                    </ul>
                    {w.notes && <p className="text-xs text-muted-foreground italic mb-3">“{w.notes}”</p>}
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(w.id)}>
                      <Trash2 className="h-4 w-4" /> Remove
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
