import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type Product, type Party, type PurchaseVoucher } from "@shared/schema";
import { FileText, Edit, XCircle, Filter, Calendar, Package, ShoppingCart, ChevronDown, ChevronRight, Users } from "lucide-react";
import { format } from "date-fns";

export default function PurchaseVoucherManagementPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [expandedParties, setExpandedParties] = useState<Set<number>>(new Set());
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
      // Force invalidate all purchase voucher queries across the app
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-vouchers"] });
      queryClient.refetchQueries({ queryKey: ["/api/purchase-vouchers"] });
      // Also refresh products queries since product availability depends on vouchers
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Group vouchers by party and apply filters
  const groupedVouchers = vouchers.reduce((acc, voucher) => {
    // Apply filters
    const statusMatch = selectedStatus === "all" || 
      (selectedStatus === "active" && voucher.isActive) ||
      (selectedStatus === "closed" && !voucher.isActive);
    const dateMatch = !selectedDate || format(new Date(voucher.voucherDate), 'yyyy-MM-dd') === selectedDate;
    
    if (statusMatch && dateMatch) {
      if (!acc[voucher.partyId]) {
        acc[voucher.partyId] = [];
      }
      acc[voucher.partyId].push(voucher);
    }
    
    return acc;
  }, {} as Record<number, PurchaseVoucher[]>);

  // Toggle party expansion
  const togglePartyExpansion = (partyId: number) => {
    setExpandedParties(prev => {
      const newSet = new Set(prev);
      if (newSet.has(partyId)) {
        newSet.delete(partyId);
      } else {
        newSet.add(partyId);
      }
      return newSet;
    });
  };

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

  // Close all vouchers for a party
  const handleCloseAllPartyVouchers = (partyId: number) => {
    const party = parties.find(p => p.id === partyId);
    const partyVouchers = vouchers.filter(v => v.partyId === partyId && v.isActive);
    
    if (window.confirm(t(
      `Are you sure you want to close all ${partyVouchers.length} active vouchers for ${party?.name}? This action cannot be undone.`,
      `${party?.name} கான ${partyVouchers.length} செயலில் உள்ள வௌச்சர்களை மூட விரும்புகிறீர்களா? இந்த செயலை மாற்ற முடியாது.`
    ))) {
      // Close all active vouchers for this party
      partyVouchers.forEach(voucher => {
        closeVoucherMutation.mutate(voucher.id);
      });
    }
  };

  // Clear filters
  const clearFilters = () => {
    setSelectedStatus("all");
    setSelectedDate("");
  };

  // Calculate statistics
  const activeVouchers = vouchers.filter(v => v.isActive);
  const closedVouchers = vouchers.filter(v => !v.isActive);
  const allFilteredVouchers = Object.values(groupedVouchers).flat();
  const totalValue = allFilteredVouchers.reduce((sum, v) => sum + parseFloat(v.estimatedTotal.toString()), 0);
  const uniqueParties = Object.keys(groupedVouchers).length;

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
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 mb-6">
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
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">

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

          {/* Party-wise Voucher Management */}
          <div className="space-y-4">
            {Object.keys(groupedVouchers).length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <Package className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                <p>{t("No vouchers found matching the filters", "வடிப்பான்களுக்கு பொருந்தும் வௌச்சர்கள் எதுவும் கிடைக்கவில்லை")}</p>
              </div>
            ) : (
              Object.entries(groupedVouchers).map(([partyIdStr, partyVouchers]) => {
                const partyId = parseInt(partyIdStr);
                const party = parties.find(p => p.id === partyId);
                const isExpanded = expandedParties.has(partyId);
                const activeVouchersCount = partyVouchers.filter(v => v.isActive).length;
                const totalValue = partyVouchers.reduce((sum, v) => sum + parseFloat(v.estimatedTotal.toString()), 0);
                
                return (
                  <Card key={partyId} className="border-l-4 border-l-blue-500">
                    <CardHeader className="cursor-pointer" onClick={() => togglePartyExpansion(partyId)}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          {isExpanded ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
                          <Users className="h-5 w-5 text-blue-600" />
                          <div>
                            <h3 className="text-lg font-semibold">{party?.name || `Party ${partyId}`}</h3>
                            <p className="text-sm text-gray-600">
                              {partyVouchers.length} {t("vouchers", "வௌச்சர்கள்")} • 
                              {activeVouchersCount} {t("active", "செயலில்")} • 
                              ₹{totalValue.toFixed(2)} {t("total", "மொத்தம்")}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Badge variant="default" className="bg-blue-100 text-blue-800">
                            {activeVouchersCount} {t("Active", "செயலில்")}
                          </Badge>
                          <Badge variant="secondary">
                            {partyVouchers.length - activeVouchersCount} {t("Closed", "மூடப்பட்டது")}
                          </Badge>
                          {activeVouchersCount > 0 && (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCloseAllPartyVouchers(partyId);
                              }}
                              disabled={closeVoucherMutation.isPending}
                              className="ml-2"
                            >
                              <XCircle className="h-4 w-4 mr-1" />
                              {t("Close All Vouchers", "அனைத்து வௌச்சர்களையும் மூடு")}
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>
                    
                    {isExpanded && (
                      <CardContent>
                        <div className="space-y-3">
                          {partyVouchers.map((voucher) => (
                            <div key={voucher.id} className={`p-4 rounded-lg border ${voucher.isActive ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
                              <div className="grid grid-cols-1 md:grid-cols-6 gap-4 items-center">
                                <div>
                                  <p className="text-sm text-gray-600">{t("Date", "தேதி")}</p>
                                  <p className="font-medium">{format(new Date(voucher.voucherDate), 'dd-MM-yyyy')}</p>
                                </div>
                                <div>
                                  <p className="text-sm text-gray-600">{t("Product", "தயாரிப்பு")}</p>
                                  <p className="font-medium">{getProductName(voucher.productId)}</p>
                                </div>
                                <div>
                                  <p className="text-sm text-gray-600">{t("Quantity", "அளவு")}</p>
                                  <p className="font-medium">{parseFloat(voucher.estimatedQuantity.toString()).toFixed(3)} kg</p>
                                </div>
                                <div>
                                  <p className="text-sm text-gray-600">{t("Price", "விலை")}</p>
                                  <p className="font-medium">₹{parseFloat(voucher.estimatedPrice.toString()).toFixed(2)}</p>
                                </div>
                                <div>
                                  <p className="text-sm text-gray-600">{t("Total", "மொத்தம்")}</p>
                                  <p className="font-bold text-green-600">₹{parseFloat(voucher.estimatedTotal.toString()).toFixed(2)}</p>
                                </div>
                                <div className="flex space-x-2">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openEditDialog(voucher)}
                                    disabled={!voucher.isActive}
                                  >
                                    <Edit className="h-4 w-4" />
                                  </Button>
                                  <div className={`px-3 py-1 rounded-full text-xs font-medium ${
                                    voucher.isActive 
                                      ? 'bg-green-100 text-green-800' 
                                      : 'bg-gray-100 text-gray-800'
                                  }`}>
                                    {voucher.isActive ? t("Active", "செயலில்") : t("Closed", "மூடப்பட்டது")}
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    )}
                  </Card>
                );
              })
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