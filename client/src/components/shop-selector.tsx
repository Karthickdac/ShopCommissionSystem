import React, { useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/language-context";
import { useAuth } from "@/hooks/use-auth";
import { useQuery } from "@tanstack/react-query";
import { Store, Settings, Users, ChevronDown } from "lucide-react";
import { type Shop } from "@shared/schema";

interface ShopSelectorProps {
  onShopChange?: (shopId: number) => void;
  currentShopId?: number;
  className?: string;
}

export function ShopSelector({ onShopChange, currentShopId, className = "" }: ShopSelectorProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [selectedShopId, setSelectedShopId] = useState<number>(currentShopId || user?.shopId || 0);

  const { data: userShops = [], isLoading } = useQuery<Shop[]>({
    queryKey: ["/api/shops/user"],
    enabled: !!user,
  });

  const currentShop = userShops.find(shop => shop.id === selectedShopId) || userShops[0];
  const canSelectShop = user?.canAccessMultipleShops && userShops.length > 1;

  const handleShopChange = (shopId: string) => {
    const newShopId = parseInt(shopId);
    setSelectedShopId(newShopId);
    onShopChange?.(newShopId);
  };

  const getSubscriptionBadge = (subscriptionType: string) => {
    const badges = {
      basic: { text: t("Basic", "அடிப்படை"), color: "bg-gray-100 text-gray-800" },
      premium: { text: t("Premium", "பிரீமியம்"), color: "bg-blue-100 text-blue-800" },
      enterprise: { text: t("Enterprise", "எண்டர்பிரைஸ்"), color: "bg-purple-100 text-purple-800" }
    };
    
    const badge = badges[subscriptionType as keyof typeof badges] || badges.basic;
    return <Badge className={`text-xs ${badge.color}`}>{badge.text}</Badge>;
  };

  if (isLoading) {
    return (
      <div className={`flex items-center space-x-2 ${className}`}>
        <Store className="h-4 w-4 animate-pulse" />
        <div className="animate-pulse bg-gray-200 h-4 w-32 rounded"></div>
      </div>
    );
  }

  if (!currentShop) {
    return (
      <div className={`flex items-center space-x-2 text-red-600 ${className}`}>
        <Store className="h-4 w-4" />
        <span className="text-sm">{t("No Shop Access", "கடை அணுகல் இல்லை")}</span>
      </div>
    );
  }

  return (
    <div className={`flex items-center space-x-2 ${className}`}>
      <Store className="h-4 w-4 text-blue-600" />
      
      {canSelectShop ? (
        <Select value={selectedShopId.toString()} onValueChange={handleShopChange}>
          <SelectTrigger className="w-auto min-w-[200px] border-none shadow-none p-0 h-auto bg-transparent">
            <SelectValue>
              <div className="flex items-center space-x-2">
                <div className="flex flex-col items-start">
                  <div className="flex items-center space-x-2">
                    <span className="font-medium text-sm">{currentShop.name}</span>
                    {getSubscriptionBadge(currentShop.subscriptionType)}
                  </div>
                  <span className="text-xs text-gray-500">{currentShop.tamilName}</span>
                </div>
                <ChevronDown className="h-3 w-3 opacity-50" />
              </div>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {userShops.map((shop) => (
              <SelectItem key={shop.id} value={shop.id.toString()}>
                <div className="flex items-center space-x-3 py-1">
                  <Store className="h-4 w-4 text-blue-600" />
                  <div className="flex flex-col">
                    <div className="flex items-center space-x-2">
                      <span className="font-medium">{shop.name}</span>
                      {getSubscriptionBadge(shop.subscriptionType)}
                    </div>
                    <span className="text-xs text-gray-500">{shop.tamilName}</span>
                    <div className="flex items-center space-x-2 text-xs text-gray-400">
                      <Users className="h-3 w-3" />
                      <span>{shop.currentUserCount}/{shop.maxUsers} {t("users", "பயனர்கள்")}</span>
                    </div>
                  </div>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <div className="flex flex-col">
          <div className="flex items-center space-x-2">
            <span className="font-medium text-sm">{currentShop.name}</span>
            {getSubscriptionBadge(currentShop.subscriptionType)}
          </div>
          <span className="text-xs text-gray-500">{currentShop.tamilName}</span>
        </div>
      )}

      {user?.role === 'super_admin' && (
        <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
          <Settings className="h-3 w-3" />
        </Button>
      )}
    </div>
  );
}