import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PhotoCapture } from "@/components/photo-capture";
import { CustomerIdCard } from "@/components/customer-id-card";
import { TamilInput } from "@/components/tamil-input";
import { useLanguage } from "@/lib/language-context";
import { Camera, CreditCard, User, FileText, Phone, MapPin, Calendar, Users, IdCard } from "lucide-react";
import type { Customer, Place } from "@shared/schema";

interface EnhancedCustomerFormProps {
  formData: any;
  setFormData: (data: any) => void;
  places: Place[];
  onSubmit: (e: React.FormEvent) => void;
  isEditing?: boolean;
  customer?: Customer;
}

export function EnhancedCustomerForm({ 
  formData, 
  setFormData, 
  places, 
  onSubmit, 
  isEditing = false,
  customer 
}: EnhancedCustomerFormProps) {
  const { t } = useLanguage();
  const [photoCaptureOpen, setPhotoCaptureOpen] = useState(false);
  const [captureType, setCaptureType] = useState<"profile" | "aadhaar_front" | "aadhaar_back">("profile");
  const [idCardOpen, setIdCardOpen] = useState(false);

  // Debug: Log form data and customer data
  console.log("Enhanced Customer Form - isEditing:", isEditing);
  console.log("Enhanced Customer Form - customer:", customer);
  console.log("Enhanced Customer Form - formData:", formData);
  console.log("Enhanced Customer Form - profilePhoto:", formData.profilePhoto);
  console.log("Enhanced Customer Form - aadhaarFrontPhoto:", formData.aadhaarFrontPhoto);

  const handlePhotoCapture = (photoData: string) => {
    const fieldName = captureType === "profile" ? "profilePhoto" : 
                     captureType === "aadhaar_front" ? "aadhaarFrontPhoto" : "aadhaarBackPhoto";
    
    console.log("Photo captured for field:", fieldName);
    console.log("Photo data length:", photoData?.length);
    console.log("Photo data preview:", photoData?.substring(0, 50) + "...");
    
    setFormData({
      ...formData,
      [fieldName]: photoData
    });
    
    console.log("Updated form data after photo capture:", { ...formData, [fieldName]: photoData });
  };

  const openPhotoCapture = (type: "profile" | "aadhaar_front" | "aadhaar_back") => {
    setCaptureType(type);
    setPhotoCaptureOpen(true);
  };

  const selectedPlace = places.find(p => p.id.toString() === formData.placeId?.toString());

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} className="space-y-6">
        {/* Basic Information */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              {t("Basic Information", "அடிப்படை தகவல்")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>{t("Name (Tamil)", "பெயர் (தமிழ்)")}</Label>
                <TamilInput
                  value={formData.name || ""}
                  onChange={(value) => setFormData({ ...formData, name: value })}
                  placeholder={t("Enter customer name in Tamil", "வாடிக்கையாளர் பெயரை தமிழில் உள்ளிடவும்")}
                />
              </div>
              <div>
                <Label>{t("Name (English)", "பெயர் (ஆங்கிலம்)")}</Label>
                <Input
                  value={formData.englishName || ""}
                  onChange={(e) => setFormData({ ...formData, englishName: e.target.value })}
                  placeholder={t("Enter customer name in English", "வாடிக்கையாளர் பெயரை ஆங்கிலத்தில் உள்ளிடவும்")}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>{t("Mobile Number", "மொபைல் எண்")}</Label>
                <div className="relative">
                  <Phone className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                  <Input
                    type="tel"
                    value={formData.mobile || ""}
                    onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                    placeholder={t("Enter mobile number", "மொபைல் எண்ணை உள்ளிடவும்")}
                    className="pl-10"
                  />
                </div>
              </div>
              <div>
                <Label>{t("Place", "இடம்")}</Label>
                <div className="relative">
                  <MapPin className="h-4 w-4 absolute left-3 top-3 text-gray-400 z-10" />
                  <Select 
                    value={formData.placeId?.toString() || ""} 
                    onValueChange={(value) => setFormData({ ...formData, placeId: parseInt(value) })}
                  >
                    <SelectTrigger className="pl-10">
                      <SelectValue placeholder={t("Select place", "இடத்தைத் தேர்ந்தெடுக்கவும்")} />
                    </SelectTrigger>
                    <SelectContent>
                      {places.map((place) => (
                        <SelectItem key={place.id} value={place.id.toString()}>
                          {place.tamilName} ({place.englishName})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div>
              <Label>{t("Address", "முகவரி")}</Label>
              <Input
                value={formData.address || ""}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                placeholder={t("Enter complete address", "முழு முகவரியை உள்ளிடவும்")}
              />
            </div>
          </CardContent>
        </Card>

        {/* Photo Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5" />
              {t("Photos & Documents", "புகைப்படங்கள் மற்றும் ஆவணங்கள்")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Profile Photo */}
              <div className="text-center space-y-2">
                <div className="w-32 h-32 mx-auto border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center overflow-hidden">
                  {formData.profilePhoto ? (
                    <img 
                      src={formData.profilePhoto} 
                      alt="Profile" 
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4">
                      <Camera className="h-8 w-8 text-gray-400 mx-auto mb-2" />
                      <p className="text-xs text-gray-500">{t("Profile Photo", "சுயவிவர புகைப்படம்")}</p>
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openPhotoCapture("profile")}
                  className="w-full"
                >
                  <Camera className="h-4 w-4 mr-2" />
                  {formData.profilePhoto ? t("Change", "மாற்று") : t("Add Photo", "புகைப்படம் சேர்")}
                </Button>
              </div>

              {/* Aadhar Front */}
              <div className="text-center space-y-2">
                <div className="w-32 h-20 mx-auto border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center overflow-hidden">
                  {formData.aadhaarFrontPhoto ? (
                    <img 
                      src={formData.aadhaarFrontPhoto} 
                      alt="Aadhar Front" 
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-2">
                      <IdCard className="h-6 w-6 text-gray-400 mx-auto mb-1" />
                      <p className="text-xs text-gray-500">{t("Aadhar Front", "ஆதார் முன்பக்கம்")}</p>
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openPhotoCapture("aadhaar_front")}
                  className="w-full"
                >
                  <IdCard className="h-4 w-4 mr-2" />
                  {formData.aadhaarFrontPhoto ? t("Change", "மாற்று") : t("Add Front", "முன்பக்கம் சேர்")}
                </Button>
              </div>

              {/* Aadhar Back */}
              <div className="text-center space-y-2">
                <div className="w-32 h-20 mx-auto border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center overflow-hidden">
                  {formData.aadhaarBackPhoto ? (
                    <img 
                      src={formData.aadhaarBackPhoto} 
                      alt="Aadhar Back" 
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-2">
                      <IdCard className="h-6 w-6 text-gray-400 mx-auto mb-1" />
                      <p className="text-xs text-gray-500">{t("Aadhar Back", "ஆதார் பின்பக்கம்")}</p>
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openPhotoCapture("aadhaar_back")}
                  className="w-full"
                >
                  <IdCard className="h-4 w-4 mr-2" />
                  {formData.aadhaarBackPhoto ? t("Change", "மாற்று") : t("Add Back", "பின்பக்கம் சேர்")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Personal Details */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {t("Personal Details", "தனிப்பட்ட விவரங்கள்")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>{t("Aadhar Number", "ஆதார் எண்")}</Label>
                <div className="relative">
                  <IdCard className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                  <Input
                    value={formData.aadhaar || ""}
                    onChange={(e) => setFormData({ ...formData, aadhaar: e.target.value })}
                    placeholder={t("Enter Aadhar number", "ஆதார் எண்ணை உள்ளிடவும்")}
                    className="pl-10"
                    maxLength={12}
                  />
                </div>
              </div>
              <div>
                <Label>{t("Date of Birth", "பிறந்த தேதி")}</Label>
                <div className="relative">
                  <Calendar className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                  <Input
                    type="date"
                    value={formData.dateOfBirth || ""}
                    onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
                    className="pl-10"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>{t("Father's Name", "தந்தையின் பெயர்")}</Label>
                <div className="relative">
                  <Users className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                  <Input
                    value={formData.fatherName || ""}
                    onChange={(e) => setFormData({ ...formData, fatherName: e.target.value })}
                    placeholder={t("Enter father's name", "தந்தையின் பெயரை உள்ளிடவும்")}
                    className="pl-10"
                  />
                </div>
              </div>
              <div>
                <Label>{t("Gender", "பாலினம்")}</Label>
                <Select 
                  value={formData.gender || ""} 
                  onValueChange={(value) => setFormData({ ...formData, gender: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("Select gender", "பாலினத்தைத் தேர்ந்தெடுக்கவும்")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">{t("Male", "ஆண்")}</SelectItem>
                    <SelectItem value="female">{t("Female", "பெண்")}</SelectItem>
                    <SelectItem value="other">{t("Other", "மற்றவை")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Financial Information */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5" />
              {t("Financial Information", "நிதி தகவல்")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>{t("Current Balance", "தற்போதைய இருப்பு")}</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={formData.currentBalance || "0"}
                  onChange={(e) => setFormData({ ...formData, currentBalance: e.target.value })}
                  placeholder="0.00"
                />
              </div>
              <div>
                <Label>{t("Credit Limit", "கடன் வரம்பு")}</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={formData.creditLimit || "0"}
                  onChange={(e) => setFormData({ ...formData, creditLimit: e.target.value })}
                  placeholder="0.00"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Action Buttons */}
        <div className="flex gap-4 justify-end">
          {isEditing && customer && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setIdCardOpen(true)}
              className="flex items-center gap-2"
            >
              <CreditCard className="h-4 w-4" />
              {t("Generate ID Card", "அடையாள அட்டை உருவாக்கு")}
            </Button>
          )}
          <Button type="submit">
            {isEditing ? t("Update Customer", "வாடிக்கையாளரைப் புதுப்பிக்கவும்") : t("Create Customer", "வாடிக்கையாளர் உருவாக்கு")}
          </Button>
        </div>
      </form>

      {/* Photo Capture Modal */}
      <PhotoCapture
        isOpen={photoCaptureOpen}
        onClose={() => setPhotoCaptureOpen(false)}
        onPhotoCapture={handlePhotoCapture}
        title={
          captureType === "profile" ? t("Capture Profile Photo", "சுயவிவர புகைப்படம் எடுக்கவும்") :
          captureType === "aadhaar_front" ? t("Capture Aadhar Front Side", "ஆதார் முன்பக்கம் எடுக்கவும்") :
          t("Capture Aadhar Back Side", "ஆதார் பின்பக்கம் எடுக்கவும்")
        }
        type={captureType}
      />

      {/* ID Card Modal */}
      {customer && (
        <CustomerIdCard
          isOpen={idCardOpen}
          onClose={() => setIdCardOpen(false)}
          customer={{ ...customer, ...formData }}
          place={selectedPlace}
        />
      )}
    </div>
  );
}