/*
# Auto-create profile on signup via database trigger

1. Purpose
- Fixes "new row violates row-level security policy for table profiles".
- Previously the app wrote the profile row from the browser immediately after
  signup. If no session was established yet, the write ran as an anonymous
  request and RLS correctly rejected it.

2. Changes
- New function `public.handle_new_user()` (SECURITY DEFINER): inserts one
  `profiles` row for every newly created auth user, reading `display_name`
  and `role` from the signup metadata the app already sends (with safe
  fallbacks: empty name, 'santa' role).
- New trigger `on_auth_user_created` on `auth.users` AFTER INSERT, so profile
  creation happens server-side regardless of the client's session state.
- The app no longer needs to (and no longer may) write to profiles at signup.

3. Security
- Function is SECURITY DEFINER so it can insert into profiles for the new
  user; trigger fires on auth.users inserts only (server-controlled).
- EXECUTE revoked from PUBLIC/anon: the function is only invoked by the trigger.

4. Notes
- Idempotent: drops existing function/trigger if present before recreating.
- No destructive operations.
*/

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, role, display_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'role', 'santa'),
    COALESCE(NEW.raw_user_meta_data->>'display_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;
