import React, { useRef, useState, useCallback } from 'react';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Camera, Upload, X, RotateCcw } from "lucide-react";
import { useLanguage } from "@/lib/language-context";

interface PhotoCaptureProps {
  isOpen: boolean;
  onClose: () => void;
  onPhotoCapture: (photoData: string) => void;
  title: string;
  type: "profile" | "aadhaar_front" | "aadhaar_back";
}

export function PhotoCapture({ isOpen, onClose, onPhotoCapture, title, type }: PhotoCaptureProps) {
  const { t } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);

  const startCamera = useCallback(async () => {
    try {
      const constraints = {
        video: { 
          width: { ideal: 640, max: 1280 },
          height: { ideal: 480, max: 720 },
          facingMode: type === "profile" ? "user" : "environment"
        }
      };
      
      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      setStream(mediaStream);
      setIsCameraActive(true);
      
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play();
        };
      }
    } catch (error) {
      console.error("Error accessing camera:", error);
      alert(t("Camera access denied. Please allow camera permission and refresh the page.", "கேமரா அணுகல் மறுக்கப்பட்டது. தயவுசெய்து கேமரா அனுமதியை அனுமதித்து பக்கத்தை புதுப்பிக்கவும்."));
      setIsCameraActive(false);
    }
  }, [type, t]);

  const stopCamera = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
      setIsCameraActive(false);
    }
  }, [stream]);

  const capturePhoto = useCallback(() => {
    if (videoRef.current && canvasRef.current) {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const context = canvas.getContext('2d');

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      if (context) {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const photoData = canvas.toDataURL('image/jpeg', 0.8);
        setCapturedPhoto(photoData);
        stopCamera();
      }
    }
  }, [stopCamera]);

  const handleFileUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        setCapturedPhoto(result);
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const handleSavePhoto = useCallback(() => {
    if (capturedPhoto) {
      onPhotoCapture(capturedPhoto);
      handleClose();
    }
  }, [capturedPhoto, onPhotoCapture]);

  const handleClose = useCallback(() => {
    stopCamera();
    setCapturedPhoto(null);
    setIsCameraActive(false);
    onClose();
  }, [stopCamera, onClose]);

  const retakePhoto = useCallback(() => {
    setCapturedPhoto(null);
    startCamera();
  }, [startCamera]);

  React.useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCapturedPhoto(null);
      setIsCameraActive(false);
    }
  }, [isOpen, stopCamera]);

  React.useEffect(() => {
    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [stream]);

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-5 w-5" />
            {title}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!isCameraActive && !capturedPhoto && (
            <div className="text-center space-y-4">
              <div className="border-2 border-dashed border-gray-300 rounded-lg p-8">
                <div className="space-y-4">
                  <Camera className="mx-auto h-12 w-12 text-gray-400" />
                  <p className="text-gray-600">
                    {type === "profile" 
                      ? t("Take a profile photo or upload from gallery", "சுயவிவர புகைப்படம் எடுக்கவும் அல்லது கேலரியில் இருந்து பதிவேற்றவும்")
                      : t("Capture Aadhar card or upload from gallery", "ஆதார் கார்டைப் படம் எடுக்கவும் அல்லது கேலரியில் இருந்து பதிவேற்றவும்")}
                  </p>
                </div>
              </div>

              <div className="flex gap-3 justify-center">
                <Button onClick={startCamera} className="flex items-center gap-2">
                  <Camera className="h-4 w-4" />
                  {t("Open Camera", "கேமராவைத் திற")}
                </Button>
                <Button 
                  variant="outline" 
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2"
                >
                  <Upload className="h-4 w-4" />
                  {t("Upload File", "கோப்பு பதிவேற்று")}
                </Button>
              </div>
            </div>
          )}

          {isCameraActive && !capturedPhoto && (
            <div className="space-y-4">
              <div className="relative bg-black rounded-lg overflow-hidden">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-96 object-cover"
                  style={{ aspectRatio: type === "profile" ? "4/3" : "16/10" }}
                />
                <canvas ref={canvasRef} className="hidden" />
                {type !== "profile" && (
                  <div className="absolute inset-0 border-4 border-yellow-400 rounded-lg pointer-events-none">
                    <div className="absolute top-2 left-2 bg-yellow-400 text-black px-2 py-1 rounded text-sm">
                      {type === "aadhaar_front" 
                        ? t("Aadhar Front Side", "ஆதார் முன்பக்கம்") 
                        : t("Aadhar Back Side", "ஆதார் பின்பக்கம்")}
                    </div>
                  </div>
                )}
                
                {/* Camera status indicator */}
                <div className="absolute top-2 right-2 bg-red-500 text-white px-2 py-1 rounded text-xs flex items-center gap-1">
                  <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
                  {t("LIVE", "நேரடி")}
                </div>
              </div>
              
              <div className="flex gap-3 justify-center">
                <Button onClick={capturePhoto} size="lg" className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700">
                  <Camera className="h-4 w-4" />
                  {t("Capture Photo", "புகைப்படம் எடுக்கவும்")}
                </Button>
                <Button variant="outline" onClick={stopCamera}>
                  {t("Cancel", "ரத்து")}
                </Button>
              </div>
            </div>
          )}

          {capturedPhoto && (
            <div className="space-y-4">
              <div className="relative">
                <img
                  src={capturedPhoto}
                  alt="Captured"
                  className="w-full rounded-lg max-h-96 object-contain"
                />
              </div>
              <div className="flex gap-3 justify-center">
                <Button onClick={handleSavePhoto} className="flex items-center gap-2">
                  <Camera className="h-4 w-4" />
                  {t("Save Photo", "புகைப்படம் சேமி")}
                </Button>
                <Button variant="outline" onClick={retakePhoto} className="flex items-center gap-2">
                  <RotateCcw className="h-4 w-4" />
                  {t("Retake", "மீண்டும் எடு")}
                </Button>
                <Button variant="outline" onClick={handleClose}>
                  {t("Cancel", "ரத்து")}
                </Button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            className="hidden"
          />
          <canvas ref={canvasRef} className="hidden" />
        </div>
      </DialogContent>
    </Dialog>
  );
}