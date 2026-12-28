import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, Download, X } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import {
  billPrintHtml, printBillDocument, downloadBillPDF, type BillDocument,
} from "@/utils/document-print";
import { PrintLanguageSelector, usePrintLang } from "./print-language-selector";

/**
 * Bill preview that renders the EXACT print document (same HTML, same
 * language as the EN/தமிழ் toggle) in an iframe — preview can never
 * diverge from print/PDF again. Paper can be switched thermal80 <-> A4.
 */
export function BillPreviewDialog({ isOpen, onClose, title, doc, filename, extraActions }: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  doc: BillDocument;
  filename: string;
  extraActions?: React.ReactNode;
}) {
  const { t } = useLanguage();
  const [paper, setPaper] = useState<BillDocument["paper"]>(doc.paper ?? "thermal80");
  const printLang = usePrintLang();
  const effective = useMemo(() => ({ ...doc, paper }), [doc, paper]);
  const html = useMemo(() => (isOpen ? billPrintHtml(effective) : ""), [isOpen, effective, printLang]);
  const thermal = paper === "thermal80" || paper === "thermal58";
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[92dvh] overflow-y-auto p-3 sm:p-4">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <span>{title}</span>
            <span className="flex flex-wrap items-center gap-1.5">
              <PrintLanguageSelector compact />
              <Button variant={thermal ? "default" : "outline"} size="sm" onClick={() => setPaper("thermal80")}>
                {t("Thermal 80mm", "தெர்மல் 80mm")}
              </Button>
              <Button variant={!thermal ? "default" : "outline"} size="sm" onClick={() => setPaper("A4")}>A4</Button>
              <Button variant="outline" size="sm" onClick={() => printBillDocument(effective)}>
                <Printer className="mr-1 h-4 w-4" />{t("Print", "அச்சிடு")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => void downloadBillPDF(effective, filename)}>
                <Download className="mr-1 h-4 w-4" />PDF
              </Button>
              {extraActions}
              <Button variant="ghost" size="sm" onClick={onClose}><X className="h-4 w-4" /></Button>
            </span>
          </DialogTitle>
        </DialogHeader>
        <iframe
          title={title}
          srcDoc={html}
          className="h-[70dvh] w-full rounded border bg-white"
          style={thermal ? { maxWidth: 420, marginInline: "auto" } : undefined}
        />
      </DialogContent>
    </Dialog>
  );
}
