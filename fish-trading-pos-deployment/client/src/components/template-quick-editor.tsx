import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/lib/language-context";
import { Palette, Type, Layout, Save, RotateCcw } from "lucide-react";

interface TemplateQuickEditorProps {
  templateType: 'pos-sales' | 'supplier-purchase' | 'sales-report' | 'purchase-report';
  onSave: (settings: TemplateSettings) => void;
  onReset: () => void;
}

interface TemplateSettings {
  colorScheme: string;
  fontFamily: string;
  fontSize: string;
  headerColor: string;
  accentColor: string;
  companyLogo: boolean;
  showBorders: boolean;
  compactMode: boolean;
  language: string;
}

const colorSchemes = [
  { value: 'blue', label: 'Professional Blue', primary: '#2563eb', secondary: '#dbeafe' },
  { value: 'green', label: 'Business Green', primary: '#16a34a', secondary: '#dcfce7' },
  { value: 'orange', label: 'Vibrant Orange', primary: '#ea580c', secondary: '#fed7aa' },
  { value: 'purple', label: 'Royal Purple', primary: '#9333ea', secondary: '#e9d5ff' },
  { value: 'gray', label: 'Classic Gray', primary: '#374151', secondary: '#f3f4f6' }
];

const fontFamilies = [
  { value: 'sans', label: 'Modern Sans (Default)' },
  { value: 'serif', label: 'Classic Serif' },
  { value: 'mono', label: 'Monospace' }
];

