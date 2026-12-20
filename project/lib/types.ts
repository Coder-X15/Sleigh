export type UserRole = 'santa' | 'elf' | 'delivery';

export interface Profile {
  id: string;
  role: UserRole;
  display_name: string;
  created_at: string;
}

export type WishlistStatus = 'submitted' | 'sourcing' | 'packed' | 'enlisted' | 'delivered';

export interface WishlistItem {
  id: string;
  wishlist_id: string;
  name: string;
  position: number;
  created_at: string;
}

export interface Wishlist {
  id: string;
  santa_id: string;
  child_name: string;
  address: string;
  notes: string | null;
  status: WishlistStatus;
  created_at: string;
  wishlist_items?: WishlistItem[];
}

export type OrderStatus = 'requested' | 'approved' | 'purchased' | 'packed';

export interface Order {
  id: string;
  wishlist_id: string;
  item_name: string;
  product_url: string | null;
  price: number;
  quantity: number;
  status: OrderStatus;
  requested_by: string;
  created_at: string;
}

export interface ProductResult {
  id: string;
  name: string;
  store: string;
  price: number;
  url: string;
  image: string;
}
