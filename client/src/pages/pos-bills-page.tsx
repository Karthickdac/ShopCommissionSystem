import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Printer, Eye, Calendar, User } from "lucide-react";
import { SidebarLayout } from "@/components/sidebar-layout";
import { useLanguage } from "@/lib/language-context";
import type { Sale, Customer } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";
import { billPrintHtml, printBillDocument, type BillDocument } from "@/utils/document-print";
import { useShop } from "@/hooks/use-shop";

interface DailyBill {
  customerId: number;
  customerName: string;
  billDate: string;
  items: Sale[];
  totalAmount: number;
  previousBalance: number;
  collectedAmount: number;
  netBalance: number;
}

export default function POSBillsPage() {
  const { t } = useLanguage();
  const { shop } = useShop();
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ["/api/customers"],
  });

  const { data: collections = [] } = useQuery<any[]>({
    queryKey: ["/api/collections"],
  });

  const { data: places = [] } = useQuery<any[]>({ 
    queryKey: ["/api/places"] 
  });

  const { data: products = [] } = useQuery<any[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<any[]>({
    queryKey: ["/api/parties"],
  });

  // Helper function to get customer display name with place
  const getCustomerDisplayName = (customer: CustomerWithBalance) => {
    const place = places.find((p: any) => p.id === customer.placeId);
    const placeName = place ? place.tamilName : "";
    return placeName ? `${customer.name} - ${placeName}` : customer.name;
  };

  // Generate daily bills for selected date
  const generateDailyBills = (): DailyBill[] => {
    const selectedDateStr = new Date(selectedDate).toDateString();
    
    // Filter sales for selected date
    const dateSales = sales.filter(sale => 
      new Date(sale.saleDate).toDateString() === selectedDateStr
    );

    // Group sales by customer
    const customerSales = dateSales.reduce((acc, sale) => {
      if (!acc[sale.customerId]) {
        acc[sale.customerId] = [];
      }
      acc[sale.customerId].push(sale);
      return acc;
    }, {} as Record<number, Sale[]>);

    // Generate bills for each customer
    return Object.entries(customerSales).map(([customerIdStr, customerSalesData]) => {
      const customerId = parseInt(customerIdStr);
      const customer = customers.find(c => c.id === customerId);
      
      if (!customer) return null;

      // Calculate total amount for the day
      const totalAmount = customerSalesData.reduce((sum, sale) => 
        sum + parseFloat(sale.total), 0
      );

      // Get collections for this customer on this date
      const customerCollections = collections.filter((collection: any) => 
        collection.customerId === customerId &&
        new Date(collection.collectionDate).toDateString() === selectedDateStr
      );

      const collectedAmount = customerCollections.reduce((sum: number, collection: any) => 
        sum + parseFloat(collection.amount), 0
      );

      // Calculate balances (simplified - in real scenario, would need proper balance tracking)
      const previousBalance = parseFloat(String(customer.currentBalance ?? "0")) - totalAmount + collectedAmount;
      const netBalance = previousBalance + totalAmount - collectedAmount;

      return {
        customerId,
        customerName: getCustomerDisplayName(customer),
        billDate: selectedDate,
        items: customerSalesData,
        totalAmount,
        previousBalance,
        collectedAmount,
        netBalance,
      };
    }).filter(Boolean) as DailyBill[];
  };

  const dailyBills = generateDailyBills();

  const billDoc = (bill: DailyBill): BillDocument => ({
    shop: shop ?? {},
    titleEn: "Sales Bill",
    titleTa: "விற்பனை பில்",
    dateTime: new Date(bill.billDate).toLocaleDateString('en-GB'),
    partyLabelEn: "Customer",
    partyLabelTa: "வாடிக்கையாளர்",
    partyName: bill.customerName,
    items: bill.items.map((item) => {
      const product = products.find((pr: any) => pr.id === item.productId);
      return {
        name: product?.tamilName || product?.englishName || "மீன்",
        nameSub: product?.englishName,
        qty: parseFloat(item.quantity), unit: "kg",
        rate: parseFloat(item.price), amount: parseFloat(item.total),
      };
    }),
    summary: [
      { labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: bill.previousBalance },
      { labelEn: "Today's Purchase", labelTa: "இன்றைய கொள்முதல்", amount: bill.totalAmount },
      { labelEn: "Amount Collected", labelTa: "வசூல் தொகை", amount: bill.collectedAmount, deduction: true },
      { labelEn: "Net Balance", labelTa: "நிகர பாக்கி", amount: bill.netBalance, bold: true },
    ],
    amountInWordsFor: Math.abs(bill.netBalance),
    paper: "thermal80",
  });

  const printBill = (bill: DailyBill) => printBillDocument(billDoc(bill));

  const previewBill = (bill: DailyBill) => {
    const previewWindow = window.open('', '_blank');
    if (previewWindow) {
      previewWindow.document.write(billPrintHtml(billDoc(bill)));
      previewWindow.document.close();
    }
  };

  return (
    <SidebarLayout currentPage="pos-bills">
      <div className="h-full bg-gray-50 p-6">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-gray-900 mb-2">
              {t("POS Bills", "POS பில்கள்")}
            </h1>
            <p className="text-gray-600">
              {t("Daily customer bills with balance tracking", "நாள்வாரி வாடிக்கையாளர் பில்கள் மற்றும் பாலன்ஸ் கண்காணிப்பு")}
            </p>
          </div>

          {/* Date Selection */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                {t("Select Date", "தேதி தேர்ந்தெடுக்கவும்")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex gap-4 items-end">
                <div>
                  <Label htmlFor="date">{t("Bill Date", "பில் தேதி")}</Label>
                  <Input
                    id="date"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-48"
                  />
                </div>
                <div className="text-sm text-gray-600">
                  {t(`Found ${dailyBills.length} customer bills`, `${dailyBills.length} வாடிக்கையாளர் பில்கள் கண்டறியப்பட்டன`)}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Bills List */}
          {dailyBills.length === 0 ? (
            <Card>
              <CardContent className="text-center py-12">
                <User className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">
                  {t("No bills found", "பில்கள் கிடைக்கவில்லை")}
                </h3>
                <p className="text-gray-600">
                  {t("No customer transactions found for the selected date", "தேர்ந்தெடுக்கப்பட்ட தேதிக்கு வாடிக்கையாளர் பரிவர்த்தனைகள் கிடைக்கவில்லை")}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {dailyBills.map((bill) => (
                <Card key={bill.customerId} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-6">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900">
                          {bill.customerName}
                        </h3>
                        <p className="text-sm text-gray-600">
                          {t("Bill Date", "பில் தேதி")}: {new Date(bill.billDate).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <Badge variant="outline" className="mb-2">
                          {bill.items.length} {t("items", "பொருட்கள்")}
                        </Badge>
                        <p className="text-lg font-bold text-green-600">
                          ₹{bill.totalAmount.toFixed(2)}
                        </p>
                      </div>
                    </div>

                    {/* Balance Summary */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-4 p-3 bg-gray-50 rounded-lg">
                      <div className="text-center">
                        <p className="text-xs text-gray-600">{t("Previous", "முந்தைய")}</p>
                        <p className="font-semibold">₹{bill.previousBalance.toFixed(2)}</p>
                      </div>
                      <div className="text-center">
                        <p className="text-xs text-gray-600">{t("Today's Sale", "இன்றைய விற்பனை")}</p>
                        <p className="font-semibold text-blue-600">₹{bill.totalAmount.toFixed(2)}</p>
                      </div>
                      <div className="text-center">
                        <p className="text-xs text-gray-600">{t("Collected", "வசூலித்தது")}</p>
                        <p className="font-semibold text-green-600">₹{bill.collectedAmount.toFixed(2)}</p>
                      </div>
                      <div className="text-center">
                        <p className="text-xs text-gray-600">{t("Net Balance", "நிகர பாலன்ஸ்")}</p>
                        <p className="font-semibold text-red-600">₹{bill.netBalance.toFixed(2)}</p>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => previewBill(bill)}
                        className="flex items-center gap-2"
                      >
                        <Eye className="h-4 w-4" />
                        {t("Preview", "முன்னோட்டம்")}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => printBill(bill)}
                        className="flex items-center gap-2"
                      >
                        <Printer className="h-4 w-4" />
                        {t("Print", "அச்சிடு")}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </SidebarLayout>
  );
}