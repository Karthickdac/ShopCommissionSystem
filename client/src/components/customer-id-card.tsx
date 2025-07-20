import React, { useRef, useMemo, useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Download, Printer, CreditCard } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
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
          scale: 4, // Higher scale for crisp output
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          width: cardRef.current.offsetWidth,
          height: cardRef.current.offsetHeight,
          logging: false,
          imageTimeout: 0,
          removeContainer: true,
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
          scale: 4,
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          logging: false,
          imageTimeout: 0,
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
          {/* ID Card */}
          <div ref={cardRef} className="id-card mx-auto">
            <div className="w-[85.6mm] h-[53.98mm] bg-gradient-to-br from-blue-600 to-blue-800 rounded-lg shadow-lg p-1 relative overflow-hidden">
              {/* Background Pattern */}
              <div className="absolute inset-0 opacity-10">
                <svg width="100%" height="100%" viewBox="0 0 100 100" className="absolute inset-0">
                  <defs>
                    <pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse">
                      <path d="M 10 0 L 0 0 0 10" fill="none" stroke="white" strokeWidth="0.5"/>
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#grid)" />
                </svg>
              </div>

              {/* Inner Card */}
              <div className="bg-white rounded-md h-full flex">
                {/* Left Section - Photo */}
                <div className="w-1/3 bg-gradient-to-b from-blue-50 to-blue-100 rounded-l-md p-2 flex flex-col items-center justify-center">
                  {customer.profilePhoto ? (
                    <img
                      src={customer.profilePhoto}
                      alt={customer.name}
                      className="w-16 h-16 rounded-full object-cover border-2 border-blue-300 mb-1"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-blue-200 border-2 border-blue-300 mb-1 flex items-center justify-center">
                      <span className="text-blue-600 text-lg font-bold">
                        {customer.name.charAt(0)}
                      </span>
                    </div>
                  )}
                  <div className="text-center">
                    <div className="text-xs font-bold text-blue-800">DGL{customer.id.toString().padStart(6, '0')}</div>
                    <div className="text-xs text-blue-600 mt-1">
                      {t("FISH TRADER", "மீன் வியாபாரி")}
                    </div>
                  </div>
                </div>

                {/* Right Section - Details */}
                <div className="w-2/3 p-2 space-y-1">
                  {/* Header */}
                  <div className="border-b border-blue-200 pb-1 mb-2">
                    <h3 className="text-xs font-bold text-blue-800 text-center">
                      KMM FISH TRADERS
                    </h3>
                  </div>

                  {/* Customer Details */}
                  <div className="space-y-1">
                    <div>
                      <span className="text-xs font-semibold text-gray-600">{t("Name", "பெயர்")}:</span>
                      <p className="text-xs font-bold text-gray-800 break-words leading-tight">{customer.name}</p>
                      {customer.englishName && (
                        <p className="text-xs text-gray-600 break-words leading-tight">{customer.englishName}</p>
                      )}
                    </div>

                    {place && (
                      <div>
                        <span className="text-xs font-semibold text-gray-600">{t("Place", "இடம்")}:</span>
                        <p className="text-xs text-gray-800 break-words leading-tight">{place.tamilName}</p>
                      </div>
                    )}

                    {customer.mobile && (
                      <div>
                        <span className="text-xs font-semibold text-gray-600">{t("Mobile", "மொபைல்")}:</span>
                        <p className="text-xs text-gray-800">{customer.mobile}</p>
                      </div>
                    )}

                    {customer.aadhaar && (
                      <div>
                        <span className="text-xs font-semibold text-gray-600">{t("Aadhar", "ஆதார்")}:</span>
                        <p className="text-xs text-gray-800">XXXX-XXXX-{customer.aadhaar.slice(-4)}</p>
                      </div>
                    )}

                    <div>
                      <span className="text-xs font-semibold text-gray-600">{t("Credit Limit", "கடன் வரம்பு")}:</span>
                      <p className="text-xs font-bold text-green-600">₹{customer.creditLimit || "0"}</p>
                    </div>
                  </div>

                  {/* QR Code */}
                  <div className="absolute bottom-1 right-2">
                    {qrCodeDataUrl && (
                      <img 
                        src={qrCodeDataUrl} 
                        alt="QR Code" 
                        className="w-8 h-8 border border-gray-300 rounded"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Security Strip */}
              <div className="absolute top-0 right-0 w-1 h-full bg-gradient-to-b from-yellow-400 to-yellow-600 rounded-r-lg"></div>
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