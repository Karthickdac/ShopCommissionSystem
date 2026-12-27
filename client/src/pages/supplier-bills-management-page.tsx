import { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { type Purchase } from "@shared/schema";
import { Receipt, Edit, Eye, Printer, Send, Search, FileText, MessageSquare, Calendar, RefreshCw, ArrowLeft } from "lucide-react";
import { CompactPurchaseBill } from "@/components/compact-purchase-bill";
import { Link } from "wouter";

interface BillPaymentRow {
  paymentId: number;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  reference: string | null;
}

interface GroupedBill {
  billKey: string;
  billNumber: string;
  billDate: string;
  partyId: number;
  party: { id: number; name: string; mobile: string | null };
  purchaseDate: string;
  items: Purchase[];
  salesTotal: number;
  commissionPercent: string;
  commission: number;
  marketFee: number;
  transport: number;
  iceCharges: number;
  boxCharges: number;
  netAmount: number;
  paidAmount: number;
  balancePayable: number;
  status: 'unpaid' | 'partial' | 'paid';
  payments: BillPaymentRow[];
}

export default function SupplierBillsManagementPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPartyFilter, setSelectedPartyFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [showPreview, setShowPreview] = useState(false);
  const [selectedBill, setSelectedBill] = useState<GroupedBill | null>(null);
  const [showSendDialog, setShowSendDialog] = useState(false);
  const [showDetail, setShowDetail] = useState(false);

  // Grouped purchase bills with supplier payments allocated to each bill
  // (paid / balance / status). The server reconciles unallocated payments
  // FIFO, so advances recorded before a bill still show against it.
  const { data: purchaseBills, refetch: refetchPurchases } = useQuery<{
    bills: any[];
    totals: { netAmount: number; paidAmount: number; balancePayable: number; advanceAmount: number };
  }>({
    queryKey: ["/api/purchase-bills"],
    staleTime: 0,
  });

  const { data: products = [] } = useQuery<any[]>({
    queryKey: ["/api/products"],
  });

  const groupPurchasesByBill = (): GroupedBill[] =>
    (purchaseBills?.bills ?? []).map((bill: any) => ({
      billKey: bill.billKey,
      billNumber: bill.billNumber,
      billDate: bill.billDate,
      partyId: bill.partyId,
      party: bill.party,
      purchaseDate: bill.purchaseDate,
      items: bill.items,
      salesTotal: bill.gross,
      commissionPercent: bill.commissionPercent,
      commission: bill.commission,
      marketFee: bill.marketFee,
      transport: bill.transport,
      iceCharges: bill.iceCharges,
      boxCharges: bill.boxCharges,
      netAmount: bill.netAmount,
      paidAmount: bill.paidAmount ?? 0,
      balancePayable: bill.balancePayable ?? bill.netAmount,
      status: bill.status ?? 'unpaid',
      payments: bill.payments ?? [],
    }));

  const filteredBills = groupPurchasesByBill().filter(bill => {
    const matchesSearch = 
      bill.billNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      bill.party.name.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesParty = selectedPartyFilter === "all" || bill.partyId.toString() === selectedPartyFilter;
    
    const matchesDate = !dateFilter || 
      new Date(bill.purchaseDate).toISOString().split('T')[0] === dateFilter;
    
    return matchesSearch && matchesParty && matchesDate;
  });

  const sendBillMutation = useMutation({
    mutationFn: async (bill: GroupedBill) => {
      const response = await fetch("/api/whatsapp/send-supplier-bill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partyId: bill.partyId,
          billNumber: bill.billNumber,
          items: bill.items.map(item => ({
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
            total: item.total
          })),
          salesTotal: bill.salesTotal,
          commissionPercent: bill.commissionPercent,
          commissionAmount: bill.commission,
          marketFee: bill.marketFee,
          transport: bill.transport,
          iceCharges: bill.iceCharges,
          boxCharges: bill.boxCharges,
          netAmount: bill.netAmount,
          date: new Date(bill.purchaseDate).toLocaleDateString('en-GB')
        }),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to send bill");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("Bill Sent", "பில் அனுப்பப்பட்டது"),
        description: t("Supplier bill sent via WhatsApp successfully", "சப்ளையர் பில் வாட்ஸ்அப் வழியாக வெற்றிகரமாக அனுப்பப்பட்டது"),
      });
      setShowSendDialog(false);
      setSelectedBill(null);
    },
    onError: (error: Error) => {
      toast({
        title: t("Send Failed", "அனுப்புதல் தோல்வி"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const sendPaymentReminderMutation = useMutation({
    mutationFn: async (partyId: number) => {
      const response = await fetch("/api/whatsapp/send-supplier-payment-reminder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partyId }),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to send reminder");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("Reminder Sent", "நினைவூட்டல் அனுப்பப்பட்டது"),
        description: t("Payment reminder sent to supplier", "பணம் செலுத்துதல் நினைவூட்டல் சப்ளையருக்கு அனுப்பப்பட்டது"),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("Send Failed", "அனுப்புதல் தோல்வி"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handlePreview = (bill: GroupedBill) => {
    setSelectedBill(bill);
    setShowDetail(true);
  };

  const statusBadge = (bill: GroupedBill) => {
    const styles = {
      unpaid: "bg-red-100 text-red-700",
      partial: "bg-amber-100 text-amber-700",
      paid: "bg-green-100 text-green-700",
    } as const;
    const labels = {
      unpaid: t("Unpaid", "செலுத்தவில்லை"),
      partial: t("Partial", "பகுதி செலுத்தப்பட்டது"),
      paid: t("Paid", "செலுத்தப்பட்டது"),
    } as const;
    return (
      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${styles[bill.status]}`}>
        {labels[bill.status]}
      </span>
    );
  };

  const handleEdit = (bill: GroupedBill) => {
    const date = new Date(bill.purchaseDate).toISOString().split('T')[0];
    window.location.href = `/supplier-bill?partyId=${bill.partyId}&date=${date}`;
  };

  const handlePrint = (bill: GroupedBill) => {
    setSelectedBill(bill);
    setShowPreview(true);
  };

  const handleSendBill = (bill: GroupedBill) => {
    setSelectedBill(bill);
    setShowSendDialog(true);
  };

  const confirmSendBill = () => {
    if (selectedBill) {
      sendBillMutation.mutate(selectedBill);
    }
  };

  const handleSendPaymentReminder = (partyId: number) => {
    sendPaymentReminderMutation.mutate(partyId);
  };

  const getProductName = (productId: number): string => {
    const product = products.find(p => p.id === productId);
    return product?.englishName || product?.tamilName || "Unknown";
  };

  const uniqueParties = Array.from(new Map(groupPurchasesByBill().map(b => [b.partyId, b.party])).values());

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto p-4 space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center space-x-2">
                <Receipt className="h-6 w-6" />
                <span>{t("Supplier Bills Management", "சப்ளையர் பில்கள் மேலாண்மை")}</span>
              </CardTitle>
              <div className="flex space-x-2">
                <Link href="/supplier-bill">
                  <Button variant="outline" size="sm">
                    <ArrowLeft className="h-4 w-4 mr-2" />
                    {t("Create New Bill", "புதிய பில் உருவாக்கு")}
                  </Button>
                </Link>
                <Button variant="outline" size="sm" onClick={() => refetchPurchases()}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  {t("Refresh", "புதுப்பி")}
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 mb-6">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  placeholder={t("Search bills...", "பில்களைத் தேடு...")}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                  data-testid="input-search-bills"
                />
              </div>
              <Select value={selectedPartyFilter} onValueChange={setSelectedPartyFilter}>
                <SelectTrigger data-testid="select-party-filter">
                  <SelectValue placeholder={t("All Suppliers", "அனைத்து சப்ளையர்கள்")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("All Suppliers", "அனைத்து சப்ளையர்கள்")}</SelectItem>
                  {uniqueParties.map((party) => (
                    <SelectItem key={party.id} value={party.id.toString()}>
                      {party.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center space-x-2">
                <Calendar className="h-4 w-4 text-gray-400" />
                <Input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="flex-1"
                  data-testid="input-date-filter"
                />
              </div>
              <div className="flex items-center justify-end">
                <span className="text-sm text-gray-500">
                  {t("Total Bills", "மொத்த பில்கள்")}: {filteredBills.length}
                </span>
              </div>
            </div>

            <div className="rounded-lg border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-100">
                    <TableHead className="font-semibold">{t("Bill No", "பில் எண்")}</TableHead>
                    <TableHead className="font-semibold">{t("Supplier", "சப்ளையர்")}</TableHead>
                    <TableHead className="font-semibold">{t("Date", "தேதி")}</TableHead>
                    <TableHead className="font-semibold text-right">{t("Items", "பொருட்கள்")}</TableHead>
                    <TableHead className="font-semibold text-right">{t("Sales Total", "விற்பனை")}</TableHead>
                    <TableHead className="font-semibold text-right">{t("Net Amount", "நிகர தொகை")}</TableHead>
                    <TableHead className="font-semibold text-right">{t("Paid", "செலுத்தியது")}</TableHead>
                    <TableHead className="font-semibold text-right">{t("Balance", "நிலுவை")}</TableHead>
                    <TableHead className="font-semibold text-center">{t("Status", "நிலை")}</TableHead>
                    <TableHead className="font-semibold text-center">{t("Actions", "செயல்கள்")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBills.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center py-8 text-gray-500">
                        <FileText className="h-12 w-12 mx-auto mb-2 opacity-50" />
                        <p>{t("No supplier bills found", "சப்ளையர் பில்கள் எதுவும் இல்லை")}</p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredBills.map((bill, index) => (
                      <TableRow 
                        key={`${bill.billNumber}-${bill.partyId}`}
                        className="hover:bg-gray-50"
                        data-testid={`row-bill-${index}`}
                      >
                        <TableCell className="font-medium text-blue-600">
                          {bill.billNumber}
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">{bill.party.name}</div>
                            <div className="text-xs text-gray-500">{bill.party.mobile}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {new Date(bill.purchaseDate).toLocaleDateString('en-GB')}
                        </TableCell>
                        <TableCell className="text-right">
                          {bill.items.length}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          ₹{bill.salesTotal.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-medium text-green-600">
                          ₹{bill.netAmount.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          ₹{bill.paidAmount.toFixed(2)}
                        </TableCell>
                        <TableCell className={`text-right font-bold ${bill.balancePayable > 0 ? "text-red-600" : "text-green-600"}`}>
                          ₹{bill.balancePayable.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-center">{statusBadge(bill)}</TableCell>
                        <TableCell>
                          <div className="flex justify-center space-x-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handlePreview(bill)}
                              title={t("Preview", "முன்னோட்டம்")}
                              data-testid={`button-preview-${index}`}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEdit(bill)}
                              title={t("Edit", "திருத்து")}
                              data-testid={`button-edit-${index}`}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handlePrint(bill)}
                              title={t("Print", "அச்சிடு")}
                              data-testid={`button-print-${index}`}
                            >
                              <Printer className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleSendBill(bill)}
                              className="text-green-600 hover:text-green-700 hover:bg-green-50"
                              title={t("Send via WhatsApp", "வாட்ஸ்அப் வழியாக அனுப்பு")}
                              data-testid={`button-send-${index}`}
                            >
                              <Send className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleSendPaymentReminder(bill.partyId)}
                              className="text-orange-600 hover:text-orange-700 hover:bg-orange-50"
                              title={t("Send Payment Reminder", "பணம் செலுத்துதல் நினைவூட்டல்")}
                              disabled={sendPaymentReminderMutation.isPending}
                              data-testid={`button-reminder-${index}`}
                            >
                              <MessageSquare className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {filteredBills.length > 0 && (
              <div className="mt-4 p-4 bg-blue-50 rounded-lg border border-blue-200">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-sm">
                  <div>
                    <span className="text-blue-600">{t("Total Sales", "மொத்த விற்பனை")}: </span>
                    <span className="font-semibold">
                      ₹{filteredBills.reduce((sum, b) => sum + b.salesTotal, 0).toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-blue-600">{t("Total Commission", "மொத்த கமிஷன்")}: </span>
                    <span className="font-semibold">
                      ₹{filteredBills.reduce((sum, b) => sum + b.commission, 0).toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-green-600">{t("Total Net Amount", "மொத்த நிகர தொகை")}: </span>
                    <span className="font-semibold text-green-600">
                      ₹{filteredBills.reduce((sum, b) => sum + b.netAmount, 0).toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-blue-600">{t("Total Paid", "மொத்த செலுத்தியது")}: </span>
                    <span className="font-semibold">
                      ₹{filteredBills.reduce((sum, b) => sum + b.paidAmount, 0).toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-red-600">{t("Total Balance", "மொத்த நிலுவை")}: </span>
                    <span className="font-semibold text-red-600">
                      ₹{filteredBills.reduce((sum, b) => sum + b.balancePayable, 0).toFixed(2)}
                    </span>
                  </div>
                  {(purchaseBills?.totals.advanceAmount ?? 0) > 0 && (
                    <div>
                      <span className="text-amber-600">{t("Advance (unallocated)", "முன்பணம்")}: </span>
                      <span className="font-semibold text-amber-600">
                        ₹{(purchaseBills?.totals.advanceAmount ?? 0).toFixed(2)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={showSendDialog} onOpenChange={setShowSendDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("Send Bill via WhatsApp", "வாட்ஸ்அப் வழியாக பில் அனுப்பு")}</DialogTitle>
            </DialogHeader>
            {selectedBill && (
              <div className="space-y-4">
                <div className="p-3 md:p-4 bg-gray-50 rounded-lg space-y-2">
                  <p><strong>{t("Bill No", "பில் எண்")}:</strong> {selectedBill.billNumber}</p>
                  <p><strong>{t("Supplier", "சப்ளையர்")}:</strong> {selectedBill.party.name}</p>
                  <p><strong>{t("Mobile", "மொபைல்")}:</strong> {selectedBill.party.mobile || t("Not available", "கிடைக்கவில்லை")}</p>
                  <p><strong>{t("Net Amount", "நிகர தொகை")}:</strong> ₹{selectedBill.netAmount.toFixed(2)}</p>
                  <p><strong>{t("Paid", "செலுத்தியது")}:</strong> ₹{selectedBill.paidAmount.toFixed(2)}</p>
                  <p><strong>{t("Balance Payable", "செலுத்த வேண்டிய நிலுவை")}:</strong> ₹{selectedBill.balancePayable.toFixed(2)} {statusBadge(selectedBill)}</p>
                </div>
                
                {!selectedBill.party.mobile ? (
                  <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                    <p className="text-red-600 text-sm">
                      {t("This supplier does not have a mobile number. Please update their details first.", 
                         "இந்த சப்ளையருக்கு மொபைல் எண் இல்லை. முதலில் அவர்களின் விவரங்களை புதுப்பிக்கவும்.")}
                    </p>
                  </div>
                ) : (
                  <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                    <p className="text-green-700 text-sm">
                      {t("A WhatsApp message with bill details will be sent to the supplier. The bill will be in English.", 
                         "பில் விவரங்களுடன் கூடிய வாட்ஸ்அப் செய்தி சப்ளையருக்கு அனுப்பப்படும். பில் ஆங்கிலத்தில் இருக்கும்.")}
                    </p>
                  </div>
                )}

                <div className="flex justify-end space-x-2">
                  <Button variant="outline" onClick={() => setShowSendDialog(false)}>
                    {t("Cancel", "ரத்து")}
                  </Button>
                  <Button 
                    onClick={confirmSendBill}
                    disabled={!selectedBill.party.mobile || sendBillMutation.isPending}
                    className="bg-green-600 hover:bg-green-700"
                  >
                    {sendBillMutation.isPending ? (
                      <>
                        <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                        {t("Sending...", "அனுப்புகிறது...")}
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4 mr-2" />
                        {t("Send Bill", "பில் அனுப்பு")}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={showDetail} onOpenChange={setShowDetail}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {selectedBill?.billNumber} · {selectedBill?.party.name}
              </DialogTitle>
            </DialogHeader>
            {selectedBill && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>{t("Date", "தேதி")}: <strong>{new Date(selectedBill.purchaseDate).toLocaleDateString('en-GB')}</strong></div>
                  <div>{t("Status", "நிலை")}: {statusBadge(selectedBill)}</div>
                  <div>{t("Sales Total", "விற்பனை")}: <strong>₹{selectedBill.salesTotal.toFixed(2)}</strong></div>
                  <div>{t("Commission", "கமிஷன்")}: <strong>₹{selectedBill.commission.toFixed(2)}</strong></div>
                  <div>{t("Net Amount", "நிகர தொகை")}: <strong>₹{selectedBill.netAmount.toFixed(2)}</strong></div>
                  <div>{t("Paid", "செலுத்தியது")}: <strong>₹{selectedBill.paidAmount.toFixed(2)}</strong></div>
                  <div className="col-span-2">
                    {t("Balance Payable", "செலுத்த வேண்டிய நிலுவை")}:{" "}
                    <strong className={selectedBill.balancePayable > 0 ? "text-red-600" : "text-green-600"}>
                      ₹{selectedBill.balancePayable.toFixed(2)}
                    </strong>
                  </div>
                </div>
                <div>
                  <h4 className="font-semibold text-sm mb-2">{t("Payment History", "பணம் செலுத்திய விவரம்")}</h4>
                  {selectedBill.payments.length === 0 ? (
                    <p className="text-sm text-gray-500">{t("No payments allocated to this bill yet", "இந்த பில்லுக்கு இன்னும் பணம் செலுத்தவில்லை")}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("Date", "தேதி")}</TableHead>
                          <TableHead>{t("Method", "முறை")}</TableHead>
                          <TableHead>{t("Reference", "குறிப்பு")}</TableHead>
                          <TableHead className="text-right">{t("Amount", "தொகை")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedBill.payments.map((payment) => (
                          <TableRow key={`${payment.paymentId}-${payment.amount}`}>
                            <TableCell>{new Date(payment.paymentDate).toLocaleDateString('en-GB')}</TableCell>
                            <TableCell className="capitalize">{payment.paymentMethod}</TableCell>
                            <TableCell>{payment.reference || '-'}</TableCell>
                            <TableCell className="text-right font-medium">₹{payment.amount.toFixed(2)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowDetail(false)}>
                    {t("Close", "மூடு")}
                  </Button>
                  <Button onClick={() => { setShowDetail(false); setShowPreview(true); }}>
                    <Printer className="h-4 w-4 mr-2" />
                    {t("Print Bill", "பில் அச்சிடு")}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {showPreview && selectedBill && (
          <CompactPurchaseBill
            isOpen={showPreview}
            onClose={() => {
              setShowPreview(false);
              setSelectedBill(null);
            }}
            purchases={selectedBill.items.map(item => {
              const product = products.find(p => p.id === item.productId);
              return {
                ...item,
                product: product || { id: item.productId, tamilName: 'Unknown', englishName: 'Unknown', price: '0', unit: 'kg', shopId: 1, createdAt: null },
                party: selectedBill.party as any
              };
            })}
            party={selectedBill.party as any}
            billNumber={selectedBill.billNumber}
            totalAmount={selectedBill.salesTotal}
            paymentInfo={{
              totalPaymentsMade: selectedBill.paidAmount,
              outstandingBalance: selectedBill.balancePayable,
              paymentBreakdown: selectedBill.payments.map((p) => ({
                type: p.paymentMethod, amount: p.amount,
                date: new Date(p.paymentDate).toLocaleDateString('en-GB'),
              })),
            }}
          />
        )}
      </div>
    </div>
  );
}
