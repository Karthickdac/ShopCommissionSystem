import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/lib/language-context";
import { Database, Users, MapPin, Truck, Package } from "lucide-react";
import { MastersSection } from "@/components/masters-section";
export default function MastersPage() {
  const { t } = useLanguage();
  const [location] = useLocation();
  const readTab = () => { const tab = new URLSearchParams(window.location.search).get("tab"); return ["places","parties","customers","products"].includes(tab || "") ? tab! : "customers"; };
  const [activeTab, setActiveTab] = useState(readTab);
  useEffect(() => { setActiveTab(readTab()); }, [location, window.location.search]);

  return (
    <div className="p-3 md:p-6 space-y-4 md:space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center space-x-2 text-base md:text-xl">
            <Database className="h-4 w-4 md:h-5 md:w-5" />
            <span>{t("Master Data Management", "முதன்மை தரவு மேலாண்மை")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="px-3 md:px-6">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="flex w-full overflow-x-auto gap-1 h-auto p-1 mb-2">
              <TabsTrigger value="places" className="flex items-center space-x-1 px-3 py-2 shrink-0 text-xs md:text-sm">
                <MapPin className="h-3 w-3 md:h-4 md:w-4" />
                <span>{t("Places", "இடங்கள்")}</span>
              </TabsTrigger>
              <TabsTrigger value="parties" className="flex items-center space-x-1 px-3 py-2 shrink-0 text-xs md:text-sm">
                <Truck className="h-3 w-3 md:h-4 md:w-4" />
                <span>{t("Suppliers", "சப்ளையர்")}</span>
              </TabsTrigger>
              <TabsTrigger value="customers" className="flex items-center space-x-1 px-3 py-2 shrink-0 text-xs md:text-sm">
                <Users className="h-3 w-3 md:h-4 md:w-4" />
                <span>{t("Customers", "வாடிக்கையாளர்")}</span>
              </TabsTrigger>
              <TabsTrigger value="products" className="flex items-center space-x-1 px-3 py-2 shrink-0 text-xs md:text-sm">
                <Package className="h-3 w-3 md:h-4 md:w-4" />
                <span>{t("Products", "தயாரிப்புகள்")}</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="places" className="mt-4">
              <MastersSection type="places" />
            </TabsContent>

            <TabsContent value="parties" className="mt-4">
              <MastersSection type="parties" />
            </TabsContent>

            <TabsContent value="customers" className="mt-4">
              <MastersSection type="customers" />
            </TabsContent>

            <TabsContent value="products" className="mt-4">
              <MastersSection type="products" />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
