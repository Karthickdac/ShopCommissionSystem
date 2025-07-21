import { SidebarLayout } from "@/components/sidebar-layout";
import { OCRPurchaseEntry } from "@/components/ocr-purchase-entry";

export default function OCRPurchasePage() {
  return (
    <SidebarLayout currentPage="OCR Purchase">
      <OCRPurchaseEntry />
    </SidebarLayout>
  );
}