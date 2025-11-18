import { POSSection } from "@/components/pos-section";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";

export default function POSPage() {
  const [, setLocation] = useLocation();

  return (
    <div className="h-screen w-screen overflow-auto flex flex-col">
      {/* Back button header */}
      <div className="flex-shrink-0 bg-background border-b p-4 sticky top-0 z-10">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLocation("/")}
          className="gap-2"
          data-testid="button-back"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Button>
      </div>
      
      {/* POS Content */}
      <div className="flex-1 overflow-auto">
        <POSSection />
      </div>
    </div>
  );
}