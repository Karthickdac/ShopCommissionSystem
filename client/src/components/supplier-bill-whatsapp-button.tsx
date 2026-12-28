import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { MessageCircle, RefreshCw, Send } from "lucide-react";
import { PrintLanguageSelector, usePrintLang } from "./print-language-selector";

export interface SupplierBillWhatsAppButtonProps {
  partyId: number;
  partyName: string;
  /** Supplier's registered mobile; the PDF is sent only to this number. */
  mobile?: string | null;
  billNumber: string;
  /** yyyy-mm-dd (IST) identifying the stored bill with its number. */
  billDate: string;
  netAmount?: number;
  paidAmount?: number;
  balancePayable?: number;
  /** Icon-only trigger for table rows; labelled button elsewhere. */
  iconOnly?: boolean;
  testId?: string;
}

/**
 * Send one stored supplier bill as a WhatsApp PDF document attachment.
 * The server rebuilds the bill from stored data in the chosen print
 * language (English / தமிழ் selector below) — amounts are never sent
 * from the client — and queues it in the WhatsApp message log.
 */
export function SupplierBillWhatsAppButton(props: SupplierBillWhatsAppButtonProps) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const printLang = usePrintLang();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    try {
      const response = await fetch("/api/whatsapp/send-supplier-bill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          partyId: props.partyId,
          billNumber: props.billNumber,
          billDate: props.billDate,
          language: printLang,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || data.message
          || t("Failed to send supplier bill PDF", "சப்ளையர் பில் PDF அனுப்ப முடியவில்லை"));
      }
      toast({
        title: data.sent
          ? t("Bill PDF Sent", "பில் PDF அனுப்பப்பட்டது")
          : t("Bill PDF Queued", "பில் PDF வரிசையில் உள்ளது"),
        description: data.sent
          ? t("Supplier bill PDF sent on WhatsApp to the registered mobile.",
              "சப்ளையர் பில் PDF பதிவு செய்த மொபைலுக்கு வாட்ஸ்அப்பில் அனுப்பப்பட்டது.")
          : t("Supplier bill PDF is queued in the WhatsApp message log and will send when WhatsApp is connected.",
              "சப்ளையர் பில் PDF வாட்ஸ்அப் செய்தி பதிவில் வரிசையில் உள்ளது; வாட்ஸ்அப் இணைந்ததும் அனுப்பப்படும்."),
      });
      setOpen(false);
    } catch (error) {
      toast({
        title: t("Send Failed", "அனுப்புதல் தோல்வி"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {props.iconOnly ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setOpen(true)}
          className="text-green-600 hover:text-green-700 hover:bg-green-50"
          title={t("Send PDF via WhatsApp", "வாட்ஸ்அப் வழியாக PDF அனுப்பு")}
          data-testid={props.testId}
        >
          <MessageCircle className="h-4 w-4" />
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
          className="text-green-700 border-green-300 hover:bg-green-50"
          data-testid={props.testId}
        >
          <MessageCircle className="mr-1 h-4 w-4" />
          {t("Send WhatsApp PDF", "வாட்ஸ்அப் PDF அனுப்பு")}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("Send Supplier Bill PDF via WhatsApp", "சப்ளையர் பில் PDF வாட்ஸ்அப் வழியாக அனுப்பு")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2 rounded-lg bg-gray-50 p-3 text-sm md:p-4">
              <p><strong>{t("Bill No", "பில் எண்")}:</strong> {props.billNumber}</p>
              <p><strong>{t("Supplier", "சப்ளையர்")}:</strong> {props.partyName}</p>
              <p>
                <strong>{t("Registered Mobile", "பதிவு செய்த மொபைல்")}:</strong>{" "}
                {props.mobile || t("Not available", "கிடைக்கவில்லை")}
              </p>
              {props.netAmount !== undefined && (
                <p><strong>{t("Net Amount", "நிகர தொகை")}:</strong> ₹{props.netAmount.toFixed(2)}</p>
              )}
              {props.paidAmount !== undefined && (
                <p><strong>{t("Paid", "செலுத்தியது")}:</strong> ₹{props.paidAmount.toFixed(2)}</p>
              )}
              {props.balancePayable !== undefined && (
                <p>
                  <strong>{t("Balance Payable", "செலுத்த வேண்டிய நிலுவை")}:</strong>{" "}
                  ₹{props.balancePayable.toFixed(2)}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">
                {t("Bill PDF language", "பில் PDF மொழி")}
              </span>
              <PrintLanguageSelector compact />
            </div>
            {!props.mobile ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                <p className="text-sm text-red-600">
                  {t("This supplier does not have a registered mobile number. Add it in Suppliers first — the bill PDF cannot be sent without it.",
                     "இந்த சப்ளையருக்கு பதிவு செய்த மொபைல் எண் இல்லை. முதலில் சப்ளையர் விவரத்தில் சேர்க்கவும் — அது இல்லாமல் பில் PDF அனுப்ப முடியாது.")}
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-green-200 bg-green-50 p-4">
                <p className="text-sm text-green-700">
                  {t("The letterhead bill PDF will be attached on WhatsApp with a summary caption. If WhatsApp is not connected, it stays in the message log for retry — it is never sent as plain text.",
                     "கடை லெட்டர்ஹெட் பில் PDF சுருக்கத்துடன் வாட்ஸ்அப்பில் இணைக்கப்படும். வாட்ஸ்அப் இணைக்கப்படாவிட்டால், மீண்டும் முயற்சிக்க செய்தி பதிவில் இருக்கும் — வெறும் உரையாக அனுப்பப்படாது.")}
                </p>
              </div>
            )}
            <div className="flex justify-end space-x-2">
              <Button variant="outline" onClick={() => setOpen(false)} disabled={sending}>
                {t("Cancel", "ரத்து")}
              </Button>
              <Button
                onClick={send}
                disabled={!props.mobile || sending}
                className="bg-green-600 hover:bg-green-700"
                data-testid="button-confirm-send-supplier-bill-pdf"
              >
                {sending ? (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                    {t("Sending...", "அனுப்புகிறது...")}
                  </>
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" />
                    {t("Send PDF", "PDF அனுப்பு")}
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
