import { useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { focusNextField } from "@/lib/enter-navigation";
import { sortProducts } from "@shared/product-sort";
import { productMatchesQuery, productAliasesFor } from "@shared/product-aliases";

export interface ProductOption {
  id: number;
  englishName: string;
  tamilName: string;
  category?: string | null;
}

/**
 * Searchable product dropdown: type to filter by English, Tamil or alias
 * (e.g. "kizhisa" finds Samba). Alphabetical, Damage items grouped last.
 * Same value/onValueChange API as the old Radix Select.
 */
export function ProductSelect({
  products, value, onValueChange, placeholder = "Select product", className, disabled, allowAll,
}: {
  products: ProductOption[];
  value?: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  allowAll?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const sorted = useMemo(() => sortProducts(products || []), [products]);
  const filtered = useMemo(
    () => sorted.filter((p) => productMatchesQuery(p, query)).slice(0, 60),
    [sorted, query],
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selected = sorted.find((p) => p.id.toString() === value);

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery(""); }}>
      <PopoverTrigger asChild>
        <Button ref={triggerRef} type="button" variant="outline" disabled={disabled}
          className={cn("w-full justify-between font-normal", className)}>
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected ? `${selected.tamilName} · ${selected.englishName}` : allowAll && value === "all" ? "All Products" : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-64 p-0" align="start">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <Search className="h-4 w-4 shrink-0 opacity-50" />
          <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const first = filtered[0];
                if (first) {
                  onValueChange(first.id.toString());
                  setOpen(false);
                  setQuery("");
                  // Move to the next field (qty/rate) after selecting.
                  setTimeout(() => { if (triggerRef.current) focusNextField(triggerRef.current); }, 50);
                }
              }
            }}
            placeholder="Type product name / பொருள் பெயர்..."
            className="h-8 border-0 p-0 shadow-none focus-visible:ring-0" />
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {allowAll && !query && (
            <button type="button" className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm font-medium hover:bg-accent"
              onClick={() => { onValueChange("all"); setOpen(false); setQuery(""); }}>
              <Check className={cn("h-4 w-4 shrink-0", value === "all" ? "opacity-100" : "opacity-0")} />
              All Products
            </button>
          )}
          {filtered.length === 0 && (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">No product found</div>
          )}
          {filtered.map((p) => {
            const alias = productAliasesFor(p.englishName)[0];
            return (
              <button key={p.id} type="button"
                className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent"
                onClick={() => { onValueChange(p.id.toString()); setOpen(false); setQuery(""); }}>
                <Check className={cn("h-4 w-4 shrink-0", value === p.id.toString() ? "opacity-100" : "opacity-0")} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{p.tamilName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {p.englishName}{alias ? ` · ${alias}` : ""}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
