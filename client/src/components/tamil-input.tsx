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

  // Comprehensive transliteration mapping for Tamil
  const transliterateMap: { [key: string]: string } = {
    // Market product names (most common first)
    'kendai': 'கெண்டை',
    'vanjaram': 'வஞ்சிரம்', 
    'nettili': 'நெத்திலி',
    'mathi': 'மத்தி',
    'keluthi': 'கெலுத்தி',
    'vellai': 'வெள்ளை',
    'soorai': 'சூரை',
    'ayirai': 'ஆயிரை',
    'meen': 'மீன்',
    'meenu': 'மீனு',
    'koduva': 'கொடுவ',
    'viral': 'விறல்',
    'para': 'பாரா',
    'paambu': 'பாம்பு',
    'sankara': 'சங்கரா',
    'seer': 'சீர்',
    
    // Common place names
    'vakkampatti': 'வக்கம்பட்டી',
    'yagappanpatti': 'யாகப்பன்பட்டی',
    'dindigal': 'திண்டுக்கல்',
    'dindigul': 'திண்டுக்கல்',
    'kumbampatti': 'கும்பம்பட்டी',
    'mettuppatti': 'மெட்டுப்பட்டী',
    'mempalam': 'மேம்பளம்',
    
    // Complex consonants (longest first)
    'ngh': 'ங்',
    'nch': 'ஞ்ச்',
    'nth': 'ந்த்',
    'mph': 'ம்ப்',
    'ndr': 'ந்த்ர்',
    'str': 'ஸ்த்ர்',
    'shr': 'ஷ்ர்',
    'ksh': 'க்ஷ்',
    'gny': 'ஞ்',
    'nny': 'ண்ணி',
    'tth': 'த்த்',
    'ddh': 'த்த்',
    'pph': 'ப்ப்',
    'kk': 'க்க்',
    'gg': 'க்க்',
    'tt': 'ட்ட்',
    'dd': 'ட்ட்',
    'pp': 'ப்ப்',
    'bb': 'ப்ப்',
    'll': 'ல்ல்',
    'rr': 'ற்ற்',
    'nn': 'ன்ன்',
    'mm': 'ம்ம்',
    'ss': 'ஸ்ஸ்',
    
    // Three letter combinations
    'nga': 'ங',
    'nja': 'ஞ',
    'nna': 'ண',
    'tha': 'த',
    'dha': 'த',
    'pha': 'ப',
    'bha': 'ப',
    'sha': 'ஷ',
    'zha': 'ழ',
    'kha': 'க',
    'gha': 'க',
    'jha': 'ஜ',
    'nya': 'ஞ',
    'tta': 'ட',
    'dda': 'ட',
    'nta': 'ந்த',
    'nda': 'ந்த',
    'pta': 'ப்த',
    'bda': 'ப்த',
    'sta': 'ஸ்த',
    'kta': 'க்த',
    'gda': 'க்த',
    'lla': 'ள',
    'rra': 'ற',
    'nnga': 'ங்க',
    'nnja': 'ஞ்ச',
    'nnna': 'ண்ண',
    'ttha': 'த்த',
    'ddha': 'த்த',
    'ppha': 'ப்ப',
    'bbha': 'ப்ப',
    'ssha': 'ஷ்ஷ',
    
    // Two letter consonants
    'ka': 'க',
    'ga': 'க',
    'ki': 'கி',
    'gi': 'கி',
    'ku': 'கு',
    'gu': 'கு',
    'ke': 'கே',
    'ge': 'கே',
    'ko': 'கோ',
    'go': 'கோ',
    'cha': 'ச',
    'ja': 'ஜ',
    'chi': 'சி',
    'ji': 'ஜி',
    'chu': 'சு',
    'ju': 'ஜு',
    'che': 'சே',
    'je': 'ஜே',
    'cho': 'சோ',
    'jo': 'ஜோ',
    'ta': 'ட',
    'da': 'ட',
    'ti': 'டி',
    'di': 'டி',
    'tu': 'டு',
    'du': 'டு',
    'te': 'டே',
    'de': 'டே',
    'to': 'டோ',
    'do': 'டோ',
    'na': 'ந',
    'ni': 'நி',
    'nu': 'நு',
    'ne': 'நே',
    'no': 'நோ',
    'pa': 'ப',
    'ba': 'ப',
    'pi': 'பி',
    'bi': 'பி',
    'pu': 'பு',
    'bu': 'பு',
    'pe': 'பே',
    'be': 'பே',
    'po': 'போ',
    'bo': 'போ',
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
    'wa': 'வ',
    'vi': 'வி',
    'wi': 'வி',
    'vu': 'வு',
    'wu': 'வு',
    've': 'வே',
    'we': 'வே',
    'vo': 'வோ',
    'wo': 'வோ',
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
    'fa': 'ஃப',
    'fi': 'ஃபி',
    'fu': 'ஃபு',
    'fe': 'ஃபே',
    'fo': 'ஃபோ',
    
    // Vowels (single letters last)
    'aa': 'ஆ',
    'ii': 'ஈ',
    'uu': 'ஊ',
    'ee': 'ஏ',
    'oo': 'ஓ',
    'ai': 'ஐ',
    'au': 'ஔ',
    'a': 'அ',
    'i': 'இ',
    'u': 'உ',
    'e': 'எ',
    'o': 'ஒ',
    
    // Numbers
    '0': '௦',
    '1': '௧',
    '2': '௨',
    '3': '௩',
    '4': '௪',
    '5': '௫',
    '6': '௬',
    '7': '௭',
    '8': '௮',
    '9': '௯'
  };

  const simpleTransliterate = (text: string): string => {
    if (!text) return '';
    
    let result = text.toLowerCase();
    
    // Sort by length (longest first) to handle longer combinations first
    const sortedKeys = Object.keys(transliterateMap).sort((a, b) => b.length - a.length);
    
    // Process each key in order
    for (const key of sortedKeys) {
      if (result.includes(key)) {
        // Use word boundaries for better matching
        const regex = new RegExp(`\\b${key}\\b|${key}`, 'g');
        result = result.replace(regex, transliterateMap[key]);
      }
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

  const handleDirectInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputText = e.target.value;
    onChange(inputText);
    
    // Update transliteration field if it looks like it came from transliteration
    const possibleSource = reverseTransliterate(inputText);
    if (possibleSource !== inputText) {
      setTransliteration(possibleSource);
    }
  };

  const reverseTransliterate = (tamilText: string): string => {
    // Simple reverse lookup for display purposes
    let result = tamilText;
    for (const [eng, tam] of Object.entries(transliterateMap)) {
      if (result.includes(tam)) {
        result = result.replace(new RegExp(tam, 'g'), eng);
      }
    }
    return result;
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
          onChange={handleDirectInput}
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
                  placeholder="Type: kendai, meen, vanjaram..."
                  className="text-sm"
                  autoComplete="off"
                />
                <p className="text-xs text-gray-600">
                  Type English and see Tamil conversion in real-time
                </p>
                <div className="text-xs bg-gray-50 p-2 rounded">
                  <strong>Preview:</strong> {simpleTransliterate(transliteration) || 'Start typing...'}
                </div>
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
                <h5 className="text-sm font-medium mb-2">Product Names Quick Reference:</h5>
                <div className="grid grid-cols-1 gap-1 text-xs max-h-32 overflow-y-auto">
                  <div><code>kendai</code> → கெண்டை (Rohu)</div>
                  <div><code>vanjaram</code> → வஞ்சிரம் (Vanjaram)</div>
                  <div><code>nettili</code> → நெத்திலி (Anchovy)</div>
                  <div><code>mathi</code> → மத்தி (Sardine)</div>
                  <div><code>keluthi</code> → கெலுத்தி (Tuna)</div>
                  <div><code>vellai</code> → வெள்ளை (Pomfret)</div>
                  <div><code>soorai</code> → சூரை (Shark)</div>
                  <div><code>ayirai</code> → ஆயிரை (Mackerel)</div>
                  <div><code>meen</code> → மீன் (Meen)</div>
                </div>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}