export function TemplateQuickEditor({ templateType, onSave, onReset }: TemplateQuickEditorProps) {
  const { t } = useLanguage();
  
  const [settings, setSettings] = useState<TemplateSettings>({
    colorScheme: 'blue',
    fontFamily: 'sans',
    fontSize: 'medium',
    headerColor: '#2563eb',
    accentColor: '#16a34a',
    companyLogo: true,
    showBorders: true,
    compactMode: false,
    language: 'both'
  });

  const updateSetting = (key: keyof TemplateSettings, value: any) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const handleColorSchemeChange = (scheme: string) => {
    const selectedScheme = colorSchemes.find(s => s.value === scheme);
    if (selectedScheme) {
      setSettings(prev => ({
        ...prev,
        colorScheme: scheme,
        headerColor: selectedScheme.primary,
        accentColor: selectedScheme.secondary
      }));
    }
  };

  const handleSave = () => {
    onSave(settings);
  };

  const getTemplateTitle = () => {
    switch (templateType) {
      case 'pos-sales': return t("POS Sales Bill", "POS விற்பனை பில்");
      case 'supplier-purchase': return t("Supplier Purchase Bill", "சப்ளையர் கொள்முதல் பில்");
      case 'sales-report': return t("Sales Report", "விற்பனை அறிக்கை");
      case 'purchase-report': return t("Purchase Report", "கொள்முதல் அறிக்கை");
      default: return t("Template", "டெம்ப்ளேட்");
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">{getTemplateTitle()}</h2>
          <p className="text-gray-600">{t("Quick template customization", "விரைவு டெம்ப்ளேட் தனிப்பயனாக்கம்")}</p>
        </div>
        <div className="space-x-2">
          <Button variant="outline" onClick={onReset}>
            <RotateCcw className="h-4 w-4 mr-2" />
            {t("Reset", "மீட்டமை")}
          </Button>
          <Button onClick={handleSave} className="bg-blue-600 hover:bg-blue-700">
            <Save className="h-4 w-4 mr-2" />
            {t("Save Template", "டெம்ப்ளேட் சேமிக்கவும்")}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Settings Panel */}
        <div className="space-y-6">
          <Tabs defaultValue="appearance" className="w-full">
            <TabsList className="grid grid-cols-3 w-full">
              <TabsTrigger value="appearance">
                <Palette className="h-4 w-4 mr-2" />
                {t("Colors", "நிறங்கள்")}
              </TabsTrigger>
              <TabsTrigger value="typography">
                <Type className="h-4 w-4 mr-2" />
                {t("Fonts", "எழுத்துருக்கள்")}
              </TabsTrigger>
              <TabsTrigger value="layout">
                <Layout className="h-4 w-4 mr-2" />
                {t("Layout", "அமைப்பு")}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="appearance" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">{t("Color Scheme", "நிற திட்டம்")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>{t("Pre-defined Schemes", "முன் வரையறுக்கப்பட்ட திட்டங்கள்")}</Label>
                    <Select value={settings.colorScheme} onValueChange={handleColorSchemeChange}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {colorSchemes.map(scheme => (
                          <SelectItem key={scheme.value} value={scheme.value}>
                            <div className="flex items-center space-x-2">
                              <div 
                                className="w-4 h-4 rounded-full border"
                                style={{ backgroundColor: scheme.primary }}
                              />
                              <span>{scheme.label}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label>{t("Header Color", "தலைப்பு நிறம்")}</Label>
                      <Input
                        type="color"
                        value={settings.headerColor}
                        onChange={(e) => updateSetting('headerColor', e.target.value)}
                        className="h-10 w-full"
                      />
                    </div>
                    <div>
                      <Label>{t("Accent Color", "உச்சரிப்பு நிறம்")}</Label>
                      <Input
                        type="color"
                        value={settings.accentColor}
                        onChange={(e) => updateSetting('accentColor', e.target.value)}
                        className="h-10 w-full"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="typography" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">{t("Typography", "எழுத்துரு")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>{t("Font Family", "எழுத்துரு குடும்பம்")}</Label>
                    <Select value={settings.fontFamily} onValueChange={(value) => updateSetting('fontFamily', value)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {fontFamilies.map(font => (
                          <SelectItem key={font.value} value={font.value}>
                            {font.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  
                  <div>
                    <Label>{t("Font Size", "எழுத்துரு அளவு")}</Label>
                    <Select value={settings.fontSize} onValueChange={(value) => updateSetting('fontSize', value)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="small">{t("Small", "சிறிய")}</SelectItem>
                        <SelectItem value="medium">{t("Medium", "நடுத்தர")}</SelectItem>
                        <SelectItem value="large">{t("Large", "பெரிய")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="layout" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">{t("Layout Options", "அமைப்பு விருப்பங்கள்")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <Label>{t("Company Logo", "நிறுவன லோகோ")}</Label>
                    <input
                      type="checkbox"
                      checked={settings.companyLogo}
                      onChange={(e) => updateSetting('companyLogo', e.target.checked)}
                      className="w-4 h-4"
                    />
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <Label>{t("Show Borders", "எல்லைகளைக் காட்டு")}</Label>
                    <input
                      type="checkbox"
                      checked={settings.showBorders}
                      onChange={(e) => updateSetting('showBorders', e.target.checked)}
                      className="w-4 h-4"
                    />
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <Label>{t("Compact Mode", "சுருக்க முறை")}</Label>
                    <input
                      type="checkbox"
                      checked={settings.compactMode}
                      onChange={(e) => updateSetting('compactMode', e.target.checked)}
                      className="w-4 h-4"
                    />
                  </div>
                  
                  <div>
                    <Label>{t("Language Display", "மொழி காட்சி")}</Label>
                    <Select value={settings.language} onValueChange={(value) => updateSetting('language', value)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="tamil">{t("Tamil Only", "தமிழ் மட்டும்")}</SelectItem>
                        <SelectItem value="english">{t("English Only", "ஆங்கிலம் மட்டும்")}</SelectItem>
                        <SelectItem value="both">{t("Both Languages", "இரு மொழிகளும்")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        {/* Live Preview */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t("Live Preview", "நேரடி முன்னோட்டம்")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div 
                className="border rounded-lg p-4 bg-white text-black min-h-[400px]"
                style={{
                  fontFamily: settings.fontFamily === 'serif' ? 'serif' : settings.fontFamily === 'mono' ? 'monospace' : 'sans-serif',
                  fontSize: settings.fontSize === 'small' ? '12px' : settings.fontSize === 'large' ? '16px' : '14px'
                }}
              >
                {/* Template Preview Header */}
                <div 
                  className={`text-center p-3 mb-4 ${settings.showBorders ? 'border-2' : ''} rounded`}
                  style={{ 
                    backgroundColor: settings.headerColor + '20',
                    borderColor: settings.showBorders ? settings.headerColor : 'transparent'
                  }}
                >
                  {settings.companyLogo && (
                    <div className="mb-2 text-xs opacity-75">🏢 Company Logo</div>
                  )}
                  <div 
                    className="text-xl font-bold"
                    style={{ color: settings.headerColor }}
                  >
                    K.M.M. FISH TRADERS
                  </div>
                  {settings.language !== 'english' && (
                    <div className="text-sm mt-1">மீன் கமிஷன் ஏஜென்ட்</div>
                  )}
                  {settings.language !== 'tamil' && (
                    <div className="text-sm">Fish Commission Agent</div>
                  )}
                </div>

                {/* Sample Bill Content */}
                <div className={`grid grid-cols-2 gap-4 mb-4 ${settings.compactMode ? 'text-xs' : 'text-sm'}`}>
                  <div>
                    <div className="font-bold">Bill No: SB-001</div>
                    <div>Date: 18/07/25</div>
                    <div>Party: Sample Supplier</div>
                  </div>
                  <div>
                    <div>Mobile: 9876543210</div>
                    <div>Boxes: 5</div>
                  </div>
                </div>

                {/* Sample Table */}
                <div className={`mb-4 ${settings.showBorders ? 'border' : ''}`}>
                  <table className="w-full">
                    <thead>
                      <tr style={{ backgroundColor: settings.accentColor }}>
                        <th className={`p-2 text-left ${settings.showBorders ? 'border' : ''}`}>
                          {settings.language !== 'english' ? 'வ.எண்' : '#'}
                        </th>
                        <th className={`p-2 text-left ${settings.showBorders ? 'border' : ''}`}>
                          {settings.language !== 'english' ? 'மீன் வகை' : 'Fish Type'}
                        </th>
                        <th className={`p-2 text-right ${settings.showBorders ? 'border' : ''}`}>
                          {settings.language !== 'english' ? 'தொகை' : 'Amount'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className={`p-2 ${settings.showBorders ? 'border' : ''}`}>1</td>
                        <td className={`p-2 ${settings.showBorders ? 'border' : ''}`}>
                          {settings.language !== 'english' && <div className="font-semibold">கெண்டை</div>}
                          {settings.language !== 'tamil' && <div className="text-xs text-gray-600">Rohu</div>}
                        </td>
                        <td className={`p-2 text-right ${settings.showBorders ? 'border' : ''}`}>₹1,250.00</td>
                      </tr>
                      <tr style={{ backgroundColor: settings.accentColor + '50' }}>
                        <td colSpan={2} className={`p-2 font-bold ${settings.showBorders ? 'border' : ''}`}>
                          {settings.language !== 'english' ? 'மொத்த தொகை:' : 'Total Amount:'}
                        </td>
                        <td className={`p-2 text-right font-bold ${settings.showBorders ? 'border' : ''}`}>₹1,250.00</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Footer */}
                <div className="text-center text-xs mt-4 pt-2 border-t">
                  {settings.language !== 'english' ? 'உங்கள் வணிகத்திற்கு நன்றி!' : 'Thank you for your business!'}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}