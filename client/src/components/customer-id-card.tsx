import React, { useRef, useMemo, useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Download, Printer, CreditCard } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { useQuery } from "@tanstack/react-query";
import type { Customer, Place } from "@shared/schema";

interface CustomerIdCardProps {
  isOpen: boolean;
  onClose: () => void;
  customer: Customer;
  place?: Place;
}

export function CustomerIdCard({ isOpen, onClose, customer, place }: CustomerIdCardProps) {
  const { t } = useLanguage();
  const cardRef = useRef<HTMLDivElement>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');

  // Fetch shop details for address
  const { data: user } = useQuery({ queryKey: ['/api/user'] });
  const { data: shops } = useQuery({ 
    queryKey: ['/api/shops'], 
    enabled: !!user?.shopId 
  });
  
  const currentShop = shops?.find((shop: any) => shop.id === user?.shopId);

  // Generate QR code data URL
  useEffect(() => {
    const generateQrCode = async () => {
      try {
        const QRCode = (await import('qrcode')).default;
        const qrData = `DGL${customer.id.toString().padStart(6, '0')}|${customer.name}|${customer.mobile || ''}|${place?.tamilName || ''}`;
        const qrDataUrl = await QRCode.toDataURL(qrData, {
          width: 64,
          margin: 1,
          color: {
            dark: '#000000',
            light: '#FFFFFF'
          }
        });
        setQrCodeDataUrl(qrDataUrl);
      } catch (error) {
        console.error('Failed to generate QR code:', error);
        // Fallback to simple pattern if QR code generation fails
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 64;
        canvas.height = 64;
        
        if (ctx) {
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, 64, 64);
          ctx.fillStyle = '#fff';
          
          for (let i = 0; i < 8; i++) {
            for (let j = 0; j < 8; j++) {
              if ((i + j + customer.id) % 3 === 0) {
                ctx.fillRect(i * 8, j * 8, 6, 6);
              }
            }
          }
        }
        
        setQrCodeDataUrl(canvas.toDataURL());
      }
    };

    generateQrCode();
  }, [customer.id, customer.name, customer.mobile, place?.tamilName]);

  const handleDownload = async () => {
    if (cardRef.current) {
      try {
        // Wait for QR code to load
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Use html2canvas to convert the card to image
        const html2canvas = (await import('html2canvas')).default;
        const canvas = await html2canvas(cardRef.current, {
          scale: 6, // Ultra high scale for crisp output
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          width: cardRef.current.offsetWidth,
          height: cardRef.current.offsetHeight,
          logging: false,
          imageTimeout: 0,
          removeContainer: true,
          foreignObjectRendering: true,
          onclone: (clonedDoc) => {
            // Ensure fonts are loaded in cloned document
            const style = clonedDoc.createElement('style');
            style.textContent = `
              @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
              * { font-family: 'Inter', sans-serif !important; }
            `;
            clonedDoc.head.appendChild(style);
          }
        });
        
        // Create download link
        const link = document.createElement('a');
        link.download = `DGL${customer.id.toString().padStart(6, '0')}_${customer.name.replace(/\s+/g, '_')}_ID_Card.png`;
        link.href = canvas.toDataURL('image/png', 1.0);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (error) {
        console.error('Download failed:', error);
        alert(t("Download failed. Please try again.", "பதிவிறக்கம் தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்."));
      }
    }
  };

  const handlePrint = async () => {
    if (cardRef.current) {
      try {
        // Wait for QR code to load
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Create high-quality image for printing
        const html2canvas = (await import('html2canvas')).default;
        const canvas = await html2canvas(cardRef.current, {
          scale: 6,
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          logging: false,
          imageTimeout: 0,
          foreignObjectRendering: true,
          onclone: (clonedDoc) => {
            const style = clonedDoc.createElement('style');
            style.textContent = `
              @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
              * { font-family: 'Inter', sans-serif !important; }
            `;
            clonedDoc.head.appendChild(style);
          }
        });
        
        const printWindow = window.open('', '_blank');
        if (printWindow) {
          const imageDataUrl = canvas.toDataURL('image/png', 1.0);
          
          printWindow.document.write(`
            <html>
              <head>
                <title>DGL${customer.id.toString().padStart(6, '0')} - ${customer.name} ID Card</title>
                <style>
                  body { 
                    margin: 0; 
                    padding: 20px; 
                    font-family: Arial, sans-serif; 
                    background: white;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    min-height: 100vh;
                  }
                  .print-image {
                    max-width: 100%;
                    height: auto;
                    border: 1px solid #ccc;
                  }
                  @media print {
                    body { 
                      margin: 0; 
                      padding: 10px; 
                    }
                    .print-image {
                      max-width: 100%;
                      page-break-inside: avoid;
                    }
                    @page {
                      margin: 0.5in;
                      size: A4;
                    }
                  }
                </style>
              </head>
              <body>
                <img src="${imageDataUrl}" alt="Customer ID Card" class="print-image" />
              </body>
            </html>
          `);
          printWindow.document.close();
          
          // Wait for image to load, then print
          setTimeout(() => {
            printWindow.print();
            printWindow.close();
          }, 1000);
        }
      } catch (error) {
        console.error('Print failed:', error);
        alert(t("Print failed. Please try again.", "அச்சிடுதல் தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்."));
      }
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            {t("Customer ID Card", "வாடிக்கையாளர் அடையாள அட்டை")}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* ID Card - Professional Business Style */}
          <div ref={cardRef} className="id-card mx-auto">
            <div className="w-[85.6mm] h-[53.98mm] bg-white border border-gray-300 shadow-lg relative overflow-hidden" style={{ fontFamily: 'Inter, sans-serif' }}>
              {/* Header with Company Branding */}
              <div className="h-14 relative bg-gradient-to-r from-blue-600 to-blue-800">
                {/* Company Name and Address */}
                <div className="flex flex-col items-center justify-center h-full px-4">
                  <h1 className="text-lg font-bold text-white text-center leading-tight">
                    {currentShop?.name || "KMM FISH TRADERS"}
                  </h1>
                  <p className="text-xs text-blue-100 text-center leading-tight mt-0.5">
                    {currentShop?.address || "Main Street, Fish Market, Tuticorin - 628001"}
                  </p>
                </div>
                
                {/* Decorative elements */}
                <div className="absolute top-0 left-0 w-8 h-8 bg-blue-500 transform rotate-45 -translate-x-4 -translate-y-4"></div>
                <div className="absolute top-0 right-0 w-8 h-8 bg-blue-500 transform rotate-45 translate-x-4 -translate-y-4"></div>
              </div>

              {/* Main Content */}
              <div className="flex h-38 p-3 pt-2">
                {/* Left Section - Large Photo */}
                <div className="w-24 h-28 mr-3 flex-shrink-0">
                  {customer.profilePhoto ? (
                    <div className="w-full h-full border-2 border-blue-300 rounded-lg overflow-hidden shadow-md">
                      <img
                        src={customer.profilePhoto}
                        alt="Customer Photo"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-full h-full border-2 border-blue-300 rounded-lg bg-gradient-to-b from-blue-50 to-blue-100 flex flex-col items-center justify-center shadow-md">
                      <div className="w-16 h-18 bg-blue-200 rounded mb-1 flex items-center justify-center">
                        <span className="text-blue-600 text-2xl">👤</span>
                      </div>
                      <span className="text-xs text-blue-600 text-center font-medium">{t("Photo", "புகைப்படம்")}</span>
                    </div>
                  )}
                </div>

                {/* Center Section - Details */}
                <div className="flex-1 space-y-3 pr-2">
                  {/* Customer Details - Professional field style */}
                  <div className="space-y-3">
                    <div>
                      <div className="bg-blue-50 px-2 py-1 rounded-md text-xs text-blue-700 uppercase font-semibold mb-1">
                        {t("Name", "பெயர்")}
                      </div>
                      <p className="text-sm font-bold text-gray-800 leading-tight">{customer.name}</p>
                      {customer.englishName && (
                        <p className="text-xs text-gray-600 leading-tight mt-0.5">{customer.englishName}</p>
                      )}
                    </div>

                    <div>
                      <div className="bg-blue-50 px-2 py-1 rounded-md text-xs text-blue-700 uppercase font-semibold mb-1">
                        {t("Place", "இடம்")}
                      </div>
                      <p className="text-sm font-semibold text-gray-800 leading-tight">{place?.tamilName || place?.englishName || "Not Specified"}</p>
                    </div>
                  </div>
                </div>

                {/* Right Section - Extra Large QR Code and Info */}
                <div className="w-28 flex flex-col items-center justify-start pt-2">
                  {/* Extra Large QR Code */}
                  <div className="w-24 h-24 border-2 border-blue-300 rounded-lg p-1 bg-white shadow-sm">
                    {qrCodeDataUrl ? (
                      <img 
                        src={qrCodeDataUrl} 
                        alt="QR Code" 
                        className="w-full h-full"
                      />
                    ) : (
                      <div className="w-full h-full bg-black flex items-center justify-center rounded">
                        <div className="grid grid-cols-5 gap-0.5 w-16 h-16">
                          {[...Array(25)].map((_, i) => (
                            <div key={i} className={`${Math.random() > 0.5 ? 'bg-white' : 'bg-black'} w-1 h-1`}></div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  
                  {/* Additional Info */}
                  <div className="text-center mt-1">
                    {customer.aadhaar && (
                      <p className="text-xs text-gray-600 font-mono leading-tight">
                        ****{customer.aadhaar.slice(-4)}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Section - ID Number and Credit Limit */}
              <div className="absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-r from-green-600 to-green-800 flex items-center justify-between px-4">
                {/* Left: ID Number */}
                <div className="bg-white bg-opacity-20 px-3 py-1.5 rounded">
                  <p className="text-sm text-white font-bold font-mono leading-tight">
                    DGL {customer.id.toString().padStart(6, '0')}
                  </p>
                </div>
                
                {/* Right: Credit Limit */}
                <div className="text-right">
                  <p className="text-sm text-white font-bold leading-tight">
                    {t("Credit Limit", "கடன் வரம்பு")}: ₹{customer.creditLimit || "0"}
                  </p>
                </div>
              </div>
              
              {/* Corner accents */}
              <div className="absolute bottom-8 left-0 w-6 h-6 bg-blue-500 transform rotate-45 translate-y-3 -translate-x-3 opacity-30"></div>
              <div className="absolute bottom-8 right-0 w-6 h-6 bg-blue-500 transform rotate-45 translate-y-3 translate-x-3 opacity-30"></div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3 justify-center">
            <Button onClick={handleDownload} className="flex items-center gap-2">
              <Download className="h-4 w-4" />
              {t("Download PNG", "PNG डाउनलोड करें")}
            </Button>
            <Button onClick={handlePrint} variant="outline" className="flex items-center gap-2">
              <Printer className="h-4 w-4" />
              {t("Print Card", "कार्ड प्रिंट करें")}
            </Button>
            <Button variant="outline" onClick={onClose}>
              {t("Close", "बंद करें")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}