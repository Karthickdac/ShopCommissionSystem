import React, { useState, useEffect, useRef } from 'react';
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Languages, ExternalLink } from "lucide-react";

interface TamilInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
  label?: string;
}

export function TamilInput({ 
  id, 
  value, 
  onChange, 
  placeholder, 
  required, 
  className,
  label 
}: TamilInputProps) {
  const [isEkalappaiOpen, setIsEkalappaiOpen] = useState(false);
  const [transliteration, setTransliteration] = useState("");
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Simple transliteration mapping for common words
  const transliterateMap: { [key: string]: string } = {
    'ka': 'க',
    'ki': 'கி',
    'ku': 'கு',
    'ke': 'கே',
    'ko': 'கோ',
    'nga': 'ங',
    'cha': 'ச',
    'chi': 'சி',
    'chu': 'சு',
    'che': 'சே',
    'cho': 'சோ',
    'nya': 'ஞ',
    'ta': 'ட',
    'ti': 'டி',
    'tu': 'டு',
    'te': 'டே',
    'to': 'டோ',
    'na': 'ந',
    'ni': 'நி',
    'nu': 'நு',
    'ne': 'நே',
    'no': 'நோ',
    'pa': 'ப',
    'pi': 'பி',
    'pu': 'பு',
    'pe': 'பே',
    'po': 'போ',
    'ma': 'ம',
    'mi': 'மி',
    'mu': 'மு',
    'me': 'மே',
    'mo': 'மோ',
    'ya': 'ய',
    'yi': 'யி',
    'yu': 'யு',
    'ye': 'யே',
    'yo': 'யோ',
    'ra': 'ர',
    'ri': 'ரி',
    'ru': 'ரு',
    're': 'ரே',
    'ro': 'ரோ',
    'la': 'ல',
    'li': 'லி',
    'lu': 'லு',
    'le': 'லே',
    'lo': 'லோ',
    'va': 'வ',
    'vi': 'வி',
    'vu': 'வு',
    've': 'வே',
    'vo': 'வோ',
    'sa': 'ஸ',
    'si': 'ஸி',
    'su': 'ஸு',
    'se': 'ஸே',
    'so': 'ஸோ',
    'ha': 'ஹ',
    'hi': 'ஹி',
    'hu': 'ஹு',
    'he': 'ஹே',
    'ho': 'ஹோ',
    'lla': 'ள',
    'lli': 'ளி',
    'llu': 'ளு',
    'lle': 'ளே',
    'llo': 'ளோ',
    'rra': 'ற',
    'rri': 'றி',
    'rru': 'று',
    'rre': 'றே',
    'rro': 'றோ',
    'nna': 'ண',
    'nni': 'ணி',
    'nnu': 'ணு',
    'nne': 'ணே',
    'nno': 'ணோ',
    'tha': 'த',
    'thi': 'தி',
    'thu': 'து',
    'the': 'தே',
    'tho': 'தோ',
    'dha': 'த',
    'dhi': 'தி',
    'dhu': 'து',
    'dhe': 'தே',
    'dho': 'தோ',
    'ja': 'ஜ',
    'ji': 'ஜி',
    'ju': 'ஜு',
    'je': 'ஜே',
    'jo': 'ஜோ',
    'a': 'அ',
    'aa': 'ஆ',
    'i': 'இ',
    'ii': 'ஈ',
    'u': 'உ',
    'uu': 'ஊ',
    'e': 'எ',
    'ee': 'ஏ',
    'ai': 'ஐ',
    'o': 'ஒ',
    'oo': 'ஓ',
    'au': 'ஔ',
    'meen': 'மீன்',
    'meenu': 'மீனு',
    'kendai': 'கெண்டை',
    'vanjaram': 'வஞ்சிரம்',
    'nettili': 'நெத்திலி',
    'mathi': 'மத்தி',
    'keluthi': 'கெலுத்தி',
    'vellai': 'வெள்ளை',
    'soorai': 'சூரை',
    'ayirai': 'ஆயிரை'
  };

  const simpleTransliterate = (text: string): string => {
    let result = text;
    
    // Sort by length (longest first) to handle longer combinations first
    const sortedKeys = Object.keys(transliterateMap).sort((a, b) => b.length - a.length);
    
    for (const key of sortedKeys) {
      const regex = new RegExp(key, 'gi');
      result = result.replace(regex, transliterateMap[key]);
    }
    
    return result;
  };

  const handleTransliterationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputText = e.target.value;
    setTransliteration(inputText);
    
    // Auto-transliterate as user types
    const tamilText = simpleTransliterate(inputText);
    onChange(tamilText);
  };

  const openEkalappai = () => {
    window.open('https://www.ekalappai.com/', '_blank', 'width=800,height=600');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center space-x-2">
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          required={required}
          className={className}
        />
        
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" type="button">
              <Languages className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80">
            <div className="space-y-3">
              <h4 className="font-medium">Tamil Input Options</h4>
              
              <div className="space-y-2">
                <label className="text-sm font-medium">Transliteration (Type in English):</label>
                <Input
                  value={transliteration}
                  onChange={handleTransliterationChange}
                  placeholder="Type: ka, ki, meen, kendai..."
                  className="text-sm"
                />
                <p className="text-xs text-gray-600">
                  Type English letters and they'll convert to Tamil automatically
                </p>
              </div>
              
              <div className="border-t pt-3">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={openEkalappai}
                  className="w-full"
                  type="button"
                >
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Open Ekalappai Tool
                </Button>
                <p className="text-xs text-gray-600 mt-1">
                  Opens Ekalappai in new window for advanced Tamil typing
                </p>
              </div>
              
              <div className="border-t pt-3">
                <h5 className="text-sm font-medium mb-2">Quick Reference:</h5>
                <div className="grid grid-cols-2 gap-1 text-xs">
                  <div>ka → க</div>
                  <div>meen → மீன்</div>
                  <div>kendai → கெண்டை</div>
                  <div>vanjaram → வஞ்சிரம்</div>
                  <div>nettili → நெத்திலி</div>
                  <div>mathi → மத்தி</div>
                </div>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}