import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Printer, Download } from "lucide-react";
import { BillTemplate } from "@/components/bill-template";
import type { Customer, Sale, Product, Party } from "@shared/schema";

interface GroupedSale {
  customer: Customer;
  sales: Sale[];
  totalAmount: number;
}

export default function PrintBillsPage() {
  const { t } = useLanguage();
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [billItems, setBillItems] = useState<any[]>([]);

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const getGroupedSales = (): GroupedSale[] => {
    const grouped = sales.reduce((acc, sale) => {
      const customerId = sale.customerId;
      if (!acc[customerId]) {
        const customer = customers.find(c => c.id === customerId);
        if (customer) {
          acc[customerId] = {
            customer,
            sales: [],
            totalAmount: 0,
          };
        }
      }
      
      if (acc[customerId]) {
        acc[customerId].sales.push(sale);
        acc[customerId].totalAmount += parseFloat(sale.total);
      }
      
      return acc;
    }, {} as Record<number, GroupedSale>);

    return Object.values(grouped);
  };

  const handlePrintCustomerBills = (customer: Customer) => {
    const customerSales = sales.filter(sale => sale.customerId === customer.id);
    const items = customerSales.map(sale => {
      const product = products.find(p => p.id === sale.productId);
      return {
        productId: sale.productId,
        product: product!,
        quantity: parseFloat(sale.quantity),
        price: parseFloat(sale.price),
        total: parseFloat(sale.total),
      };
    });

    setSelectedCustomer(customer);
    setBillItems(items);
    setShowBillPreview(true);
  };

  const groupedSales = getGroupedSales();

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">
        {t("Print Bills", "பில் அச்சிடுங்கள்")}
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {groupedSales.map((group) => (
          <Card key={group.customer.id} className="hover:shadow-lg transition-shadow">
            <CardHeader>
              <CardTitle className="text-lg">{group.customer.name}</CardTitle>
              <p className="text-sm text-gray-600">
                {t("Total Sales", "மொத்த விற்பனை")}: {group.sales.length}
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-sm text-gray-600">
                    {t("Total Amount", "மொத்த தொகை")}:
                  </span>
                  <span className="font-bold">₹{group.totalAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-gray-600">
                    {t("Previous Balance", "முந்தைய இருப்பு")}:
                  </span>
                  <span>₹{parseFloat(group.customer.currentBalance || "0").toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span className="text-sm">
                    {t("Grand Total", "மொத்த தொகை")}:
                  </span>
                  <span>₹{(group.totalAmount + parseFloat(group.customer.currentBalance || "0")).toFixed(2)}</span>
                </div>
                <Button 
                  onClick={() => handlePrintCustomerBills(group.customer)}
                  className="w-full mt-3"
                  size="sm"
                >
                  <Printer className="h-4 w-4 mr-2" />
                  {t("Print Bill", "பில் அச்சிடு")}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {groupedSales.length === 0 && (
        <div className="text-center py-12">
          <p className="text-gray-500 text-lg">
            {t("No sales found", "விற்பனை கிடைக்கவில்லை")}
          </p>
        </div>
      )}

      {/* Bill Preview Modal */}
      <BillTemplate
        isOpen={showBillPreview}
        onClose={() => setShowBillPreview(false)}
        billItems={billItems}
        customer={selectedCustomer}
        total={billItems.reduce((sum, item) => sum + item.total, 0)}
      />
    </div>
  );
}