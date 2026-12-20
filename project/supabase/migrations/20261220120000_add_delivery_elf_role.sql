/*
  Add a delivery-only elf role. Delivery accounts can read the address and
  delivery status for wishlists, and can only transition a wishlist to
  "delivered". They cannot read wishlist items or orders or manage them.
*/

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('santa', 'elf', 'delivery'));

-- Keep account roles immutable to authenticated users, preventing role
-- escalation through a direct profile update. The app does not edit profiles.
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (display_name) ON public.profiles TO authenticated;

-- Wishlist updates are status-only. Santas may manage their own workflow but
-- only delivery accounts may set the final delivered state.
REVOKE UPDATE ON public.wishlists FROM authenticated;
GRANT UPDATE (status) ON public.wishlists TO authenticated;

DROP POLICY IF EXISTS "Santas can insert own wishlists" ON public.wishlists;
CREATE POLICY "Santas can insert own wishlists"
ON public.wishlists FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = santa_id AND public.get_my_role() = 'santa');

DROP POLICY IF EXISTS "Santas can update own wishlists" ON public.wishlists;
CREATE POLICY "Santas can update own wishlists"
ON public.wishlists FOR UPDATE
TO authenticated
USING (auth.uid() = santa_id AND public.get_my_role() = 'santa')
WITH CHECK (
  auth.uid() = santa_id
  AND public.get_my_role() = 'santa'
  AND status <> 'delivered'
);

DROP POLICY IF EXISTS "Delivery elves can mark wishlists delivered" ON public.wishlists;
CREATE POLICY "Delivery elves can mark wishlists delivered"
ON public.wishlists FOR UPDATE
TO authenticated
USING (public.get_my_role() = 'delivery' AND status <> 'delivered')
WITH CHECK (public.get_my_role() = 'delivery' AND status = 'delivered');

DROP POLICY IF EXISTS "Authenticated users can view wishlist items" ON public.wishlist_items;
CREATE POLICY "Authenticated users can view wishlist items"
ON public.wishlist_items FOR SELECT
TO authenticated
USING (public.get_my_role() IN ('santa', 'elf'));

DROP POLICY IF EXISTS "Wishlist owner can insert items" ON public.wishlist_items;
CREATE POLICY "Wishlist owner can insert items"
ON public.wishlist_items FOR INSERT
TO authenticated
WITH CHECK (
  public.get_my_role() = 'santa'
  AND EXISTS (SELECT 1 FROM public.wishlists WHERE wishlists.id = wishlist_id AND wishlists.santa_id = auth.uid())
);

DROP POLICY IF EXISTS "Wishlist owner can update items" ON public.wishlist_items;
CREATE POLICY "Wishlist owner can update items"
ON public.wishlist_items FOR UPDATE
TO authenticated
USING (
  public.get_my_role() = 'santa'
  AND EXISTS (SELECT 1 FROM public.wishlists WHERE wishlists.id = wishlist_id AND wishlists.santa_id = auth.uid())
)
WITH CHECK (
  public.get_my_role() = 'santa'
  AND EXISTS (SELECT 1 FROM public.wishlists WHERE wishlists.id = wishlist_id AND wishlists.santa_id = auth.uid())
);

DROP POLICY IF EXISTS "Wishlist owner can delete items" ON public.wishlist_items;
CREATE POLICY "Wishlist owner can delete items"
ON public.wishlist_items FOR DELETE
TO authenticated
USING (
  public.get_my_role() = 'santa'
  AND EXISTS (SELECT 1 FROM public.wishlists WHERE wishlists.id = wishlist_id AND wishlists.santa_id = auth.uid())
);

DROP POLICY IF EXISTS "Authenticated users can view orders" ON public.orders;
CREATE POLICY "Authenticated users can view orders"
ON public.orders FOR SELECT
TO authenticated
USING (public.get_my_role() IN ('santa', 'elf'));

DROP POLICY IF EXISTS "Authenticated users can place orders" ON public.orders;
CREATE POLICY "Authenticated users can place orders"
ON public.orders FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = requested_by AND public.get_my_role() = 'elf');

DROP POLICY IF EXISTS "Requesting user can update orders" ON public.orders;
CREATE POLICY "Requesting user can update orders"
ON public.orders FOR UPDATE
TO authenticated
USING (auth.uid() = requested_by AND public.get_my_role() = 'elf')
WITH CHECK (auth.uid() = requested_by AND public.get_my_role() = 'elf');

DROP POLICY IF EXISTS "Requesting user can delete orders" ON public.orders;
CREATE POLICY "Requesting user can delete orders"
ON public.orders FOR DELETE
TO authenticated
USING (auth.uid() = requested_by AND public.get_my_role() = 'elf');
