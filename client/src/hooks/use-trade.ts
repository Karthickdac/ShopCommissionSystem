import { useAuth } from "./use-auth";
import { useLanguage } from "@/lib/language-context";
import {
  normalizeTradeType, productLabel, tradeInfo, tradeLabel, type TradeType,
} from "@shared/trade-types";

/** Current shop's trade (fish/fruit/vegetable/...) + terminology helpers. */
export function useTrade() {
  const { tenant } = useAuth();
  const { language } = useLanguage();
  const lang = language === "ta" ? "ta" : "en";
  const tradeType: TradeType = normalizeTradeType(tenant?.tradeType);
  const info = tradeInfo(tradeType);
  return {
    tradeType,
    info,
    lang,
    /** e.g. "Fruit Market" / "பழ சந்தை" (custom name for Other). */
    tradeName: tradeLabel(tradeType, tenant?.customTradeName, lang),
    /** e.g. "Fish" / "Fruit" / "Item" in current language. */
    productName: productLabel(tradeType, tenant?.productLabel, lang),
    productNameEn: productLabel(tradeType, tenant?.productLabel, "en"),
    productNameTa: productLabel(tradeType, tenant?.productLabel, "ta"),
    units: info.units,
    defaultUnit: info.defaultUnit,
    charges: info.charges,
  };
}
