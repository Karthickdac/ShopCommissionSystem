import { useState, useMemo } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/lib/language-context';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Building2 } from 'lucide-react';
import { apiRequest } from '@/lib/queryClient';

interface Shop {
  id: number;
  name: string;
  tamilName: string;
}

export function SuperAdminShopSelector() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [selectedShopId, setSelectedShopId] = useState<string>(user?.selectedShopId ? String(user.selectedShopId) : 'all');

  // Fetch all shops
  const { data: allShops = [] } = useQuery({
    queryKey: ['/api/shops'],
    queryFn: () => fetch('/api/shops').then(r => r.json()),
  });

  const shops = useMemo(() => {
    return Array.isArray(allShops) ? (allShops as Shop[]) : [];
  }, [allShops]);

  // Mutation to select shop
  const selectShopMutation = useMutation({
    mutationFn: async (shopId: string) => {
      const response = await apiRequest('/api/select-shop', {
        method: 'POST',
        body: JSON.stringify({
          shopId: shopId === 'all' ? null : parseInt(shopId)
        })
      });
      return response;
    },
    onSuccess: () => {
      // Reload page to apply shop context
      window.location.reload();
    }
  });

  // Only show for super admin
  if (user?.role !== 'super_admin') {
    return null;
  }

  const handleShopChange = (shopId: string) => {
    setSelectedShopId(shopId);
    selectShopMutation.mutate(shopId);
  };

  return (
    <div className="flex items-center space-x-2 px-3 py-2 bg-blue-50 rounded-lg border border-blue-200">
      <Building2 className="h-4 w-4 text-blue-600" />
      <Select value={selectedShopId} onValueChange={handleShopChange} disabled={selectShopMutation.isPending}>
        <SelectTrigger className="w-48 h-8 text-sm border-0 bg-transparent">
          <SelectValue placeholder={t('Select Shop to Act As', 'கடையைத் தேர்ந்தெடுக்கவும்')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">
            <span>{t('All Shops', 'அனைத்து கடைகள்')}</span>
          </SelectItem>
          {shops.map(shop => (
            <SelectItem key={shop.id} value={String(shop.id)}>
              <div className="flex items-center space-x-2">
                <span className="font-medium">{shop.name}</span>
                <span className="text-xs text-gray-500">({shop.tamilName})</span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
