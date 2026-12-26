import { useState } from "react";
import { SidebarLayout } from "@/components/sidebar-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/lib/language-context";
import { 
  Save, 
  Eye, 
  ArrowLeft, 
  Palette, 
  Type, 
  Layout,
  Image,
  Settings
} from "lucide-react";

import { useParams } from "wouter";

export default function TemplateEditorPage() {
  const params = useParams();
  const templateType = params.type || "pos-bill";
  const { t } = useLanguage();
  const [templateSettings, setTemplateSettings] = useState(() => {
    // Try to load saved template settings
    const saved = localStorage.getItem(`template_${templateType}`);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Error loading saved template:', e);
      }
    }
    
    // Default settings
    return {
      // Header settings
      companyName: "K.M.M. FISH TRADERS",
      tagline: "Fresh Fish Commission Agent",
      showLogo: true,
      headerColor: "#2563eb",
      
      // Layout settings
      fontSize: "12",
      fontFamily: "Arial",
      borderStyle: "solid",
      borderWidth: "1",
      
      // Content settings
      showTamil: true,
      showEnglish: true,
      showCustomerInfo: true,
      showItemDetails: true,
      
      // Footer settings
      footerText: "Thank you for your business!",
      showGeneratedTime: true,
      showPageNumbers: true,
      
      // Colors
      primaryColor: "#2563eb",
      secondaryColor: "#16a34a",
      accentColor: "#ea580c",
      textColor: "#374151"
    };
  });

  const handleSettingChange = (key: string, value: string | boolean) => {
    setTemplateSettings((prev: any) => ({
      ...prev,
      [key]: value
    }));
  };

  const saveTemplate = () => {
    // Save template settings to localStorage for now
    localStorage.setItem(`template_${templateType}`, JSON.stringify(templateSettings));
    
    // Show success message
    alert(t("Template saved successfully!", "டெம்ப்ளேட் வெற்றிகரமாக சேமிக்கப்பட்டது!"));
  };

  const previewTemplate = () => {
    // Open preview in new window
    const previewData = {
      type: templateType,
      settings: templateSettings
    };
    
    // Store preview data temporarily
    localStorage.setItem('template_preview', JSON.stringify(previewData));
    
    // Open preview window
    window.open('/template-preview', '_blank', 'width=800,height=600');
  };

  return (
    <SidebarLayout currentPage="templates">
      <div className="p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-4">
            <Button variant="ghost" size="sm" onClick={() => window.history.back()}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              {t("Back", "பின்")}
            </Button>
            <div>
              <h1 className="text-3xl font-bold text-gray-800">
                {t("Template Editor", "டெம்ப்ளேட் எடிட்டர்")}
              </h1>
              <p className="text-gray-600">
                {t(`Editing: ${templateType}`, `திருத்துகிறது: ${templateType}`)}
              </p>
            </div>
          </div>
          <div className="flex space-x-2">
            <Button variant="outline" onClick={previewTemplate}>
              <Eye className="h-4 w-4 mr-2" />
              {t("Preview", "முன்னோட்டம்")}
            </Button>
            <Button onClick={saveTemplate}>
              <Save className="h-4 w-4 mr-2" />
              {t("Save Changes", "மாற்றங்களை சேமி")}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Settings Panel */}
          <div className="lg:col-span-1 space-y-6">
            <Tabs defaultValue="layout" className="w-full">
              <TabsList className="flex w-full gap-1 h-auto p-1">
                <TabsTrigger value="layout" className="flex-1 py-2 text-xs">
                  <Layout className="h-4 w-4" />
                </TabsTrigger>
                <TabsTrigger value="content" className="flex-1 py-2 text-xs">
                  <Type className="h-4 w-4" />
                </TabsTrigger>
                <TabsTrigger value="colors" className="flex-1 py-2 text-xs">
                  <Palette className="h-4 w-4" />
                </TabsTrigger>
                <TabsTrigger value="advanced" className="flex-1 py-2 text-xs">
                  <Settings className="h-4 w-4" />
                </TabsTrigger>
              </TabsList>

              <TabsContent value="layout" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">{t("Layout Settings", "தளவமைப்பு அமைப்புகள்")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label>{t("Font Size", "எழுத்து அளவு")}</Label>
                      <Select value={templateSettings.fontSize} onValueChange={(value) => handleSettingChange('fontSize', value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="10">10px</SelectItem>
                          <SelectItem value="12">12px</SelectItem>
                          <SelectItem value="14">14px</SelectItem>
                          <SelectItem value="16">16px</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div>
                      <Label>{t("Font Family", "எழுத்துரு")}</Label>
                      <Select value={templateSettings.fontFamily} onValueChange={(value) => handleSettingChange('fontFamily', value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Arial">Arial</SelectItem>
                          <SelectItem value="Helvetica">Helvetica</SelectItem>
                          <SelectItem value="Times">Times New Roman</SelectItem>
                          <SelectItem value="Courier">Courier</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label>{t("Border Style", "எல்லை பாணி")}</Label>
                      <Select value={templateSettings.borderStyle} onValueChange={(value) => handleSettingChange('borderStyle', value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="solid">{t("Solid", "ஒற்றை")}</SelectItem>
                          <SelectItem value="dashed">{t("Dashed", "புள்ளியிட்ட")}</SelectItem>
                          <SelectItem value="dotted">{t("Dotted", "புள்ளி")}</SelectItem>
                          <SelectItem value="none">{t("None", "இல்லை")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="content" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">{t("Content Settings", "உள்ளடக்க அமைப்புகள்")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label>{t("Company Name", "நிறுவன பெயர்")}</Label>
                      <Input 
                        value={templateSettings.companyName}
                        onChange={(e) => handleSettingChange('companyName', e.target.value)}
                      />
                    </div>
                    
                    <div>
                      <Label>{t("Tagline", "முதன்மை வாசகம்")}</Label>
                      <Input 
                        value={templateSettings.tagline}
                        onChange={(e) => handleSettingChange('tagline', e.target.value)}
                      />
                    </div>

                    <div>
                      <Label>{t("Footer Text", "அடிக்குறிப்பு உரை")}</Label>
                      <Textarea 
                        value={templateSettings.footerText}
                        onChange={(e) => handleSettingChange('footerText', e.target.value)}
                        rows={3}
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="colors" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">{t("Color Settings", "வண்ண அமைப்புகள்")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label>{t("Primary Color", "முதன்மை வண்ணம்")}</Label>
                      <Input 
                        type="color"
                        value={templateSettings.primaryColor}
                        onChange={(e) => handleSettingChange('primaryColor', e.target.value)}
                      />
                    </div>
                    
                    <div>
                      <Label>{t("Secondary Color", "இரண்டாம் வண்ணம்")}</Label>
                      <Input 
                        type="color"
                        value={templateSettings.secondaryColor}
                        onChange={(e) => handleSettingChange('secondaryColor', e.target.value)}
                      />
                    </div>

                    <div>
                      <Label>{t("Accent Color", "முக்கிய வண்ணம்")}</Label>
                      <Input 
                        type="color"
                        value={templateSettings.accentColor}
                        onChange={(e) => handleSettingChange('accentColor', e.target.value)}
                      />
                    </div>

                    <div>
                      <Label>{t("Text Color", "எழுத்து வண்ணம்")}</Label>
                      <Input 
                        type="color"
                        value={templateSettings.textColor}
                        onChange={(e) => handleSettingChange('textColor', e.target.value)}
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="advanced" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">{t("Advanced Settings", "மேம்பட்ட அமைப்புகள்")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center space-x-2">
                      <input 
                        type="checkbox" 
                        id="showTamil"
                        checked={templateSettings.showTamil}
                        onChange={(e) => handleSettingChange('showTamil', e.target.checked)}
                      />
                      <Label htmlFor="showTamil">{t("Show Tamil Text", "தமிழ் உரையை காட்டு")}</Label>
                    </div>

                    <div className="flex items-center space-x-2">
                      <input 
                        type="checkbox" 
                        id="showEnglish"
                        checked={templateSettings.showEnglish}
                        onChange={(e) => handleSettingChange('showEnglish', e.target.checked)}
                      />
                      <Label htmlFor="showEnglish">{t("Show English Text", "ஆங்கில உரையை காட்டு")}</Label>
                    </div>

                    <div className="flex items-center space-x-2">
                      <input 
                        type="checkbox" 
                        id="showGeneratedTime"
                        checked={templateSettings.showGeneratedTime}
                        onChange={(e) => handleSettingChange('showGeneratedTime', e.target.checked)}
                      />
                      <Label htmlFor="showGeneratedTime">{t("Show Generated Time", "உருவாக்கப்பட்ட நேரத்தை காட்டு")}</Label>
                    </div>

                    <div className="flex items-center space-x-2">
                      <input 
                        type="checkbox" 
                        id="showPageNumbers"
                        checked={templateSettings.showPageNumbers}
                        onChange={(e) => handleSettingChange('showPageNumbers', e.target.checked)}
                      />
                      <Label htmlFor="showPageNumbers">{t("Show Page Numbers", "பக்க எண்களை காட்டு")}</Label>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          {/* Preview Panel */}
          <div className="lg:col-span-2">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Eye className="h-5 w-5" />
                  <span>{t("Live Preview", "நேரடி முன்னோட்டம்")}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="border rounded-lg p-6 bg-white min-h-[600px]">
                  {/* Template Preview */}
                  <div className="space-y-4">
                    <div className="text-center border-b pb-4" style={{ color: templateSettings.primaryColor }}>
                      <div className="text-sm">श्री राजा करुप्पन्नासामी तुणै</div>
                      <div className="text-2xl font-bold" style={{ color: templateSettings.secondaryColor }}>
                        {templateSettings.companyName}
                      </div>
                      <div className="text-lg" style={{ color: templateSettings.accentColor }}>
                        {templateSettings.tagline}
                      </div>
                    </div>
                    
                    <div className="text-center text-gray-600">
                      <p className="text-sm mb-4">{t("This is a live preview of your template", "இது உங்கள் டெம்ப்ளேட்டின் நேரடி முன்னோட்டம்")}</p>
                      <p className="text-xs text-gray-500">{t("Changes will be reflected in real-time", "மாற்றங்கள் நிகழ்நேரத்தில் பிரதிபலிக்கும்")}</p>
                    </div>

                    <div className="mt-8 pt-4 border-t text-center text-sm" style={{ color: templateSettings.textColor }}>
                      {templateSettings.footerText}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </SidebarLayout>
  );
}