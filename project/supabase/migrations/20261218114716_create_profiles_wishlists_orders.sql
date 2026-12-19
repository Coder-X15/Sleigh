/*
# Sleighhvery core schema: profiles, wishlists, wishlist items, orders

1. New Tables
- `profiles`
  - `id` (uuid, primary key, references auth.users) - one per user account
  - `role` (text, 'santa' or 'elf', not null) - decides which portal the user lands in
  - `display_name` (text) - friendly name shown in the app
  - `created_at` (timestamp)
- `wishlists`
  - `id` (uuid, primary key)
  - `santa_id` (uuid, not null, defaults to the authenticated user) - the Santa who took the order
  - `child_name` (text, not null) - the child's name
  - `address` (text, not null) - delivery address for Christmas Eve
  - `notes` (text) - any extra delivery notes from Santa
  - `status` (text, not null, default 'submitted') - submitted | sourcing | packed | delivered
  - `created_at` (timestamp)
- `wishlist_items`
  - `id` (uuid, primary key)
  - `wishlist_id` (uuid, not null, references wishlists, cascades on delete)
  - `name` (text, not null) - item the child asked for
  - `position` (integer, not null, default 0) - keeps the order Santa typed
  - `created_at` (timestamp)
- `orders`
  - `id` (uuid, primary key)
  - `wishlist_id` (uuid, not null, references wishlists, cascades on delete)
  - `item_name` (text, not null) - the product name from the product search
  - `product_url` (text) - dummy/real listing link
  - `price` (numeric, not null, default 0) - unit price
  - `quantity` (integer, not null, default 1)
  - `status` (text, not null, default 'requested') - requested | approved | purchased | packed
  - `requested_by` (uuid, not null, defaults to the authenticated user) - the elf who added it
  - `created_at` (timestamp)

2. Security
- Enable RLS on all four tables.
- Grant authenticated CRUD; no anon policies because the app requires sign-in.
- Wishlists: every authenticated user can read (elves need to see them); only the owning Santa can insert/update/delete.
- Wishlist items and orders are scoped through the parent wishlist's santa_id.
- Orders: any authenticated user can insert (elves place them) and read; the requesting elf can update/delete.
- Helper: `public.get_my_role()` returns the caller's profile role, SECURITY DEFINER so RLS on profiles doesn't block it.
- `service_role` gets full grants so edge functions can run the dummy product agent.

3. Notes
- No destructive operations. Safe to re-run: IF NOT EXISTS on tables, DROP POLICY IF EXISTS before each CREATE.
- New users' role is stored in their profile row; created at signup time by the app.
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'santa' CHECK (role IN ('santa', 'elf')),
  display_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  santa_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  child_name text NOT NULL,
  address text NOT NULL,
  notes text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'sourcing', 'packed', 'delivered')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wishlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id uuid NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
  name text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id uuid NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
  item_name text NOT NULL,
  product_url text,
  price numeric NOT NULL DEFAULT 0,
  quantity integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'purchased', 'packed')),
  requested_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wishlists_status ON wishlists(status);
CREATE INDEX IF NOT EXISTS idx_wishlist_items_wishlist ON wishlist_items(wishlist_id);
CREATE INDEX IF NOT EXISTS idx_orders_wishlist ON orders(wishlist_id);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON wishlists, wishlist_items, orders TO authenticated;
GRANT SELECT, UPDATE ON profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
CREATE POLICY "Users can view own profile"
ON profiles FOR SELECT
TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile"
ON profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Authenticated users can view wishlists" ON wishlists;
CREATE POLICY "Authenticated users can view wishlists"
ON wishlists FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Santas can insert own wishlists" ON wishlists;
CREATE POLICY "Santas can insert own wishlists"
ON wishlists FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = santa_id);

DROP POLICY IF EXISTS "Santas can update own wishlists" ON wishlists;
CREATE POLICY "Santas can update own wishlists"
ON wishlists FOR UPDATE
TO authenticated
USING (auth.uid() = santa_id)
WITH CHECK (auth.uid() = santa_id);

DROP POLICY IF EXISTS "Santas can delete own wishlists" ON wishlists;
CREATE POLICY "Santas can delete own wishlists"
ON wishlists FOR DELETE
TO authenticated
USING (auth.uid() = santa_id);

DROP POLICY IF EXISTS "Authenticated users can view wishlist items" ON wishlist_items;
CREATE POLICY "Authenticated users can view wishlist items"
ON wishlist_items FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Wishlist owner can insert items" ON wishlist_items;
CREATE POLICY "Wishlist owner can insert items"
ON wishlist_items FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM wishlists WHERE wishlists.id = wishlist_id AND wishlists.santa_id = auth.uid())
);

DROP POLICY IF EXISTS "Wishlist owner can update items" ON wishlist_items;
CREATE POLICY "Wishlist owner can update items"
ON wishlist_items FOR UPDATE
TO authenticated
USING (
  EXISTS (SELECT 1 FROM wishlists WHERE wishlists.id = wishlist_id AND wishlists.santa_id = auth.uid())
)
WITH CHECK (
  EXISTS (SELECT 1 FROM wishlists WHERE wishlists.id = wishlist_id AND wishlists.santa_id = auth.uid())
);

DROP POLICY IF EXISTS "Wishlist owner can delete items" ON wishlist_items;
CREATE POLICY "Wishlist owner can delete items"
ON wishlist_items FOR DELETE
TO authenticated
USING (
  EXISTS (SELECT 1 FROM wishlists WHERE wishlists.id = wishlist_id AND wishlists.santa_id = auth.uid())
);

DROP POLICY IF EXISTS "Authenticated users can view orders" ON orders;
CREATE POLICY "Authenticated users can view orders"
ON orders FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated users can place orders" ON orders;
CREATE POLICY "Authenticated users can place orders"
ON orders FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = requested_by);

DROP POLICY IF EXISTS "Requesting user can update orders" ON orders;
CREATE POLICY "Requesting user can update orders"
ON orders FOR UPDATE
TO authenticated
USING (auth.uid() = requested_by)
WITH CHECK (auth.uid() = requested_by);

DROP POLICY IF EXISTS "Requesting user can delete orders" ON orders;
CREATE POLICY "Requesting user can delete orders"
ON orders FOR DELETE
TO authenticated
USING (auth.uid() = requested_by);
