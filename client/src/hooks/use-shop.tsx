import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/queryClient';

export interface ShopInfo {
  id: number;
  name: string;
  tamilName: string;
  proprietorName?: string;
  address: string;
  phone: string[];
  email?: string;
  gstNumber?: string;
}

export function useShop() {
  const { data: shop, isLoading, error } = useQuery({
    queryKey: ['current-shop'],
    queryFn: () => apiRequest('/api/current-shop'),
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 30 * 60 * 1000, // 30 minutes
  });

  return {
    shop: shop as ShopInfo | undefined,
    isLoading,
    error
  };
}

export function useShopById(shopId: number) {
  const { data: shop, isLoading, error } = useQuery({
    queryKey: ['shop', shopId],
    queryFn: () => apiRequest(`/api/shop/${shopId}`),
    enabled: !!shopId,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  return {
    shop: shop as ShopInfo | undefined,
    isLoading,
    error
  };
}