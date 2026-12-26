import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";
import { openPrintDocument, billPrintHtml, reportPrintHtml, supplierBillDocument } from "@/utils/document-print";
import { 
  Receipt, 
  FileText, 
  BarChart3, 
  Settings, 
  Eye, 
  Download,
  Printer,
  Edit,
  Palette,
  Layout
} from "lucide-react";

export default function TemplatesPage() {
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const sampleItems = [
    { name: language === "ta" ? "வஞ்சிரம்" : "King Fish", nameSub: language === "ta" ? "King Fish" : "வஞ்சிரம்", qty: 12.5, unit: "kg", rate: 850, amount: 10625 },
    { name: language === "ta" ? "கெண்டை மீன்" : "Rohu", nameSub: language === "ta" ? "Rohu" : "கெண்டை மீன்", qty: 40, unit: "kg", rate: 220, amount: 8800 },
  ];
  const previewTemplate = (edit: string) => {
    const shopInfo = (shop as any) ?? {};
    const dateTime = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    if (edit === "supplier-bill") {
      openPrintDocument(billPrintHtml(supplierBillDocument({
        shop: shopInfo, billNo: "SAMPLE-1", dateTime,
        partyName: language === "ta" ? "மாதிரி சப்ளையர்" : "Sample Supplier",
        items: sampleItems, gross: 19425, commissionPercent: 10, commission: 1942.5,
        marketFee: 200, transport: 800, iceCharges: 300, boxCharges: 150, otherCharges: 0,
        paid: 10000, outstanding: 6032.5,
      })));
      return;
    }
    if (edit.includes("report") || edit === "financial-report") {
      const titles: Record<string, [string, string]> = {
        "sales-report": ["Sales Report", "விற்பனை அறிக்கை"],
        "purchase-report": ["Purchase Report", "கொள்முதல் அறிக்கை"],
        "financial-report": ["Profit & Loss Report", "இலாப நட்ட அறிக்கை"],
      };
      const [titleEn, titleTa] = titles[edit] ?? titles["sales-report"];
      openPrintDocument(reportPrintHtml({
        shop: shopInfo, titleEn, titleTa, period: dateTime,
        headers: ["Date", "Customer / வாடிக்கையாளர்", "Product / பொருள்", "Quantity (kg)", "Rate", "Amount"],
        rows: sampleItems.map((i) => [dateTime.split(",")[0], language === "ta" ? "மாதிரி வாடிக்கையாளர்" : "Sample Customer", i.name, i.qty, i.rate, i.amount]),
        totalsRow: ["", "", "Total / மொத்தம்", 52.5, "", 19425],
      }));
      return;
    }
    // POS sales bill / branding / colors: sample sale bill with shop header.
    openPrintDocument(billPrintHtml({
      shop: shopInfo, titleEn: "Sales Bill", titleTa: "விற்பனை பில்", billNo: "SAMPLE-1", dateTime,
      partyLabelEn: "Customer", partyLabelTa: "வாடிக்கையாளர்",
      partyName: language === "ta" ? "மாதிரி வாடிக்கையாளர்" : "Sample Customer",
      items: sampleItems,
      summary: [
        { labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: 5000 },
        { labelEn: "Add: Bill Amount", labelTa: "சேர்: பில் தொகை", amount: 19425 },
        { labelEn: "Total Balance", labelTa: "மொத்த பாக்கி", amount: 24425, bold: true },
      ],
      amountInWordsFor: 24425, paper: "thermal80",
    }));
  };
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [showQuickEditor, setShowQuickEditor] = useState(false);

  const templateCategories = [
    {
      id: "bills",
      title: t("Bill Templates", "பில் டெம்ப்ளேட்ஸ்"),
      icon: Receipt,
      description: t("Customize sales and purchase bill formats", "விற்பனை மற்றும் கொள்முதல் பில் வடிவமைப்புகளை தனிப்பயனாக்கவும்"),
      templates: [
        {
          name: t("POS Sales Bill", "POS விற்பனை பில்"),
          description: t("Customer sales receipt template", "வாடிக்கையாளர் விற்பனை ரசீது டெம்ப்ளேட்"),
          preview: "/templates/pos-bill",
          edit: "pos-bill"
        },
        {
          name: t("Supplier Purchase Bill", "விநியோகஸ்தர் கொள்முதல் பில்"),
          description: t("Supplier payment bill template", "விநியோகஸ்தர் கொடுப்பனவு பில் டெம்ப்ளேட்"),
          preview: "/templates/supplier-bill", 
          edit: "supplier-bill"
        }
      ]
    },
    {
      id: "reports",
      title: t("Report Templates", "அறிக்கை டெம்ப்ளேட்ஸ்"),
      icon: BarChart3,
      description: t("Customize report formats and layouts", "அறிக்கை வடிவங்கள் மற்றும் தளவமைப்புகளை தனிப்பயனாக்கவும்"),
      templates: [
        {
          name: t("Sales Report", "விற்பனை அறிக்கை"),
          description: t("Daily/Monthly sales analysis template", "தினசரி/மாதாந்திர விற்பனை ஆய்வு டெம்ப்ளேட்"),
          preview: "/templates/sales-report",
          edit: "sales-report"
        },
        {
          name: t("Purchase Report", "கொள்முதல் அறிக்கை"),
          description: t("Purchase analysis template", "கொள்முதல் ஆய்வு டெம்ப்ளேட்"),
          preview: "/templates/purchase-report",
          edit: "purchase-report"
        },
        {
          name: t("Financial Report", "நிதி அறிக்கை"),
          description: t("P&L and financial summary template", "இலாபம் நஷ்டம் மற்றும் நிதி சுருக்க டெம்ப்ளேட்"),
          preview: "/templates/financial-report",
          edit: "financial-report"
        }
      ]
    },
    {
      id: "customization",
      title: t("Design Settings", "வடிவமைப்பு அமைப்புகள்"),
      icon: Palette,
      description: t("Customize colors, fonts, and layout", "வண்ணங்கள், எழுத்துருக்கள் மற்றும் தளவமைப்பை தனிப்பயனாக்கவும்"),
      templates: [
        {
          name: t("Company Branding", "நிறுவன முத்திரை"),
          description: t("Logo, header, and footer settings", "லோகோ, தலைப்பு மற்றும் அடிக்குறிப்பு அமைப்புகள்"),
          preview: "/templates/branding",
          edit: "branding"
        },
        {
          name: t("Color Scheme", "வண்ண திட்டம்"),
          description: t("Template color and theme settings", "டெம்ப்ளேட் வண்ணம் மற்றும் தீம் அமைப்புகள்"),
          preview: "/templates/colors",
          edit: "colors"
        }
      ]
    }
  ];

  return (
    <>
      <div className="p-6">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-800 mb-2">
            {t("Template Management", "டெம்ப்ளேட் மேலாண்மை")}
          </h1>
          <p className="text-gray-600">
            {t("Customize and manage all bill and report templates", "எல்லா பில் மற்றும் அறிக்கை டெம்ப்ளேட்களை தனிப்பயனாக்கி நிர்வகிக்கவும்")}
          </p>
        </div>

        <Tabs defaultValue="bills" className="space-y-6">
          <TabsList className="flex w-full overflow-x-auto gap-1 h-auto p-1">
            <TabsTrigger value="bills" className="flex items-center space-x-1 px-3 py-2 shrink-0 text-xs md:text-sm">
              <Receipt className="h-3 w-3 md:h-4 md:w-4" />
              <span>{t("Bills", "பில்கள்")}</span>
            </TabsTrigger>
            <TabsTrigger value="reports" className="flex items-center space-x-1 px-3 py-2 shrink-0 text-xs md:text-sm">
              <BarChart3 className="h-3 w-3 md:h-4 md:w-4" />
              <span>{t("Reports", "அறிக்கைகள்")}</span>
            </TabsTrigger>
            <TabsTrigger value="design" className="flex items-center space-x-1 px-3 py-2 shrink-0 text-xs md:text-sm">
              <Palette className="h-3 w-3 md:h-4 md:w-4" />
              <span>{t("Design", "வடிவமைப்பு")}</span>
            </TabsTrigger>
          </TabsList>

          {templateCategories.map((category) => (
            <TabsContent key={category.id} value={category.id} className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center space-x-3">
                    <category.icon className="h-6 w-6 text-blue-600" />
                    <span>{category.title}</span>
                  </CardTitle>
                  <p className="text-gray-600">{category.description}</p>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {category.templates.map((template, index) => (
                      <Card key={index} className="border-2 hover:border-blue-300 transition-colors">
                        <CardHeader className="pb-3">
                          <CardTitle className="text-lg flex items-center space-x-2">
                            <FileText className="h-5 w-5 text-green-600" />
                            <span>{template.name}</span>
                          </CardTitle>
                          <p className="text-sm text-gray-600">{template.description}</p>
                        </CardHeader>
                        <CardContent className="pt-0">
                          <div className="flex space-x-2">
                            <Button 
                              variant="outline" 
                              size="sm" 
                              className="flex-1"
                              onClick={() => previewTemplate(template.edit)}
                            >
                              <Eye className="h-4 w-4 mr-2" />
                              {t("Preview", "முன்னோட்டம்")}
                            </Button>
                            <Button 
                              variant="default" 
                              size="sm" 
                              className="flex-1"
                              onClick={() => {
                                window.location.href = `/templates/${template.edit}/edit`;
                              }}
                            >
                              <Edit className="h-4 w-4 mr-2" />
                              {t("Edit", "திருத்து")}
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          ))}
        </Tabs>

        {/* Quick Actions */}
        <Card className="mt-8">
          <CardHeader>
            <CardTitle className="flex items-center space-x-3">
              <Settings className="h-6 w-6 text-purple-600" />
              <span>{t("Quick Actions", "விரைவு செயல்கள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Button variant="outline" className="h-20 flex flex-col space-y-2" onClick={() => previewTemplate("pos-bill")}>
                <Receipt className="h-6 w-6" />
                <span className="text-sm">{t("Sale Bill Preview", "விற்பனை பில் முன்னோட்டம்")}</span>
              </Button>
              <Button variant="outline" className="h-20 flex flex-col space-y-2" onClick={() => previewTemplate("supplier-bill")}>
                <FileText className="h-6 w-6" />
                <span className="text-sm">{t("Supplier Bill Preview", "சப்ளையர் பில் முன்னோட்டம்")}</span>
              </Button>
              <Button variant="outline" className="h-20 flex flex-col space-y-2" onClick={() => previewTemplate("sales-report")}>
                <BarChart3 className="h-6 w-6" />
                <span className="text-sm">{t("Report Preview", "அறிக்கை முன்னோட்டம்")}</span>
              </Button>
              <Button variant="outline" className="h-20 flex flex-col space-y-2" onClick={() => previewTemplate("pos-bill")}>
                <Printer className="h-6 w-6" />
                <span className="text-sm">{t("Print Test", "அச்சு சோதனை")}</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}