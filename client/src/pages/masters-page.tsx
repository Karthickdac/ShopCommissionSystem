import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/lib/language-context";
import { Database, Users, MapPin, Truck, Package } from "lucide-react";
import { MastersSection } from "@/components/masters-section";
import { SidebarLayout } from "@/components/sidebar-layout";

export default function MastersPage() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState("places");

  return (
    <SidebarLayout currentPage="masters">
      <div className="p-6 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Database className="h-5 w-5" />
            <span>{t("Master Data Management", "முதன்மை தரவு மேலாண்மை")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="places" className="flex items-center space-x-2">
                <MapPin className="h-4 w-4" />
                <span>{t("Places", "இடங்கள்")}</span>
              </TabsTrigger>
              <TabsTrigger value="parties" className="flex items-center space-x-2">
                <Truck className="h-4 w-4" />
                <span>{t("Suppliers", "விநியோகஸ்தர்கள்")}</span>
              </TabsTrigger>
              <TabsTrigger value="customers" className="flex items-center space-x-2">
                <Users className="h-4 w-4" />
                <span>{t("Customers", "வாடிக்கையாளர்கள்")}</span>
              </TabsTrigger>
              <TabsTrigger value="products" className="flex items-center space-x-2">
                <Package className="h-4 w-4" />
                <span>{t("Products", "தயாரிப்புகள்")}</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="places" className="mt-6">
              <MastersSection type="places" />
            </TabsContent>

            <TabsContent value="parties" className="mt-6">
              <MastersSection type="parties" />
            </TabsContent>

            <TabsContent value="customers" className="mt-6">
              <MastersSection type="customers" />
            </TabsContent>

            <TabsContent value="products" className="mt-6">
              <MastersSection type="products" />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
      </div>
    </SidebarLayout>
  );
}