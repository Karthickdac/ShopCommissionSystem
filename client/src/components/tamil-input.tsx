import React, { useState } from 'react';
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Languages } from "lucide-react";
import { transliterateTamil, tamilSuggestions } from "@shared/tamil-transliterate";

interface TamilInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
  label?: string;
}

/**
 * Name input with Tanglish -> Tamil help everywhere it is used
 * (product / customer / supplier / place names).
 * Type English in the popover (paappu -> பாப்பு) or tap a suggestion
 * chip under the field when English is typed directly.
 */
export function TamilInput({ id, value, onChange, placeholder, required, className }: TamilInputProps) {
  const [transliteration, setTransliteration] = useState("");
  const [open, setOpen] = useState(false);
  const preview = transliterateTamil(transliteration);
  const suggestions = tamilSuggestions(transliteration);
  const directSuggestions = /[a-zA-Z]/.test(value) ? tamilSuggestions(value) : [];

  const apply = (tamil: string) => { onChange(tamil); setOpen(false); };

  return (
    <div className="space-y-1">
      <div className="flex items-center space-x-2">
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder} required={required} className={className} autoComplete="off" />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" type="button" aria-label="Tamil typing help">
              <Languages className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80">
            <div className="space-y-3">
              <h4 className="font-medium">தமிழில் தட்டச்சு / Type in Tamil</h4>
              <div className="space-y-2">
                <label className="text-sm font-medium">Type in English (Tanglish):</label>
                <Input value={transliteration} autoComplete="off" className="text-sm"
                  onChange={(e) => { setTransliteration(e.target.value); onChange(transliterateTamil(e.target.value)); }}
                  placeholder="paappu, nethili, kozhi..." />
                <div className="text-sm bg-muted p-2 rounded">
                  <strong>Preview:</strong> {preview || 'Start typing...'}
                </div>
                {suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {suggestions.map((s) => (
                      <button key={s.tanglish + s.tamil} type="button" onClick={() => apply(s.tamil)}
                        className="text-xs border rounded-full px-2 py-1 hover:bg-muted">
                        {s.tamil} <span className="text-muted-foreground">({s.tanglish})</span>
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  Long sound: aa, ee, oo (paappu = பாப்பு). Double letter: pp, kk, nn.
                </p>
              </div>
              <div className="border-t pt-3">
                <h5 className="text-sm font-medium mb-2">Common fish names:</h5>
                <div className="grid grid-cols-1 gap-1 text-xs max-h-32 overflow-y-auto">
                  {[["kendai","கெண்டை"],["vanjaram","வஞ்சிரம்"],["nethili","நெத்திலி"],
                    ["mathi","மத்தி"],["kozhi","கோழி"],["kanni","கண்ணி"],["kanava","கணவா"],
                    ["sankara","சங்கரா"],["iraal","இறால்"],["nandu","நண்டு"]].map(([en, ta]) => (
                    <button key={en} type="button" className="text-left hover:bg-muted rounded px-1"
                      onClick={() => apply(ta)}><code>{en}</code> → {ta}</button>
                  ))}
                </div>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {directSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {directSuggestions.map((s) => (
            <button key={s.tanglish + s.tamil} type="button" onClick={() => onChange(s.tamil)}
              className="text-xs border rounded-full px-2 py-0.5 hover:bg-muted">
              {s.tamil}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
