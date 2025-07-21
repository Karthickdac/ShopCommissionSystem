import React from 'react';
import { Button } from "@/components/ui/button";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import { Palette, Sun, Moon } from "lucide-react";
import { useTheme, type Theme } from "@/lib/theme-context";
import { useLanguage } from "@/lib/language-context";

const themeColors = {
  blue: { name: "Blue", nameTamil: "நீலம்", color: "hsl(207, 90%, 54%)" },
  green: { name: "Green", nameTamil: "பச்சை", color: "hsl(142, 76%, 36%)" },
  purple: { name: "Purple", nameTamil: "ஊதா", color: "hsl(262, 83%, 58%)" },
  orange: { name: "Orange", nameTamil: "ஆரஞ்சு", color: "hsl(25, 95%, 53%)" },
  teal: { name: "Teal", nameTamil: "டீல்", color: "hsl(173, 80%, 40%)" },
  red: { name: "Red", nameTamil: "சிவப்பு", color: "hsl(0, 72%, 51%)" }
};

export function ThemeSelector() {
  const { theme, colorMode, setTheme, toggleColorMode } = useTheme();
  const { t } = useLanguage();

  return (
    <div className="flex items-center space-x-2">
      {/* Color Mode Toggle */}
      <Button
        variant="ghost"
        size="sm"
        onClick={toggleColorMode}
        className="h-9 w-9 p-0"
      >
        {colorMode === 'light' ? (
          <Moon className="h-4 w-4" />
        ) : (
          <Sun className="h-4 w-4" />
        )}
      </Button>

      {/* Theme Color Selector */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-9 w-9 p-0">
            <Palette className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuLabel>
            {t("Theme Colors", "தீம் வண்ணங்கள்")}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {Object.entries(themeColors).map(([key, { name, nameTamil, color }]) => (
            <DropdownMenuItem
              key={key}
              onClick={() => setTheme(key as Theme)}
              className={`flex items-center space-x-3 cursor-pointer ${
                theme === key ? 'bg-accent' : ''
              }`}
            >
              <div 
                className="w-4 h-4 rounded-full border border-gray-300" 
                style={{ backgroundColor: color }}
              />
              <span className="flex-1">
                {t(name, nameTamil)}
              </span>
              {theme === key && (
                <div className="w-2 h-2 bg-current rounded-full" />
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}