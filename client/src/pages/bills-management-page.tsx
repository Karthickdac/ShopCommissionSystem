import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type Product, type Party, type Purchase } from "@shared/schema";
import { Receipt, Edit, Trash2, Eye, Calendar, Filter, FileText } from "lucide-react";
import { PurchaseBillTemplate } from "@/components/purchase-bill-template";
import { format } from "date-fns";

interface BillGroup {
  partyId: number;
  party: Party;
  date: string;
  purchases: Purchase[];
  totalAmount: number;
  billCount: number;
}

export default function BillsManagementPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [selectedParty, setSelectedParty] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [selectedBill, setSelectedBill] = useState<BillGroup | null>(null);

  const { data: purchases = [], refetch: refetchPurchases } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  // Delete bill mutation
  const deleteBillMutation = useMutation({
    mutationFn: async ({ partyId, date }: { partyId: number; date: string }) => {
      const response = await fetch(`/api/purchases/bill/${partyId}/${date}`, {
        method: "DELETE",
      });
      
      if (!response.ok) {
        throw new Error("Failed to delete bill");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Bill deleted successfully", "பில் வெற்றிகரமாக நீக்கப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchases"] });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Group purchases by party and date
  const groupedBills: BillGroup[] = React.useMemo(() => {
    const groups: { [key: string]: BillGroup } = {};
    
    purchases.forEach(purchase => {
      const dateKey = format(new Date(purchase.purchaseDate), 'yyyy-MM-dd');
      const groupKey = `${purchase.partyId}-${dateKey}`;
      
      if (!groups[groupKey]) {
        const party = parties.find(p => p.id === purchase.partyId);
        if (party) {
          groups[groupKey] = {
            partyId: purchase.partyId,
            party,
            date: dateKey,
            purchases: [],
            totalAmount: 0,
            billCount: 0,
          };
        }
      }
      
      if (groups[groupKey]) {
        groups[groupKey].purchases.push(purchase);
        groups[groupKey].totalAmount += parseFloat(purchase.total || "0");
        groups[groupKey].billCount += 1;
      }
    });
    
    return Object.values(groups).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [purchases, parties]);

  // Filter bills based on selected party and date
  const filteredBills = groupedBills.filter(bill => {
    const partyMatch = !selectedParty || selectedParty === "all" || bill.partyId.toString() === selectedParty;
    const dateMatch = !selectedDate || bill.date === selectedDate;
    return partyMatch && dateMatch;
  });

  const handleEditBill = (bill: BillGroup) => {
    // Navigate to supplier bill page with pre-filled data
    window.location.href = `/supplier-bill?partyId=${bill.partyId}&date=${bill.date}`;
  };

  const handleDeleteBill = (bill: BillGroup) => {
    if (confirm(t("Are you sure you want to delete this bill?", "இந்த பில்லை நிச்சயமாக நீக்க விரும்புகிறீர்களா?"))) {
      deleteBillMutation.mutate({ partyId: bill.partyId, date: bill.date });
    }
  };

  const handlePreviewBill = (bill: BillGroup) => {
    setSelectedBill(bill);
    setShowBillPreview(true);
  };

  const formatDate = (dateString: string) => {
    return format(new Date(dateString), 'dd/MM/yyyy');
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Receipt className="h-5 w-5" />
            <span>{t("Bills Management", "பில்கள் மேலாண்மை")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Filter Controls */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div>
              <label className="block text-sm font-medium mb-2">
                <Filter className="inline h-4 w-4 mr-1" />
                {t("Filter by Supplier", "விநியோகஸ்தர் மூலம் வடிகட்டு")}
              </label>
              <Select value={selectedParty} onValueChange={setSelectedParty}>
                <SelectTrigger className="bg-white">
                  <SelectValue placeholder={t("All Suppliers", "அனைத்து விநியோகஸ்தர்கள்")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("All Suppliers", "அனைத்து விநியோகஸ்தர்கள்")}</SelectItem>
                  {parties.map((party) => (
                    <SelectItem key={party.id} value={party.id.toString()}>
                      {party.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">
                <Calendar className="inline h-4 w-4 mr-1" />
                {t("Filter by Date", "தேதி மூலம் வடிகட்டு")}
              </label>
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-white"
              />
            </div>
            <div className="flex items-end">
              <Button
                variant="outline"
                onClick={() => {
                  setSelectedParty("all");
                  setSelectedDate("");
                }}
                className="w-full"
              >
                {t("Clear Filters", "வடிகட்டிகளை அழி")}
              </Button>
            </div>
          </div>

          {/* Bills Summary */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <Card>
              <CardContent className="p-4">
                <div className="text-2xl font-bold text-blue-600">{filteredBills.length}</div>
                <div className="text-sm text-gray-600">{t("Total Bills", "மொத்த பில்கள்")}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-2xl font-bold text-green-600">
                  ₹{filteredBills.reduce((sum, bill) => sum + bill.totalAmount, 0).toFixed(2)}
                </div>
                <div className="text-sm text-gray-600">{t("Total Amount", "மொத்த தொகை")}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-2xl font-bold text-purple-600">
                  {filteredBills.reduce((sum, bill) => sum + bill.billCount, 0)}
                </div>
                <div className="text-sm text-gray-600">{t("Total Items", "மொத்த பொருட்கள்")}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-2xl font-bold text-orange-600">
                  {new Set(filteredBills.map(bill => bill.partyId)).size}
                </div>
                <div className="text-sm text-gray-600">{t("Active Suppliers", "செயலில் உள்ள விநியோகஸ்தர்கள்")}</div>
              </CardContent>
            </Card>
          </div>

          {/* Bills Table */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t("Recent Bills", "சமீபத்திய பில்கள்")}</CardTitle>
            </CardHeader>
            <CardContent>
              {filteredBills.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <FileText className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                  <p>{t("No bills found", "பில்கள் எதுவும் கிடைக்கவில்லை")}</p>
                  <p className="text-sm">{t("Bills will appear here after generation", "பில்கள் உருவாக்கப்பட்ட பிறகு இங்கே தோன்றும்")}</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Date", "தேதி")}</TableHead>
                      <TableHead>{t("Supplier", "விநியோகஸ்தர்")}</TableHead>
                      <TableHead>{t("Items", "பொருட்கள்")}</TableHead>
                      <TableHead>{t("Total Amount", "மொத்த தொகை")}</TableHead>
                      <TableHead>{t("Status", "நிலை")}</TableHead>
                      <TableHead className="text-right">{t("Actions", "செயல்கள்")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredBills.map((bill) => (
                      <TableRow key={`${bill.partyId}-${bill.date}`}>
                        <TableCell className="font-medium">
                          {formatDate(bill.date)}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-medium">{bill.party.name}</span>
                            <span className="text-xs text-gray-500">{bill.party.mobile}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{bill.billCount} {t("items", "பொருட்கள்")}</Badge>
                        </TableCell>
                        <TableCell>
                          <span className="font-semibold text-green-600">₹{bill.totalAmount.toFixed(2)}</span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-green-600 border-green-600">
                            {t("Generated", "உருவாக்கப்பட்டது")}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end space-x-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handlePreviewBill(bill)}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleEditBill(bill)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDeleteBill(bill)}
                              disabled={deleteBillMutation.isPending}
                              className="text-red-600 border-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </CardContent>
      </Card>

      {/* Bill Preview Modal */}
      {showBillPreview && selectedBill && (
        <PurchaseBillTemplate
          isOpen={showBillPreview}
          onClose={() => setShowBillPreview(false)}
          purchases={selectedBill.purchases.map(p => ({
            ...p,
            product: products.find(prod => prod.id === p.productId),
            party: selectedBill.party
          }))}
          party={selectedBill.party}
          totalAmount={selectedBill.purchases.reduce((sum, p) => sum + (parseFloat(p.total) || 0), 0)}
          billNumber={`PB-${selectedBill.date}-${selectedBill.partyId}`}
        />
      )}
    </div>
  );
}