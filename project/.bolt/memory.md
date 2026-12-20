# Project memory

## Product intent & audience

- **Sleighh** — Next.js app helping mall/street Santas collect children's wishlists and route them to "elves" who source, order, and pack items for Christmas Eve delivery.
- Three user roles with distinct views:
  - **Santa portal**: submit wishlists (child name, delivery address, item list, notes); view submitted wishlists with live status (Submitted → Elves sourcing → Packed → Delivered).
  - **Elf portal**: wishlist queue, Product Finder (currently a dummy simulated e-commerce search; intended to be replaced/augmented by a real web-search agent, likely a Supabase Edge Function), add products as buy-in order requests, and advance order status (Requested → Approved → Purchased → Packed); summary tiles show queue counts and buy-in total.
  - **Delivery Elf view**: see wishlist delivery addresses and delivery status, and mark wishlists delivered.
- Shared single login for all roles; role chosen at signup; post-login redirect goes to the dashboard matching the role.

## Brand personality & voice

- Playful, festive Christmas theme — Santa/elf motif, but structured as a real operations tool.
- Role-flavored headers: red Santa-themed header for Santa portal, green elf-themed header for Elf Workbench.

## Visual design & UX direction

- Christmas palette: red primary, green secondary, white; snowflake-dot background pattern.
- Lucide React icons (per global instructions); shadcn/ui components, Tailwind CSS.
- Wishlists displayed as cards with items and status; elf workbench uses a work-queue layout with a product-finder panel.

## Decisions, constraints & rationale

- Framework: Next.js (App Router); "use client" directives on client components; JSX + Tailwind + shadcn/ui + lucide-react only.
- Backend: Supabase with auth (email/password) and row-level security.
  - Profiles table stores role; wishlists and product-order tables tracked in Supabase.
  - RLS: elves can read wishlists; only the owning Santa can manage wishlist content, while delivery elves may only set delivery status to Delivered.
- Supabase env vars exposed via `NEXT_PUBLIC_` prefix for browser client.
- Product search is intentionally a dummy window for now — the real agent plugs into the Product Finder spot on the Elf page later.
- Build verified passing.

## Open questions & assumptions

- Real product-search agent not yet implemented — placeholder only; assumed to be a Supabase Edge Function querying e-commerce sites.
- Buy-in approval flow: order statuses exist (Requested → Approved → Purchased → Packed), but who approves (role/permissions beyond current RLS) is not yet specified.
- Delivery logistics on Christmas Eve (routes, fulfillment confirmation) not yet designed.
- Assumed single shared accounts DB; no separate Santa/Elf auth systems needed.