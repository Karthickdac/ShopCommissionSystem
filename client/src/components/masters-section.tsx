import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLanguage } from "@/lib/language-context";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Plus, Pencil, Trash2, Search } from "lucide-react";
import { type Place, type Party, type Customer, type Product } from "@shared/schema";

interface MastersSectionProps {
  type: "places" | "parties" | "customers" | "products";
}

export function MastersSection({ type }: MastersSectionProps) {
  const { t } = useLanguage();
  const [searchTerm, setSearchTerm] = useState("");

  const { data: items = [], isLoading } = useQuery({
    queryKey: [`/api/${type}`],
  });

  const filteredItems = items.filter((item: any) => {
    const searchValue = searchTerm.toLowerCase();
    return (
      item.name?.toLowerCase().includes(searchValue) ||
      item.tamilName?.toLowerCase().includes(searchValue) ||
      item.englishName?.toLowerCase().includes(searchValue) ||
      item.mobile?.includes(searchValue)
    );
  });

  const getColumns = () => {
    switch (type) {
      case "places":
        return [
          { key: "tamilName", label: t("Tamil Name", "தமிழ் பெயர்") },
          { key: "englishName", label: t("English Name", "ஆங்கில பெயர்") },
          { key: "pincode", label: t("Pincode", "பின்கோடு") },
        ];
      case "parties":
        return [
          { key: "name", label: t("Name", "பெயர்") },
          { key: "mobile", label: t("Mobile", "மொபைல்") },
          { key: "gstNumber", label: t("GST Number", "ஜிஎஸ்டி எண்") },
        ];
      case "customers":
        return [
          { key: "name", label: t("Name", "பெயர்") },
          { key: "mobile", label: t("Mobile", "மொபைல்") },
          { key: "currentBalance", label: t("Balance", "நிலுவை") },
          { key: "creditLimit", label: t("Credit Limit", "கடன் வரம்பு") },
        ];
      case "products":
        return [
          { key: "tamilName", label: t("Tamil Name", "தமிழ் பெயர்") },
          { key: "englishName", label: t("English Name", "ஆங்கில பெயர்") },
          { key: "price", label: t("Price", "விலை") },
          { key: "unit", label: t("Unit", "அலகு") },
        ];
      default:
        return [];
    }
  };

  const getTitle = () => {
    switch (type) {
      case "places":
        return t("Places Management", "இடங்கள் மேலாண்மை");
      case "parties":
        return t("Suppliers Management", "விநியோகஸ்தர்கள் மேலாண்மை");
      case "customers":
        return t("Customers Management", "வாடிக்கையாளர்கள் மேலாண்மை");
      case "products":
        return t("Products Management", "தயாரிப்புகள் மேலாண்மை");
      default:
        return "";
    }
  };

  const renderCellValue = (item: any, columnKey: string) => {
    const value = item[columnKey];
    if (columnKey === "currentBalance" || columnKey === "creditLimit" || columnKey === "price") {
      return value ? `₹${parseFloat(value).toFixed(2)}` : "₹0.00";
    }
    return value || "-";
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-center h-32">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-2"></div>
              <p className="text-gray-600">{t("Loading...", "ஏற்றுகிறது...")}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex justify-between items-center">
          <CardTitle>{getTitle()}</CardTitle>
          <Button size="sm">
            <Plus className="h-4 w-4 mr-2" />
            {t("Add New", "புதிதாக சேர்")}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {/* Search */}
        <div className="flex items-center space-x-2 mb-6">
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
            <Input
              placeholder={t("Search...", "தேடு...")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {getColumns().map((column) => (
                  <TableHead key={column.key}>{column.label}</TableHead>
                ))}
                <TableHead>{t("Actions", "செயல்கள்")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredItems.length > 0 ? (
                filteredItems.map((item: any) => (
                  <TableRow key={item.id}>
                    {getColumns().map((column) => (
                      <TableCell key={column.key}>
                        {renderCellValue(item, column.key)}
                      </TableCell>
                    ))}
                    <TableCell>
                      <div className="flex items-center space-x-2">
                        <Button variant="outline" size="sm">
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button variant="outline" size="sm" className="text-red-600 hover:text-red-700">
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={getColumns().length + 1} className="text-center py-8">
                    <div className="text-gray-500">
                      <p className="text-lg mb-2">{t("No records found", "பதிவுகள் இல்லை")}</p>
                      <p className="text-sm">
                        {searchTerm
                          ? t("Try adjusting your search terms", "உங்கள் தேடல் சொற்களை சரிசெய்ய முயற்சிக்கவும்")
                          : t("Click 'Add New' to create the first record", "முதல் பதிவை உருவாக்க 'புதிதாக சேர்' என்பதைக் கிளிக் செய்யவும்")
                        }
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Summary */}
        {filteredItems.length > 0 && (
          <div className="mt-4 flex justify-between items-center text-sm text-gray-600">
            <p>
              {t("Showing", "காண்பிக்கும்")} {filteredItems.length} {t("of", "இல்")} {items.length} {t("records", "பதிவுகள்")}
            </p>
            {searchTerm && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSearchTerm("")}
              >
                {t("Clear Search", "தேடலை அழி")}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}