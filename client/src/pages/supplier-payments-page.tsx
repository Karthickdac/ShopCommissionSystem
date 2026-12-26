import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient, newIdempotencyKey } from "@/lib/queryClient";
import { type Party, type SupplierPayment, type Purchase, type InsertSupplierPayment } from "@shared/schema";
import { CreditCard, DollarSign, Receipt, History, Printer } from "lucide-react";
import { printBillDocument, supplierPaymentReceiptDocument } from "@/utils/document-print";
import { useShop } from "@/hooks/use-shop";

export default function SupplierPaymentsPage() {
  const { t } = useLanguage();
  const { shop } = useShop();
  const { toast } = useToast();
  
  const [selectedPartyId, setSelectedPartyId] = useState<number | undefined>();
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  const { data: supplierPayments = [] } = useQuery<SupplierPayment[]>({
    queryKey: ["/api/supplier-payments"],
  });

  const createPaymentMutation = useMutation({
    mutationFn: async (payment: InsertSupplierPayment) => {
      const response = await fetch("/api/supplier-payments", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": newIdempotencyKey() },
        body: JSON.stringify(payment),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to create payment");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Payment recorded successfully", "பணம் வெற்றிகரமாக பதிவு செய்யப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/supplier-payments"] });
      clearForm();
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const calculateSupplierBalances = () => {
    const balances = new Map<number, { totalDue: number, totalPaid: number, outstanding: number, party: Party }>();
    
    // Calculate total amounts due from purchases
    purchases.forEach(purchase => {
      const partyId = purchase.partyId;
      const party = parties.find(p => p.id === partyId);
      if (!party) return;
      
      if (!balances.has(partyId)) {
        balances.set(partyId, { totalDue: 0, totalPaid: 0, outstanding: 0, party });
      }
      
      const balance = balances.get(partyId)!;
      balance.totalDue += parseFloat(purchase.netAmount || purchase.total);
    });
    
    // Subtract payments made
    supplierPayments.forEach(payment => {
      const partyId = payment.partyId;
      if (balances.has(partyId)) {
        const balance = balances.get(partyId)!;
        balance.totalPaid += parseFloat(payment.amount);
      }
    });
    
    // Calculate outstanding amounts
    balances.forEach(balance => {
      balance.outstanding = balance.totalDue - balance.totalPaid;
    });
    
    return Array.from(balances.values()).filter(b => b.totalDue > 0);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!selectedPartyId || !amount) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select supplier and enter amount", "தயவுசெய்து விநியோகஸ்தரைத் தேர்ந்தெடுத்து தொகையை உள்ளிடவும்"),
        variant: "destructive",
      });
      return;
    }

    createPaymentMutation.mutate({
      shopId: 1, // TODO: Get from auth context
      partyId: selectedPartyId,
      amount,
      paymentDate: new Date(paymentDate),
      paymentMethod,
      notes: notes || undefined,
    });
  };

  const clearForm = () => {
    setSelectedPartyId(undefined);
    setAmount("");
    setPaymentMethod("cash");
    setNotes("");
    setPaymentDate(new Date().toISOString().split('T')[0]);
  };

  const supplierBalances = calculateSupplierBalances();
  const selectedSupplierBalance = supplierBalances.find(b => b.party.id === selectedPartyId);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t("Supplier Payments", "விநியோகஸ்தர் பணம்")}</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Payment Entry Form */}
        <div className="lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                {t("Record Payment", "பணம் பதிவு")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="supplier">{t("Supplier", "விநியோகஸ்தர்")}</Label>
                  <Select value={selectedPartyId?.toString()} onValueChange={(value) => setSelectedPartyId(parseInt(value))}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("Select supplier", "விநியோகஸ்தரைத் தேர்ந்தெடுக்கவும்")} />
                    </SelectTrigger>
                    <SelectContent>
                      {parties.map((party) => (
                        <SelectItem key={party.id} value={party.id.toString()}>
                          {party.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {selectedSupplierBalance && (
                  <div className="p-3 bg-blue-50 rounded-lg">
                    <div className="text-sm space-y-1">
                      <div className="flex justify-between">
                        <span>{t("Total Due", "மொத்த கடன்")}:</span>
                        <span className="font-semibold">₹{selectedSupplierBalance.totalDue.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>{t("Total Paid", "மொத்த பணம்")}:</span>
                        <span className="font-semibold">₹{selectedSupplierBalance.totalPaid.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-red-600 font-bold">
                        <span>{t("Outstanding", "நிலுவை")}:</span>
                        <span>₹{selectedSupplierBalance.outstanding.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <Label htmlFor="amount">{t("Amount", "தொகை")}</Label>
                  <Input
                    id="amount"
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={t("Enter amount", "தொகையை உள்ளிடவும்")}
                  />
                </div>

                <div>
                  <Label htmlFor="paymentMethod">{t("Payment Method", "பணம் செலுத்தும் முறை")}</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">{t("Cash", "பணம்")}</SelectItem>
                      <SelectItem value="bank">{t("Bank Transfer", "வங்கி பரிமாற்றம்")}</SelectItem>
                      <SelectItem value="upi">{t("UPI", "UPI")}</SelectItem>
                      <SelectItem value="cheque">{t("Cheque", "காசோலை")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="paymentDate">{t("Payment Date", "பணம் செலுத்திய தேதி")}</Label>
                  <Input
                    id="paymentDate"
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                  />
                </div>

                <div>
                  <Label htmlFor="notes">{t("Notes", "குறிப்புகள்")}</Label>
                  <Textarea
                    id="notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t("Optional notes", "விருப்ப குறிப்புகள்")}
                    rows={3}
                  />
                </div>

                <div className="flex gap-2">
                  <Button 
                    type="submit" 
                    disabled={createPaymentMutation.isPending}
                    className="flex-1"
                  >
                    {createPaymentMutation.isPending ? t("Saving...", "சேமிக்கப்படுகிறது...") : t("Record Payment", "பணம் பதிவு")}
                  </Button>
                  <Button type="button" variant="outline" onClick={clearForm}>
                    {t("Clear", "அழி")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Supplier Balances */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                {t("Supplier Outstanding Balances", "விநியோகஸ்தர் நிலுவை தொகைகள்")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Supplier", "விநியோகஸ்தர்")}</TableHead>
                    <TableHead className="text-right">{t("Total Due", "மொத்த கடன்")}</TableHead>
                    <TableHead className="text-right">{t("Total Paid", "மொத்த பணம்")}</TableHead>
                    <TableHead className="text-right">{t("Outstanding", "நிலுவை")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {supplierBalances.map((balance) => (
                    <TableRow 
                      key={balance.party.id}
                      className={balance.outstanding > 0 ? "bg-red-50" : "bg-green-50"}
                    >
                      <TableCell className="font-medium">{balance.party.name}</TableCell>
                      <TableCell className="text-right">₹{balance.totalDue.toFixed(2)}</TableCell>
                      <TableCell className="text-right">₹{balance.totalPaid.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-bold">
                        <span className={balance.outstanding > 0 ? "text-red-600" : "text-green-600"}>
                          ₹{balance.outstanding.toFixed(2)}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                  {supplierBalances.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-gray-500">
                        {t("No supplier balances found", "விநியோகஸ்தர் நிலுவைகள் இல்லை")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Recent Payments */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            {t("Recent Payments", "அண்மைய பணம்")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Date", "தேதி")}</TableHead>
                <TableHead>{t("Supplier", "விநியோகஸ்தர்")}</TableHead>
                <TableHead>{t("Method", "முறை")}</TableHead>
                <TableHead className="text-right">{t("Amount", "தொகை")}</TableHead>
                <TableHead>{t("Notes", "குறிப்புகள்")}</TableHead>
                <TableHead>{t("Receipt", "ரசீது")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {supplierPayments
                .sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime())
                .slice(0, 10)
                .map((payment) => {
                  const party = parties.find(p => p.id === payment.partyId);
                  return (
                    <TableRow key={payment.id}>
                      <TableCell>
                        {new Date(payment.paymentDate).toLocaleDateString('en-IN')}
                      </TableCell>
                      <TableCell>{party?.name || 'Unknown'}</TableCell>
                      <TableCell className="capitalize">{payment.paymentMethod}</TableCell>
                      <TableCell className="text-right font-semibold">₹{parseFloat(payment.amount).toFixed(2)}</TableCell>
                      <TableCell>{payment.notes || '-'}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="sm" onClick={() => printBillDocument(supplierPaymentReceiptDocument({
                          shop: shop ?? {},
                          receiptNo: `PAY-${payment.id}`,
                          dateTime: new Date(payment.paymentDate).toLocaleDateString('en-GB'),
                          supplierName: party?.name || t('Unknown Supplier', 'அறியப்படாத சப்ளையர்'),
                          supplierSub: party?.mobile || undefined,
                          amount: parseFloat(payment.amount),
                          method: String(payment.paymentMethod || '').replace(/_/g, ' '),
                          outstandingAfter: supplierBalances.find((b) => b.party.id === payment.partyId)?.outstanding,
                          notes: payment.notes || undefined,
                        }))}>
                          <Printer className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              {supplierPayments.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-gray-500">
                    {t("No payments recorded yet", "இன்னும் பணம் பதிவு செய்யப்படவில்லை")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}