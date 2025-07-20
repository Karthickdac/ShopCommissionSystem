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
          {/* ID Card - Aadhar Style */}
          <div ref={cardRef} className="id-card mx-auto">
            <div className="w-[85.6mm] h-[53.98mm] bg-white border border-gray-300 shadow-lg relative overflow-hidden">
              {/* Header with Indian Flag Colors */}
              <div className="h-12 relative bg-white">
                {/* Orange stripe */}
                <div className="absolute top-0 left-0 right-0 h-2 bg-orange-500"></div>
                
                {/* Government emblem */}
                <div className="absolute left-2 top-2 w-8 h-8 flex items-center justify-center">
                  <div className="w-6 h-6 rounded-full bg-blue-800 flex items-center justify-center text-white text-xs">
                    🏛️
                  </div>
                </div>
                
                {/* Government of India text with brush stroke effect */}
                <div className="absolute left-12 top-2 right-16">
                  <div className="relative">
                    <div className="absolute inset-0 bg-gradient-to-r from-orange-400 via-white to-green-500 h-4 rounded opacity-40"></div>
                    <h2 className="relative text-sm font-bold text-green-800 leading-tight">
                      Government of India
                    </h2>
                  </div>
                  <p className="text-xs text-blue-700 font-semibold mt-1">
                    KMM FISH TRADERS
                  </p>
                </div>
                
                {/* Digital India logo */}
                <div className="absolute right-2 top-2 w-8 h-8 flex items-center justify-center">
                  <div className="w-6 h-6 rounded-full bg-orange-500 flex items-center justify-center text-white text-xs">
                    🏳️
                  </div>
                </div>
                
                {/* Green stripe */}
                <div className="absolute bottom-0 left-0 right-0 h-2 bg-green-600"></div>
              </div>

              {/* Main Content */}
              <div className="flex h-40 p-3 pt-1">
                {/* Left Section - Large Photo */}
                <div className="w-24 h-32 mr-4 flex-shrink-0">
                  {customer.profilePhoto ? (
                    <div className="w-full h-full border-2 border-gray-400 rounded overflow-hidden">
                      <img
                        src={customer.profilePhoto}
                        alt="Customer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-full h-full border-2 border-gray-400 rounded bg-gray-200 flex flex-col items-center justify-center">
                      <div className="w-16 h-20 bg-gray-300 rounded mb-1"></div>
                      <span className="text-xs text-gray-600 text-center">{t("Photo", "புகைப்படம்")}</span>
                    </div>
                  )}
                </div>

                {/* Center Section - Details */}
                <div className="flex-1 space-y-1 pr-2">
                  {/* Customer Details - field style similar to Aadhar */}
                  <div className="space-y-1">
                    <div>
                      <div className="bg-gray-100 px-1 py-0.5 rounded text-xs text-gray-600 uppercase">
                        {t("Name", "பெயர்")}
                      </div>
                      <p className="text-sm font-bold text-black mt-0.5">{customer.name}</p>
                      {customer.englishName && (
                        <p className="text-xs text-gray-700">{customer.englishName}</p>
                      )}
                    </div>

                    <div>
                      <div className="bg-gray-100 px-1 py-0.5 rounded text-xs text-gray-600 uppercase">
                        {t("Mobile", "மொபைல்")}
                      </div>
                      <p className="text-sm font-semibold text-black mt-0.5">{customer.mobile || "Not Provided"}</p>
                    </div>

                    <div>
                      <div className="bg-gray-100 px-1 py-0.5 rounded text-xs text-gray-600 uppercase">
                        {t("Address", "முகவரி")}
                      </div>
                      <p className="text-sm font-semibold text-black mt-0.5">{place?.tamilName || place?.englishName || "Not Specified"}</p>
                    </div>
                  </div>

                  {/* Masked ID Number at bottom center */}
                  <div className="mt-3 text-center">
                    <p className="text-lg font-bold tracking-widest text-black font-mono">
                      XXXX XXXX {customer.id.toString().padStart(4, '0')}
                    </p>
                  </div>
                </div>

                {/* Right Section - QR Code and Info */}
                <div className="w-16 flex flex-col items-center justify-between">
                  {/* QR Code */}
                  <div className="w-14 h-14 border border-gray-500">
                    {qrCodeDataUrl ? (
                      <img 
                        src={qrCodeDataUrl} 
                        alt="QR Code" 
                        className="w-full h-full"
                      />
                    ) : (
                      <div className="w-full h-full bg-black flex items-center justify-center">
                        <div className="grid grid-cols-3 gap-0.5 w-10 h-10">
                          {[...Array(9)].map((_, i) => (
                            <div key={i} className={`${Math.random() > 0.5 ? 'bg-white' : 'bg-black'} w-1 h-1`}></div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  
                  {/* DGL ID */}
                  <div className="text-center mt-1">
                    <p className="text-xs font-bold text-blue-800">
                      DGL{customer.id.toString().padStart(6, '0')}
                    </p>
                    {customer.aadhaar && (
                      <p className="text-xs text-gray-700 font-mono mt-1">
                        ****{customer.aadhaar.slice(-4)}
                      </p>
                    )}
                    <p className="text-xs text-green-600 font-bold mt-1">
                      ₹{customer.creditLimit || "0"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Bottom Red Security Stripe */}
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-red-600"></div>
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