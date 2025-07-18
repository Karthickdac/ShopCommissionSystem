import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  BarChart3, 
  TrendingUp, 
  Users, 
  Fish, 
  Handshake, 
  Banknote,
  Download,
  Calendar,
  Filter,
  Eye
} from "lucide-react";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Sale, Purchase, Collection, Customer, Product, Party, Shop } from "@shared/schema";

export function ReportsSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0]
  });
  const [previewData, setPreviewData] = useState<any[]>([]);
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewColumns, setPreviewColumns] = useState<any[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<string>("all");
  const [selectedParty, setSelectedParty] = useState<string>("all");
  const [selectedProduct, setSelectedProduct] = useState<string>("all");

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: shops = [] } = useQuery<Shop[]>({
    queryKey: ["/api/shops"],
  });

  const currentShop = shops[0]; // Get the first shop

  const generatePDF = (data: any[], filename: string, headers: string[], title: string) => {
    try {
      if (!data || data.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No data available for report generation", "அறிக்கை உருவாக்கத்திற்கு தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const doc = new jsPDF();
      
      // Enhanced Company Header
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.text("श्री राजा करुप्पन्नासामी तुणै", 105, 15, { align: 'center' });
      
      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.text(currentShop?.name || "K.M.M. FISH TRADERS", 105, 25, { align: 'center' });
      
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text("Fresh Fish Commission Agent", 105, 35, { align: 'center' });
      
      doc.setFontSize(8);
      doc.text(currentShop?.address || "No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001", 105, 45, { align: 'center' });
      
      if (currentShop?.phone && currentShop.phone.length > 0) {
        doc.text(`📱 Ph: ${currentShop.phone.join(" / ")}`, 105, 52, { align: 'center' });
      }
      
      if (currentShop?.email) {
        doc.text(`📧 ${currentShop.email}`, 105, 59, { align: 'center' });
      }
      
      // Add a horizontal line
      doc.setLineWidth(0.5);
      doc.line(20, 65, 190, 65);
      
      // Add report title with better formatting
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text(title, 105, 75, { align: 'center' });
      
      // Add date range with enhanced styling
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(`📅 Report Period: ${new Date(dateRange.startDate).toLocaleDateString('en-GB')} to ${new Date(dateRange.endDate).toLocaleDateString('en-GB')}`, 20, 85);
      
      // Add generation info
      doc.setFontSize(8);
      doc.text(`Generated on: ${new Date().toLocaleDateString('en-GB')} at ${new Date().toLocaleTimeString()}`, 20, 92);
      doc.text(`Total Records: ${data.length}`, 150, 92);
      
      // Create enhanced table with professional styling
      autoTable(doc, {
        startY: 100,
        head: [headers],
        body: data.map(row => headers.map(header => {
          const value = row[header] || '';
          // Ensure proper formatting
          if (header.toLowerCase().includes('amount') || header.toLowerCase().includes('price') || header.toLowerCase().includes('total')) {
            return typeof value === 'number' ? `₹${value.toFixed(2)}` : value;
          }
          return typeof value === 'string' ? value : String(value);
        })),
        styles: {
          fontSize: 8,
          cellPadding: 4,
          font: "helvetica",
          lineColor: [100, 100, 100],
          lineWidth: 0.2,
          fillColor: [255, 255, 255],
        },
        headStyles: {
          fillColor: [52, 152, 219],
          textColor: [255, 255, 255],
          fontSize: 9,
          fontStyle: 'bold',
          halign: 'center',
          valign: 'middle',
          cellPadding: 5,
        },
        bodyStyles: {
          fontSize: 7,
          textColor: [30, 30, 30],
          halign: 'left',
        },
        alternateRowStyles: {
          fillColor: [248, 249, 250],
        },
        columnStyles: {
          0: { cellWidth: 'auto', halign: 'center' },
        1: { cellWidth: 'auto', halign: 'center' },
        2: { cellWidth: 'auto', halign: 'left' },
        3: { cellWidth: 'auto', halign: 'left' },
        4: { cellWidth: 'auto', halign: 'center' },
        5: { cellWidth: 'auto', halign: 'right' },
        6: { cellWidth: 'auto', halign: 'right' },
        7: { cellWidth: 'auto', halign: 'right' },
        8: { cellWidth: 'auto', halign: 'right' },
      },
      margin: { top: 55, left: 14, right: 14 },
      theme: 'striped',
      tableWidth: 'auto',
    });
    
    // Add footer
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.text(`Page ${i} of ${pageCount}`, doc.internal.pageSize.width - 30, doc.internal.pageSize.height - 10);
    }
    
      // Save the PDF
      doc.save(`${filename}_${new Date().toISOString().split('T')[0]}.pdf`);
      
    } catch (error) {
      console.error("Error generating PDF:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate PDF report", "PDF அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const handlePreview = (reportType: string) => {
    try {
      // Clear previous data first
      setPreviewData([]);
      setPreviewTitle("");
      setPreviewColumns([]);
      
      if (reportType.includes("Sales")) {
        const filteredSales = getFilteredSales();
        if (filteredSales.length === 0) {
          toast({
            title: t("No Data", "தரவு இல்லை"),
            description: t("No sales found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு விற்பனை இல்லை"),
            variant: "destructive",
          });
          return;
        }
        
        const data = filteredSales.map(sale => {
          const customer = customers.find(c => c.id === sale.customerId);
          const product = products.find(p => p.id === sale.productId);
          const party = parties.find(p => p.id === sale.partyId);
          
          return {
            billNo: sale.billNo,
            saleDate: new Date(sale.saleDate).toLocaleDateString('en-GB'),
            customer: customer?.name || '',
            productTamil: product?.tamilName || '',
            productEnglish: product?.englishName || '',
            party: party?.name || '',
            quantity: parseFloat(sale.quantity),
            price: parseFloat(sale.price),
            total: parseFloat(sale.total)
          };
        });
        
        setPreviewData(data);
        setPreviewTitle(t('Sales Report', 'விற்பனை அறிக்கை'));
        setPreviewColumns([
          { key: 'billNo', label: 'Bill No', labelTamil: 'பில் எண்' },
          { key: 'saleDate', label: 'Date', labelTamil: 'தேதி' },
          { key: 'customer', label: 'Customer', labelTamil: 'வாடிக்கையாளர்' },
          { key: 'productTamil', label: 'Product Tamil', labelTamil: 'தயாரிப்பு தமிழ்' },
          { key: 'productEnglish', label: 'Product English', labelTamil: 'தயாரிப்பு ஆங்கிலம்' },
          { key: 'party', label: 'Party', labelTamil: 'கட்சி' },
          { key: 'quantity', label: 'Quantity', labelTamil: 'அளவு' },
          { key: 'price', label: 'Price', labelTamil: 'விலை' },
          { key: 'total', label: 'Total', labelTamil: 'மொத்தம்' }
        ]);
      } else if (reportType.includes("Purchase")) {
        const filteredPurchases = getFilteredPurchases();
        if (filteredPurchases.length === 0) {
          toast({
            title: t("No Data", "தரவு இல்லை"),
            description: t("No purchases found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு கொள்முதல் இல்லை"),
            variant: "destructive",
          });
          return;
        }
        
        const data = filteredPurchases.map(purchase => {
          const product = products.find(p => p.id === purchase.productId);
          const party = parties.find(p => p.id === purchase.partyId);
          
          return {
            purchaseDate: new Date(purchase.purchaseDate).toLocaleDateString('en-GB'),
            party: party?.name || '',
            productTamil: product?.tamilName || '',
            productEnglish: product?.englishName || '',
            quantity: parseFloat(purchase.quantity),
            price: parseFloat(purchase.price),
            total: parseFloat(purchase.total)
          };
        });
        
        setPreviewData(data);
        setPreviewTitle(t('Purchase Report', 'கொள்முதல் அறிக்கை'));
        setPreviewColumns([
          { key: 'purchaseDate', label: 'Date', labelTamil: 'தேதி' },
          { key: 'party', label: 'Party', labelTamil: 'கட்சி' },
          { key: 'productTamil', label: 'Product Tamil', labelTamil: 'தயாரிப்பு தமிழ்' },
          { key: 'productEnglish', label: 'Product English', labelTamil: 'தயாரிப்பு ஆங்கிலம்' },
          { key: 'quantity', label: 'Quantity', labelTamil: 'அளவு' },
          { key: 'price', label: 'Price', labelTamil: 'விலை' },
          { key: 'total', label: 'Total', labelTamil: 'மொத்தம்' }
        ]);
      } else if (reportType.includes("Collection")) {
        const filteredCollections = getFilteredCollections();
        if (filteredCollections.length === 0) {
          toast({
            title: t("No Data", "தரவு இல்லை"),
            description: t("No collections found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு வசூல் இல்லை"),
            variant: "destructive",
          });
          return;
        }
        
        const data = filteredCollections.map(collection => {
          const customer = customers.find(c => c.id === collection.customerId);
          
          return {
            collectionDate: new Date(collection.collectionDate).toLocaleDateString('en-GB'),
            customer: customer?.name || '',
            amount: parseFloat(collection.amount),
            notes: collection.notes || ''
          };
        });
        
        setPreviewData(data);
        setPreviewTitle(t('Collection Report', 'வசூல் அறிக்கை'));
        setPreviewColumns([
          { key: 'collectionDate', label: 'Date', labelTamil: 'தேதி' },
          { key: 'customer', label: 'Customer', labelTamil: 'வாடிக்கையாளர்' },
          { key: 'amount', label: 'Amount', labelTamil: 'தொகை' },
          { key: 'notes', label: 'Notes', labelTamil: 'குறிப்புகள்' }
        ]);
      } else if (reportType.includes("Item-wise")) {
        const itemSales = products.map(product => {
          const productSales = sales.filter(sale => sale.productId === product.id);
          const totalQuantity = productSales.reduce((sum, sale) => sum + parseFloat(sale.quantity), 0);
          const totalValue = productSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
          
          return {
            productTamil: product.tamilName,
            productEnglish: product.englishName,
            totalQuantity: totalQuantity,
            totalValue: totalValue,
            transactions: productSales.length
          };
        }).filter(item => item.totalQuantity > 0);
        
        if (itemSales.length === 0) {
          toast({
            title: t("No Data", "தரவு இல்லை"),
            description: t("No product sales found", "தயாரிப்பு விற்பனை இல்லை"),
            variant: "destructive",
          });
          return;
        }
        
        setPreviewData(itemSales);
        setPreviewTitle(t('Item-wise Report', 'பொருள் வாரியான அறிக்கை'));
        setPreviewColumns([
          { key: 'productTamil', label: 'Product Tamil', labelTamil: 'தயாரிப்பு தமிழ்' },
          { key: 'productEnglish', label: 'Product English', labelTamil: 'தயாரிப்பு ஆங்கிலம்' },
          { key: 'totalQuantity', label: 'Total Quantity', labelTamil: 'மொத்த அளவு' },
          { key: 'totalValue', label: 'Total Value', labelTamil: 'மொத்த மதிப்பு' },
          { key: 'transactions', label: 'Transactions', labelTamil: 'பரிவர்த்தனைகள்' }
        ]);
      } else if (reportType.includes("Party-wise")) {
        const partyTransactions = parties.map(party => {
          const partyPurchases = purchases.filter(purchase => purchase.partyId === party.id);
          const partySales = sales.filter(sale => sale.partyId === party.id);
          
          const totalPurchases = partyPurchases.reduce((sum, purchase) => sum + parseFloat(purchase.total), 0);
          const totalSales = partySales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
          
          return {
            party: party.name,
            mobile: party.mobile,
            totalPurchases: totalPurchases,
            totalSales: totalSales,
            profitLoss: totalSales - totalPurchases,
            purchaseTransactions: partyPurchases.length,
            salesTransactions: partySales.length
          };
        }).filter(item => item.totalPurchases > 0 || item.totalSales > 0);
        
        if (partyTransactions.length === 0) {
          toast({
            title: t("No Data", "தரவு இல்லை"),
            description: t("No party transactions found", "கட்சி பரிவர்த்தனைகள் இல்லை"),
            variant: "destructive",
          });
          return;
        }
        
        setPreviewData(partyTransactions);
        setPreviewTitle(t('Party-wise Report', 'கட்சி வாரியான அறிக்கை'));
        setPreviewColumns([
          { key: 'party', label: 'Party', labelTamil: 'கட்சி' },
          { key: 'mobile', label: 'Mobile', labelTamil: 'மொபைல்' },
          { key: 'totalPurchases', label: 'Total Purchases', labelTamil: 'மொத்த கொள்முதல்' },
          { key: 'totalSales', label: 'Total Sales', labelTamil: 'மொத்த விற்பனை' },
          { key: 'profitLoss', label: 'Profit/Loss', labelTamil: 'இலாபம்/நஷ்டம்' },
          { key: 'purchaseTransactions', label: 'Purchase Transactions', labelTamil: 'கொள்முதல் பரிவர்த்தனைகள்' },
          { key: 'salesTransactions', label: 'Sales Transactions', labelTamil: 'விற்பனை பரிவர்த்தனைகள்' }
        ]);
      } else if (reportType.includes("Customer")) {
        const customerStats = customers.map(customer => {
          const customerSales = sales.filter(sale => sale.customerId === customer.id);
          const customerCollections = collections.filter(collection => collection.customerId === customer.id);
          
          const totalSales = customerSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
          const totalCollections = customerCollections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
          
          return {
            customer: customer.name,
            mobile: customer.mobile || '',
            sales: totalSales,
            collections: totalCollections,
            balance: parseFloat(customer.currentBalance || "0"),
            salesCount: customerSales.length,
            collectionsCount: customerCollections.length
          };
        }).filter(item => item.sales > 0 || item.collections > 0);
        
        if (customerStats.length === 0) {
          toast({
            title: t("No Data", "தரவு இல்லை"),
            description: t("No customer transactions found", "வாடிக்கையாளர் பரிவர்த்தனைகள் இல்லை"),
            variant: "destructive",
          });
          return;
        }
        
        setPreviewData(customerStats);
        setPreviewTitle(t('Customer Report', 'வாடிக்கையாளர் அறிக்கை'));
        setPreviewColumns([
          { key: 'customer', label: 'Customer', labelTamil: 'வாடிக்கையாளர்' },
          { key: 'mobile', label: 'Mobile', labelTamil: 'மொபைல்' },
          { key: 'sales', label: 'Total Sales', labelTamil: 'மொத்த விற்பனை' },
          { key: 'collections', label: 'Total Collections', labelTamil: 'மொத்த வசூல்' },
          { key: 'balance', label: 'Current Balance', labelTamil: 'தற்போதைய பாக்கி' },
          { key: 'salesCount', label: 'Sales Count', labelTamil: 'விற்பனை எண்ணிக்கை' },
          { key: 'collectionsCount', label: 'Collections Count', labelTamil: 'வசூல் எண்ணிக்கை' }
        ]);
      }
      
      setShowPreview(true);
    } catch (error) {
      console.error("Error generating preview:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate preview", "முன்னோட்டம் உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const getFilteredSales = () => {
    return sales.filter(sale => {
      const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
      const dateInRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      const customerMatch = selectedCustomer === "all" || sale.customerId.toString() === selectedCustomer;
      const partyMatch = selectedParty === "all" || sale.partyId.toString() === selectedParty;
      const productMatch = selectedProduct === "all" || sale.productId.toString() === selectedProduct;
      
      return dateInRange && customerMatch && partyMatch && productMatch;
    });
  };

  const getFilteredCollections = () => {
    return collections.filter(collection => {
      const collectionDate = new Date(collection.collectionDate).toISOString().split('T')[0];
      const dateInRange = collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate;
      const customerMatch = selectedCustomer === "all" || collection.customerId.toString() === selectedCustomer;
      
      return dateInRange && customerMatch;
    });
  };

  const getFilteredPurchases = () => {
    return purchases.filter(purchase => {
      const purchaseDate = new Date(purchase.purchaseDate).toISOString().split('T')[0];
      const dateInRange = purchaseDate >= dateRange.startDate && purchaseDate <= dateRange.endDate;
      const partyMatch = selectedParty === "all" || purchase.partyId.toString() === selectedParty;
      const productMatch = selectedProduct === "all" || purchase.productId.toString() === selectedProduct;
      
      return dateInRange && partyMatch && productMatch;
    });
  };

  const generateSalesReport = () => {
    try {
      // Filter sales by date range
      const filteredSales = sales.filter(sale => {
        if (!sale.saleDate) return false;
        const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
        return saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      });

      if (filteredSales.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No sales found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் விற்பனை இல்லை"),
          variant: "destructive",
        });
        return;
      }

      // Prepare data for CSV
      const csvData = filteredSales.map(sale => {
        const customer = customers.find(c => c.id === sale.customerId);
        const product = products.find(p => p.id === sale.productId);
        const party = parties.find(p => p.id === sale.partyId);
        
        return {
          'Bill No': sale.billNo,
          'Date': new Date(sale.saleDate).toLocaleDateString('en-GB'),
          'Customer': customer?.name || '',
          'Product Tamil': product?.tamilName || '',
          'Product English': product?.englishName || '',
          'Party': party?.name || '',
          'Quantity': sale.quantity,
          'Price': sale.price,
          'Total': sale.total
        };
      });

      const headers = ['Bill No', 'Date', 'Customer', 'Product Tamil', 'Product English', 'Party', 'Quantity', 'Price', 'Total'];
      generatePDF(csvData, 'sales_report', headers, t('Sales Report', 'விற்பனை அறிக்கை'));

      // Calculate totals
      const totalSales = filteredSales.reduce((sum, sale) => sum + parseFloat(sale.total || "0"), 0);
      
      toast({
        title: t("Sales Report Downloaded", "விற்பனை அறிக்கை பதிவிறக்கப்பட்டது"),
        description: t(`Total Sales: ₹${totalSales.toFixed(2)} (${filteredSales.length} transactions)`, 
                      `மொத்த விற்பனை: ₹${totalSales.toFixed(2)} (${filteredSales.length} பரிவர்த்தனைகள்)`),
      });
    } catch (error) {
      console.error("Error generating sales report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate sales report", "விற்பனை அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const generatePurchaseReport = () => {
    try {
      const filteredPurchases = purchases.filter(purchase => {
        if (!purchase.purchaseDate) return false;
        const purchaseDate = new Date(purchase.purchaseDate).toISOString().split('T')[0];
        return purchaseDate >= dateRange.startDate && purchaseDate <= dateRange.endDate;
      });

      if (filteredPurchases.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No purchases found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் கொள்முதல் இல்லை"),
          variant: "destructive",
        });
        return;
      }

      // Prepare data for CSV
      const csvData = filteredPurchases.map(purchase => {
        const product = products.find(p => p.id === purchase.productId);
        const party = parties.find(p => p.id === purchase.partyId);
        
        return {
          'Date': new Date(purchase.purchaseDate).toLocaleDateString('en-GB'),
          'Party': party?.name || '',
          'Product Tamil': product?.tamilName || '',
          'Product English': product?.englishName || '',
          'Quantity': purchase.quantity,
          'Price': purchase.price,
          'Total': purchase.total
        };
      });

      const headers = ['Date', 'Party', 'Product Tamil', 'Product English', 'Quantity', 'Price', 'Total'];
      generatePDF(csvData, 'purchase_report', headers, t('Purchase Report', 'கொள்முதல் அறிக்கை'));

      const totalPurchases = filteredPurchases.reduce((sum, purchase) => sum + parseFloat(purchase.total || "0"), 0);

      toast({
        title: t("Purchase Report Downloaded", "கொள்முதல் அறிக்கை பதிவிறக்கப்பட்டது"),
        description: t(`Total Purchases: ₹${totalPurchases.toFixed(2)} (${filteredPurchases.length} transactions)`, 
                      `மொத்த கொள்முதல்: ₹${totalPurchases.toFixed(2)} (${filteredPurchases.length} பரிவர்த்தனைகள்)`),
      });
    } catch (error) {
      console.error("Error generating purchase report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate purchase report", "கொள்முதல் அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const generateCollectionReport = () => {
    const filteredCollections = collections.filter(collection => {
      const collectionDate = new Date(collection.collectionDate).toISOString().split('T')[0];
      return collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate;
    });

    if (filteredCollections.length === 0) {
      toast({
        title: t("No Data", "தரவு இல்லை"),
        description: t("No collections found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் வசூல் இல்லை"),
        variant: "destructive",
      });
      return;
    }

    // Prepare data for CSV
    const csvData = filteredCollections.map(collection => {
      const customer = customers.find(c => c.id === collection.customerId);
      
      return {
        'Date': new Date(collection.collectionDate).toLocaleDateString('en-GB'),
        'Customer': customer?.name || '',
        'Amount': collection.amount,
        'Notes': collection.notes || ''
      };
    });

    const headers = ['Date', 'Customer', 'Amount', 'Notes'];
    generatePDF(csvData, 'collection_report', headers, t('Collection Report', 'வசூல் அறிக்கை'));

    const totalCollections = filteredCollections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
    const outstandingBalance = customers.reduce((sum, customer) => sum + parseFloat(customer.currentBalance || "0"), 0);

    toast({
      title: t("Collection Report Downloaded", "வசூல் அறிக்கை பதிவிறக்கப்பட்டது"),
      description: t(`Collections: ₹${totalCollections.toFixed(2)}, Outstanding: ₹${Math.abs(outstandingBalance).toFixed(2)}`, 
                   `வசூல்: ₹${totalCollections.toFixed(2)}, மீதம்: ₹${Math.abs(outstandingBalance).toFixed(2)}`),
    });
  };

  const generateItemWiseReport = () => {
    const itemSales = products.map(product => {
      const productSales = sales.filter(sale => sale.productId === product.id);
      const totalQuantity = productSales.reduce((sum, sale) => sum + parseFloat(sale.quantity), 0);
      const totalValue = productSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      
      return {
        'Product Tamil': product.tamilName,
        'Product English': product.englishName,
        'Total Quantity': totalQuantity.toFixed(3),
        'Total Value': totalValue.toFixed(2),
        'Transactions': productSales.length
      };
    }).filter(item => parseFloat(item['Total Quantity']) > 0);

    if (itemSales.length === 0) {
      toast({
        title: t("No Data", "தரவு இல்லை"),
        description: t("No product sales found", "தயாரிப்பு விற்பனை இல்லை"),
        variant: "destructive",
      });
      return;
    }

    const headers = ['Product Tamil', 'Product English', 'Total Quantity', 'Total Value', 'Transactions'];
    generatePDF(itemSales, 'itemwise_report', headers, t('Item-wise Report', 'பொருள் வாரியான அறிக்கை'));

    toast({
      title: t("Item-wise Report Downloaded", "பொருள் வாரியான அறிக்கை பதிவிறக்கப்பட்டது"),
      description: t(`${itemSales.length} products analyzed`, `${itemSales.length} தயாரிப்புகள் பகுப்பாய்வு செய்யப்பட்டன`),
    });
  };

  const generatePartyWiseReport = () => {
    const partyTransactions = parties.map(party => {
      const partyPurchases = purchases.filter(purchase => purchase.partyId === party.id);
      const partySales = sales.filter(sale => sale.partyId === party.id);
      
      const totalPurchases = partyPurchases.reduce((sum, purchase) => sum + parseFloat(purchase.total), 0);
      const totalSales = partySales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      
      return {
        'Party': party.name,
        'Mobile': party.mobile,
        'Total Purchases': totalPurchases.toFixed(2),
        'Total Sales': totalSales.toFixed(2),
        'Profit/Loss': (totalSales - totalPurchases).toFixed(2),
        'Purchase Transactions': partyPurchases.length,
        'Sales Transactions': partySales.length
      };
    }).filter(item => parseFloat(item['Total Purchases']) > 0 || parseFloat(item['Total Sales']) > 0);

    if (partyTransactions.length === 0) {
      toast({
        title: t("No Data", "தரவு இல்லை"),
        description: t("No party transactions found", "கட்சி பரிவர்த்தனைகள் இல்லை"),
        variant: "destructive",
      });
      return;
    }

    const headers = ['Party', 'Mobile', 'Total Purchases', 'Total Sales', 'Profit/Loss', 'Purchase Transactions', 'Sales Transactions'];
    generatePDF(partyTransactions, 'partywise_report', headers, t('Party-wise Report', 'கட்சி வாரியான அறிக்கை'));

    toast({
      title: t("Party-wise Report Downloaded", "கட்சி வாரியான அறிக்கை பதிவிறக்கப்பட்டது"),
      description: t(`${partyTransactions.length} parties analyzed`, `${partyTransactions.length} கட்சிகள் பகுப்பாய்வு செய்யப்பட்டன`),
    });
  };

  const generateCustomerReport = () => {
    try {
      const customerStats = customers.map(customer => {
        const customerSales = sales.filter(sale => sale.customerId === customer.id);
        const customerCollections = collections.filter(collection => collection.customerId === customer.id);
        
        const totalSales = customerSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
        const totalCollections = customerCollections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
        
        return {
          'Customer': customer.name,
          'Mobile': customer.mobile || '',
          'Total Sales': totalSales.toFixed(2),
          'Total Collections': totalCollections.toFixed(2),
          'Current Balance': parseFloat(customer.currentBalance || "0").toFixed(2),
          'Sales Count': customerSales.length,
          'Collections Count': customerCollections.length
        };
      }).filter(item => parseFloat(item['Total Sales']) > 0 || parseFloat(item['Total Collections']) > 0);

      if (customerStats.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No customer transactions found", "வாடிக்கையாளர் பரிவர்த்தனைகள் இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const headers = ['Customer', 'Mobile', 'Total Sales', 'Total Collections', 'Current Balance', 'Sales Count', 'Collections Count'];
      generatePDF(customerStats, 'customer_report', headers, t('Customer Report', 'வாடிக்கையாளர் அறிக்கை'));

      const totalCustomerSales = customerStats.reduce((sum, customer) => sum + parseFloat(customer['Total Sales']), 0);
      const totalCustomerCollections = customerStats.reduce((sum, customer) => sum + parseFloat(customer['Total Collections']), 0);

      toast({
        title: t("Customer Report Downloaded", "வாடிக்கையாளர் அறிக்கை பதிவிறக்கப்பட்டது"),
        description: t(`Sales: ₹${totalCustomerSales.toFixed(2)}, Collections: ₹${totalCustomerCollections.toFixed(2)}`, 
                      `விற்பனை: ₹${totalCustomerSales.toFixed(2)}, வசூல்: ₹${totalCustomerCollections.toFixed(2)}`),
      });
    } catch (error) {
      console.error("Error generating customer report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate customer report", "வாடிக்கையாளர் அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const reportCards = [
    {
      title: t("Sales Report", "விற்பனை அறிக்கை"),
      description: t("Daily, weekly, and monthly sales analysis", "தினசரி, வாராந்திர, மற்றும் மாதாந்திர விற்பனை பகுப்பாய்வு"),
      icon: TrendingUp,
      color: "blue",
      action: generateSalesReport
    },
    {
      title: t("Purchase Report", "கொள்முதல் அறிக்கை"),
      description: t("Purchase analysis by party and product", "கட்சி மற்றும் தயாரிப்பு வாரியாக கொள்முதல் பகுப்பாய்வு"),
      icon: BarChart3,
      color: "green",
      action: generatePurchaseReport
    },
    {
      title: t("Collection Report", "வசூல் அறிக்கை"),
      description: t("Union collection tracking and outstanding balances", "சங்க வசூல் கண்காணிப்பு மற்றும் மீதமுள்ள தொகைகள்"),
      icon: Banknote,
      color: "orange",
      action: generateCollectionReport
    },
    {
      title: t("Item-wise Report", "பொருள் வாரியான அறிக்கை"),
      description: t("Product performance and inventory analysis", "தயாரிப்பு செயல்திறன் மற்றும் சரக்கு பகுப்பாய்வு"),
      icon: Fish,
      color: "purple",
      action: generateItemWiseReport
    },
    {
      title: t("Party-wise Report", "கட்சி வாரியான அறிக்கை"),
      description: t("Supplier performance and transaction history", "சப்ளையர் செயல்திறன் மற்றும் பரிவர்த்தனை வரலாறு"),
      icon: Handshake,
      color: "teal",
      action: generatePartyWiseReport
    },
    {
      title: t("Customer Report", "வாடிக்கையாளர் அறிக்கை"),
      description: t("Customer transaction history and credit analysis", "வாடிக்கையாளர் பரிவர்த்தனை வரலாறு மற்றும் கடன் பகுப்பாய்வு"),
      icon: Users,
      color: "pink",
      action: generateCustomerReport
    }
  ];

  const getColorClasses = (color: string) => {
    const colorMap = {
      blue: "bg-blue-50 border-blue-200 text-blue-800",
      green: "bg-green-50 border-green-200 text-green-800",
      orange: "bg-orange-50 border-orange-200 text-orange-800",
      purple: "bg-purple-50 border-purple-200 text-purple-800",
      teal: "bg-teal-50 border-teal-200 text-teal-800",
      pink: "bg-pink-50 border-pink-200 text-pink-800"
    };
    return colorMap[color as keyof typeof colorMap] || colorMap.blue;
  };

  const getButtonColorClasses = (color: string) => {
    const colorMap = {
      blue: "bg-blue-600 hover:bg-blue-700",
      green: "bg-green-600 hover:bg-green-700",
      orange: "bg-orange-600 hover:bg-orange-700",
      purple: "bg-purple-600 hover:bg-purple-700",
      teal: "bg-teal-600 hover:bg-teal-700",
      pink: "bg-pink-600 hover:bg-pink-700"
    };
    return colorMap[color as keyof typeof colorMap] || colorMap.blue;
  };

  const getIconColorClasses = (color: string) => {
    const colorMap = {
      blue: "text-blue-600",
      green: "text-green-600",
      orange: "text-orange-600",
      purple: "text-purple-600",
      teal: "text-teal-600",
      pink: "text-pink-600"
    };
    return colorMap[color as keyof typeof colorMap] || colorMap.blue;
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">
        {t("Reports", "அறிக்கைகள்")}
      </h2>

      {/* Date Range Filter */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Filter className="h-5 w-5" />
            <span>{t("Report Filters", "அறிக்கை வடிகட்டிகள்")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("Start Date", "தொடக்க தேதி")}
              </label>
              <Input
                type="date"
                value={dateRange.startDate}
                onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("End Date", "முடிவு தேதி")}
              </label>
              <Input
                type="date"
                value={dateRange.endDate}
                onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("Customer", "வாடிக்கையாளர்")}
              </label>
              <Select value={selectedCustomer} onValueChange={setSelectedCustomer}>
                <SelectTrigger>
                  <SelectValue placeholder={t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")}</SelectItem>
                  {customers.map((customer) => (
                    <SelectItem key={customer.id} value={customer.id.toString()}>
                      {customer.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("Party", "கட்சி")}
              </label>
              <Select value={selectedParty} onValueChange={setSelectedParty}>
                <SelectTrigger>
                  <SelectValue placeholder={t("All Parties", "அனைத்து கட்சிகள்")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("All Parties", "அனைத்து கட்சிகள்")}</SelectItem>
                  {parties.map((party) => (
                    <SelectItem key={party.id} value={party.id.toString()}>
                      {party.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("Product", "தயாரிப்பு")}
              </label>
              <Select value={selectedProduct} onValueChange={setSelectedProduct}>
                <SelectTrigger>
                  <SelectValue placeholder={t("All Products", "அனைத்து தயாரிப்புகள்")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("All Products", "அனைத்து தயாரிப்புகள்")}</SelectItem>
                  {products.map((product) => (
                    <SelectItem key={product.id} value={product.id.toString()}>
                      {product.tamilName} ({product.englishName})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button variant="outline" className="w-full">
                <Calendar className="h-4 w-4 mr-2" />
                {t("Apply Filters", "வடிகட்டிகளை பயன்படுத்து")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Report Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {reportCards.map((report, index) => {
          const Icon = report.icon;
          return (
            <Card key={index} className={`${getColorClasses(report.color)} border transition-all duration-200 hover:shadow-lg`}>
              <CardContent className="p-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-lg">{report.title}</h3>
                  <Icon className={`h-6 w-6 ${getIconColorClasses(report.color)}`} />
                </div>
                <p className="text-sm mb-4 opacity-80">
                  {report.description}
                </p>
                <div className="flex space-x-2">
                  <Button 
                    onClick={report.action}
                    className={`flex-1 text-white ${getButtonColorClasses(report.color)}`}
                  >
                    <Download className="h-4 w-4 mr-2" />
                    {t("Generate", "உருவாக்கு")}
                  </Button>
                  <Button 
                    onClick={() => handlePreview(report.title)}
                    variant="outline"
                    size="sm"
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Quick Stats */}
      <div className="mt-8">
        <Tabs defaultValue="overview" className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="overview">{t("Overview", "மேலோட்டம்")}</TabsTrigger>
            <TabsTrigger value="sales">{t("Sales", "விற்பனை")}</TabsTrigger>
            <TabsTrigger value="purchases">{t("Purchases", "கொள்முதல்")}</TabsTrigger>
            <TabsTrigger value="collections">{t("Collections", "வசூல்")}</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Card>
                <CardContent className="p-4">
                  <div className="text-sm text-gray-600">{t("Total Sales", "மொத்த விற்பனை")}</div>
                  <div className="text-2xl font-bold text-blue-600">
                    ₹{sales.reduce((sum, sale) => sum + parseFloat(sale.total || "0"), 0).toFixed(2)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-sm text-gray-600">{t("Total Purchases", "மொத்த கொள்முதல்")}</div>
                  <div className="text-2xl font-bold text-green-600">
                    ₹{purchases.reduce((sum, purchase) => sum + parseFloat(purchase.total || "0"), 0).toFixed(2)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-sm text-gray-600">{t("Collections", "வசூல்கள்")}</div>
                  <div className="text-2xl font-bold text-orange-600">
                    ₹{collections.reduce((sum, collection) => sum + parseFloat(collection.amount || "0"), 0).toFixed(2)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-sm text-gray-600">{t("Outstanding", "மீதம்")}</div>
                  <div className="text-2xl font-bold text-red-600">
                    ₹{Math.abs(customers.reduce((sum, customer) => sum + parseFloat(customer.currentBalance || "0"), 0)).toFixed(2)}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="sales" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>{t("Sales Summary", "விற்பனை சுருக்கம்")}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center text-gray-500 py-8">
                  <BarChart3 className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>{t("Detailed sales analytics will be displayed here", "விரிவான விற்பனை பகுப்பாய்வு இங்கே காட்டப்படும்")}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="purchases" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>{t("Purchase Summary", "கொள்முதல் சுருக்கம்")}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center text-gray-500 py-8">
                  <BarChart3 className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>{t("Detailed purchase analytics will be displayed here", "விரிவான கொள்முதல் பகுப்பாய்வு இங்கே காட்டப்படும்")}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="collections" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>{t("Collection Summary", "வசூல் சுருக்கம்")}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center text-gray-500 py-8">
                  <Banknote className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>{t("Detailed collection analytics will be displayed here", "விரிவான வசூல் பகுப்பாய்வு இங்கே காட்டப்படும்")}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Report Preview Modal */}
      <ReportPreview
        isOpen={showPreview}
        onClose={() => setShowPreview(false)}
        title={previewTitle}
        data={previewData}
        columns={previewColumns}
      />
    </div>
  );
}
