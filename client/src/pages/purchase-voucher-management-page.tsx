import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type Product, type Party, type PurchaseVoucher } from "@shared/schema";
import { FileText, Edit, XCircle, Filter, Calendar, Package, ShoppingCart } from "lucide-react";
import { format } from "date-fns";

export default function PurchaseVoucherManagementPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [selectedParty, setSelectedParty] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<PurchaseVoucher | null>(null);
  const [editForm, setEditForm] = useState({
    partyId: "",
    productId: "",
    estimatedQuantity: "",
    estimatedPrice: "",
    estimatedTotal: "",
    voucherDate: "",
  });

  const { data: vouchers = [], refetch: refetchVouchers } = useQuery<PurchaseVoucher[]>({
    queryKey: ["/api/purchase-vouchers"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  // Update voucher mutation
  const updateVoucherMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: any }) => {
      const response = await fetch(`/api/purchase-vouchers/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      
      if (!response.ok) {
        throw new Error("Failed to update voucher");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Purchase voucher updated successfully", "கொள்முதல் வௌச்சர் வெற்றிகரமாக புதுப்பிக்கப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-vouchers"] });
      setShowEditDialog(false);
      setEditingVoucher(null);
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Close voucher mutation (Sale Close)
  const closeVoucherMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await fetch(`/api/purchase-vouchers/${id}/close`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
      });
      
      if (!response.ok) {
        throw new Error("Failed to close voucher");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Purchase voucher closed successfully", "கொள்முதல் வௌச்சர் வெற்றிகரமாக மூடப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-vouchers"] });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Filter vouchers
  const filteredVouchers = vouchers.filter(voucher => {
    const partyMatch = selectedParty === "all" || voucher.partyId.toString() === selectedParty;
    const statusMatch = selectedStatus === "all" || 
      (selectedStatus === "active" && voucher.isActive) ||
      (selectedStatus === "closed" && !voucher.isActive);
    const dateMatch = !selectedDate || format(new Date(voucher.voucherDate), 'yyyy-MM-dd') === selectedDate;
    
    return partyMatch && statusMatch && dateMatch;
  });

  // Get party and product names
  const getPartyName = (partyId: number) => {
    const party = parties.find(p => p.id === partyId);
    return party ? party.name : `Party ${partyId}`;
  };

  const getProductName = (productId: number) => {
    const product = products.find(p => p.id === productId);
    return product ? `${product.tamilName} (${product.englishName})` : `Product ${productId}`;
  };

  // Open edit dialog
  const openEditDialog = (voucher: PurchaseVoucher) => {
    setEditingVoucher(voucher);
    setEditForm({
      partyId: voucher.partyId.toString(),
      productId: voucher.productId.toString(),
      estimatedQuantity: voucher.estimatedQuantity.toString(),
      estimatedPrice: voucher.estimatedPrice.toString(),
      estimatedTotal: voucher.estimatedTotal.toString(),
      voucherDate: format(new Date(voucher.voucherDate), 'yyyy-MM-dd'),
    });
    setShowEditDialog(true);
  };

  // Handle form changes
  const handleFormChange = (field: string, value: string) => {
    setEditForm(prev => {
      const updated = { ...prev, [field]: value };
      
      // Auto-calculate total when quantity or price changes
      if (field === 'estimatedQuantity' || field === 'estimatedPrice') {
        const quantity = parseFloat(field === 'estimatedQuantity' ? value : updated.estimatedQuantity) || 0;
        const price = parseFloat(field === 'estimatedPrice' ? value : updated.estimatedPrice) || 0;
        updated.estimatedTotal = (quantity * price).toFixed(2);
      }
      
      // Auto-populate price when product is selected
      if (field === 'productId' && value) {
        const product = products.find(p => p.id === parseInt(value));
        if (product) {
          updated.estimatedPrice = product.price.toString();
          const quantity = parseFloat(updated.estimatedQuantity) || 0;
          updated.estimatedTotal = (quantity * parseFloat(product.price)).toFixed(2);
        }
      }
      
      return updated;
    });
  };

  // Save changes
  const handleSave = () => {
    if (!editingVoucher) return;

    const updates = {
      partyId: parseInt(editForm.partyId),
      productId: parseInt(editForm.productId),
      estimatedQuantity: parseFloat(editForm.estimatedQuantity),
      estimatedPrice: parseFloat(editForm.estimatedPrice),
      estimatedTotal: parseFloat(editForm.estimatedTotal),
      voucherDate: editForm.voucherDate,
    };

    updateVoucherMutation.mutate({ id: editingVoucher.id, updates });
  };

  // Close voucher
  const handleCloseVoucher = (voucher: PurchaseVoucher) => {
    if (window.confirm(t(
      "Are you sure you want to close this voucher? This action cannot be undone.",
      "இந்த வௌச்சரை மூட விரும்புகிறீர்களா? இந்த செயலை மாற்ற முடியாது."
    ))) {
      closeVoucherMutation.mutate(voucher.id);
    }
  };

  // Clear filters
  const clearFilters = () => {
    setSelectedParty("all");
    setSelectedStatus("all");
    setSelectedDate("");
  };

  // Calculate statistics
  const activeVouchers = vouchers.filter(v => v.isActive);
  const closedVouchers = vouchers.filter(v => !v.isActive);
  const totalValue = filteredVouchers.reduce((sum, v) => sum + parseFloat(v.estimatedTotal.toString()), 0);
  const uniqueParties = new Set(filteredVouchers.map(v => v.partyId)).size;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <FileText className="h-5 w-5" />
            <span>{t("Purchase Voucher Management", "கொள்முதல் வௌச்சர் மேலாண்மை")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Statistics */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-blue-50 p-4 rounded-lg">
              <div className="flex items-center space-x-2">
                <Package className="h-5 w-5 text-blue-600" />
                <div>
                  <p className="text-sm text-blue-600">{t("Active Vouchers", "செயலில் வௌச்சர்கள்")}</p>
                  <p className="text-xl font-bold text-blue-800">{activeVouchers.length}</p>
                </div>
              </div>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <div className="flex items-center space-x-2">
                <XCircle className="h-5 w-5 text-gray-600" />
                <div>
                  <p className="text-sm text-gray-600">{t("Closed Vouchers", "மூடப்பட்ட வௌச்சர்கள்")}</p>
                  <p className="text-xl font-bold text-gray-800">{closedVouchers.length}</p>
                </div>
              </div>
            </div>
            <div className="bg-green-50 p-4 rounded-lg">
              <div className="flex items-center space-x-2">
                <ShoppingCart className="h-5 w-5 text-green-600" />
                <div>
                  <p className="text-sm text-green-600">{t("Total Value", "மொத்த மதிப்பு")}</p>
                  <p className="text-xl font-bold text-green-800">₹{totalValue.toFixed(2)}</p>
                </div>
              </div>
            </div>
            <div className="bg-purple-50 p-4 rounded-lg">
              <div className="flex items-center space-x-2">
                <Filter className="h-5 w-5 text-purple-600" />
                <div>
                  <p className="text-sm text-purple-600">{t("Suppliers", "சப்ளையர்கள்")}</p>
                  <p className="text-xl font-bold text-purple-800">{uniqueParties}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <Select value={selectedParty} onValueChange={setSelectedParty}>
              <SelectTrigger>
                <SelectValue placeholder={t("Select Party", "கட்சியைத் தேர்ந்தெடுக்கவும்")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("All Parties", "அனைத்து கட்சிகள்")}</SelectItem>
                {parties.map(party => (
                  <SelectItem key={party.id} value={party.id.toString()}>
                    {party.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedStatus} onValueChange={setSelectedStatus}>
              <SelectTrigger>
                <SelectValue placeholder={t("Select Status", "நிலையைத் தேர்ந்தெடுக்கவும்")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("All Status", "அனைத்து நிலை")}</SelectItem>
                <SelectItem value="active">{t("Active", "செயலில்")}</SelectItem>
                <SelectItem value="closed">{t("Closed", "மூடப்பட்டது")}</SelectItem>
              </SelectContent>
            </Select>

            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              placeholder={t("Select Date", "தேதியைத் தேர்ந்தெடுக்கவும்")}
            />

            <Button variant="outline" onClick={clearFilters}>
              {t("Clear Filters", "வடிப்பான்களை அழிக்கவும்")}
            </Button>
          </div>

          {/* Vouchers Table */}
          <div className="border rounded-lg">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Date", "தேதி")}</TableHead>
                  <TableHead>{t("Party", "கட்சி")}</TableHead>
                  <TableHead>{t("Product", "தயாரிப்பு")}</TableHead>
                  <TableHead>{t("Quantity", "அளவு")}</TableHead>
                  <TableHead>{t("Price", "விலை")}</TableHead>
                  <TableHead>{t("Total", "மொத்தம்")}</TableHead>
                  <TableHead>{t("Status", "நிலை")}</TableHead>
                  <TableHead>{t("Actions", "செயல்கள்")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredVouchers.map((voucher) => (
                  <TableRow key={voucher.id}>
                    <TableCell>
                      {format(new Date(voucher.voucherDate), 'dd-MM-yyyy')}
                    </TableCell>
                    <TableCell>{getPartyName(voucher.partyId)}</TableCell>
                    <TableCell>{getProductName(voucher.productId)}</TableCell>
                    <TableCell>{parseFloat(voucher.estimatedQuantity.toString()).toFixed(3)} kg</TableCell>
                    <TableCell>₹{parseFloat(voucher.estimatedPrice.toString()).toFixed(2)}</TableCell>
                    <TableCell>₹{parseFloat(voucher.estimatedTotal.toString()).toFixed(2)}</TableCell>
                    <TableCell>
                      <Badge variant={voucher.isActive ? "default" : "secondary"}>
                        {voucher.isActive ? t("Active", "செயலில்") : t("Closed", "மூடப்பட்டது")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex space-x-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditDialog(voucher)}
                          disabled={!voucher.isActive}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        {voucher.isActive && (
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => handleCloseVoucher(voucher)}
                            disabled={closeVoucherMutation.isPending}
                          >
                            {t("Sale Close", "விற்பனை மூடு")}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {filteredVouchers.length === 0 && (
              <div className="text-center py-8 text-gray-500">
                {t("No vouchers found", "வௌச்சர்கள் எதுவும் கிடைக்கவில்லை")}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Edit Dialog */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {t("Edit Purchase Voucher", "கொள்முதல் வௌச்சரைத் திருத்து")}
            </DialogTitle>
          </DialogHeader>
          
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">
                {t("Party", "கட்சி")}
              </label>
              <Select value={editForm.partyId} onValueChange={(value) => handleFormChange('partyId', value)}>
                <SelectTrigger>
                  <SelectValue placeholder={t("Select Party", "கட்சியைத் தேர்ந்தெடுக்கவும்")} />
                </SelectTrigger>
                <SelectContent>
                  {parties.map(party => (
                    <SelectItem key={party.id} value={party.id.toString()}>
                      {party.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium">
                {t("Product", "தயாரிப்பு")}
              </label>
              <Select value={editForm.productId} onValueChange={(value) => handleFormChange('productId', value)}>
                <SelectTrigger>
                  <SelectValue placeholder={t("Select Product", "தயாரிப்பைத் தேர்ந்தெடுக்கவும்")} />
                </SelectTrigger>
                <SelectContent>
                  {products.map(product => (
                    <SelectItem key={product.id} value={product.id.toString()}>
                      {product.tamilName} ({product.englishName})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium">
                {t("Estimated Quantity (kg)", "மதிப்பிடப்பட்ட அளவு (கிலோ)")}
              </label>
              <Input
                type="number"
                step="0.001"
                value={editForm.estimatedQuantity}
                onChange={(e) => handleFormChange('estimatedQuantity', e.target.value)}
                placeholder="0.000"
              />
            </div>

            <div>
              <label className="text-sm font-medium">
                {t("Estimated Price", "மதிப்பிடப்பட்ட விலை")}
              </label>
              <Input
                type="number"
                step="0.01"
                value={editForm.estimatedPrice}
                onChange={(e) => handleFormChange('estimatedPrice', e.target.value)}
                placeholder="0.00"
              />
            </div>

            <div>
              <label className="text-sm font-medium">
                {t("Estimated Total", "மதிப்பிடப்பட்ட மொத்தம்")}
              </label>
              <Input
                type="number"
                step="0.01"
                value={editForm.estimatedTotal}
                readOnly
                className="bg-gray-50"
              />
            </div>

            <div>
              <label className="text-sm font-medium">
                {t("Voucher Date", "வௌச்சர் தேதி")}
              </label>
              <Input
                type="date"
                value={editForm.voucherDate}
                onChange={(e) => handleFormChange('voucherDate', e.target.value)}
              />
            </div>

            <div className="flex justify-end space-x-2 pt-4">
              <Button variant="outline" onClick={() => setShowEditDialog(false)}>
                {t("Cancel", "ரத்து")}
              </Button>
              <Button 
                onClick={handleSave}
                disabled={updateVoucherMutation.isPending}
              >
                {updateVoucherMutation.isPending 
                  ? t("Saving...", "சேமிக்கப்படுகிறது...") 
                  : t("Save Changes", "மாற்றங்களைச் சேமிக்கவும்")
                }
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}