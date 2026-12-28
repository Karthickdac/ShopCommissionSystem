import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";
import { PrintLanguageSelector } from "./print-language-selector";

interface PageHeaderProps {
  title?: string;
  showBackButton?: boolean;
  backPath?: string;
}

export function PageHeader({ title, showBackButton = true, backPath = "/" }: PageHeaderProps) {
  const [, setLocation] = useLocation();

  if (!showBackButton && !title) return null;

  return (
    <div className="flex items-center gap-4 mb-4">
      {showBackButton && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLocation(backPath)}
          className="gap-2"
          data-testid="button-back"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
      )}
      {title && (
        <h1 className="text-2xl font-bold">{title}</h1>
      )}
      <div className="ml-auto"><PrintLanguageSelector /></div>
    </div>
  );
}
