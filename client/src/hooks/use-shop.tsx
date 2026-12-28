import { useQuery } from '@tanstack/react-query';
import { apiJson, apiRequest } from '@/lib/queryClient';
import { normalizeList } from '@/types/api';
import { useAuth } from './use-auth';

export interface ShopInfo {
  id: number;
  name: string;
  tamilName: string;
  tenantId?: number | null;
  tenantName?: string | null;
  proprietorName?: string | null;
  city?: string | null;
  address: string;
  phone: string | string[] | null;
  email?: string | null;
  gstNumber?: string | null;
  logoUrl?: string | null;
  tradeLabel?: string | null;
  tradeLabelTa?: string | null;
  brandColor?: string | null;
  branchName?: string | null;
  businessName?: string | null;
  isActive?: boolean;
  createdAt?: string | null;
  [key: string]: unknown;
}

export function useShop() {
  const { user } = useAuth();
  const { data: shop, isLoading, error } = useQuery({
    queryKey: ['current-shop', user?.selectedShopId ?? user?.shopId ?? null],
    queryFn: async (): Promise<ShopInfo | null> => {
      try {
        const res = await apiRequest('GET', '/api/current-shop', undefined, {
          suppressUnauthorizedRedirect: true,
        });
        const body = await res.json().catch(() => null);
        return body && typeof body === 'object' && 'id' in body ? (body as ShopInfo) : null;
      } catch {
        // Platform admin with no support shop selected, or endpoint absent:
        // header falls back to tenant/platform branding.
        return null;
      }
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  return { shop: shop ?? undefined, isLoading, error };
}

/** Tenant-scoped shops for the signed-in user (platform: all / support context). */
export function useShops() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['/api/shops'],
    queryFn: async (): Promise<ShopInfo[]> => {
      const payload = await apiJson('GET', '/api/shops');
      return normalizeList<ShopInfo>(payload, 'shops');
    },
    enabled: !!user,
    staleTime: 60_000,
  });
  // Normalize again: another component may have cached an envelope under this key.
  return { ...query, shops: normalizeList<ShopInfo>(query.data, 'shops') };
}

export function useShopById(shopId: number) {
  const { data: shop, isLoading, error } = useQuery({
    queryKey: ['shop', shopId],
    queryFn: () => apiRequest('GET', `/api/shop/${shopId}`).then((r) => r.json()),
    enabled: !!shopId,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  return { shop: shop as ShopInfo | undefined, isLoading, error };
}
