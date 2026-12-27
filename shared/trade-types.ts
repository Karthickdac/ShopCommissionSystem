// Trade types for ALL commission agents & traders (not only fish markets):
// fruit, vegetable, flower, coconut, banana, onion/potato, grains, jaggery,
// general commission agents and wholesale traders. Pure data + helpers shared
// by server (signup seeding), client (terminology) and tests.

export const TRADE_TYPES = [
  "fish_market", "fruit_market", "vegetable_market", "flower_market",
  "coconut_arecanut", "banana", "onion_potato", "grains_pulses",
  "jaggery", "general_commission", "general_trader", "other",
] as const;
export type TradeType = (typeof TRADE_TYPES)[number];

export const UNITS = [
  "kg", "box", "crate", "bag", "dozen", "piece", "bundle", "quintal",
  "bunch", "litre", "ton",
] as const;
export type Unit = (typeof UNITS)[number];
export const UNIT_LABELS: Record<string, { en: string; ta: string }> = {
  kg: { en: "kg", ta: "கிலோ" }, box: { en: "box", ta: "பெட்டி" },
  crate: { en: "crate", ta: "கிரேட்" }, bag: { en: "bag", ta: "மூட்டை" },
  dozen: { en: "dozen", ta: "டஜன்" }, piece: { en: "piece", ta: "எண்ணிக்கை" },
  bundle: { en: "bundle", ta: "கட்டு" }, quintal: { en: "quintal", ta: "குவிண்டால்" },
  bunch: { en: "bunch", ta: "தார்" }, litre: { en: "litre", ta: "லிட்டர்" },
  ton: { en: "ton", ta: "டன்" },
};
export const isValidUnit = (u: unknown): u is Unit =>
  (UNITS as readonly string[]).includes(String(u ?? ""));

export interface TradeProductSeed {
  englishName: string; tamilName: string; unit: Unit; category: string;
}
export interface TradeCharge { key: string; en: string; ta: string }
export interface TradeTypeInfo {
  code: TradeType;
  labelEn: string; labelTa: string;
  /** What one product is called in this trade, e.g. Fish / Fruit / Item. */
  productLabelEn: string; productLabelTa: string;
  defaultUnit: Unit;
  units: Unit[];
  /** Charge heads deducted on the supplier/commission bill. */
  charges: TradeCharge[];
  labourTypes: string[];
  products: TradeProductSeed[];
}

const C = {
  commission: { key: "commission", en: "Commission", ta: "கமிஷன்" },
  marketFee: { key: "market_fee", en: "Market Fee", ta: "சந்தை கட்டணம்" },
  transport: { key: "transport", en: "Transport", ta: "போக்குவரத்து" },
  loading: { key: "loading", en: "Loading / Unloading", ta: "ஏற்று / இறக்கு கூலி" },
  packing: { key: "packing", en: "Packing / Box / Crate", ta: "பேக்கிங் / பெட்டி / கிரேட்" },
  ice: { key: "ice", en: "Ice Charges", ta: "ஐஸ் கட்டணம்" },
  wastage: { key: "wastage", en: "Wastage / Shortage", ta: "சேதம் / குறைவு" },
  weighing: { key: "weighing", en: "Weighing Charges", ta: "எடை கட்டணம்" },
} satisfies Record<string, TradeCharge>;

const P = (englishName: string, tamilName: string, unit: Unit, category: string): TradeProductSeed =>
  ({ englishName, tamilName, unit, category });

const COMMON_LABOUR = ["loading", "unloading", "packing", "sorting", "weighing", "driver", "helper", "custom"];

export const TRADE_TYPE_INFO: Record<TradeType, TradeTypeInfo> = {
  fish_market: {
    code: "fish_market", labelEn: "Fish Market", labelTa: "மீன் சந்தை",
    productLabelEn: "Fish", productLabelTa: "மீன்", defaultUnit: "kg",
    units: ["kg", "box", "piece"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.ice, C.wastage],
    labourTypes: ["loading", "unloading", "cleaning", "cutting", "packing", "ice_box", "driver", "helper", "custom"],
    products: [
      P("Sankara", "சங்கரா", "kg", "Fish"), P("Ayilai", "அயில", "kg", "Fish"),
      P("Vanjaram (King Fish)", "வஞ்சிரம்", "kg", "Fish"), P("Vaaval (Pomfret)", "வாவல்", "kg", "Fish"),
      P("Nethili (Anchovy)", "நெத்திலி", "kg", "Fish"), P("Saalai (Sardine)", "சாளை", "kg", "Fish"),
      P("Prawn", "இறால்", "kg", "Seafood"), P("Crab", "நண்டு", "kg", "Seafood"),
      P("Squid", "கணவாய்", "kg", "Seafood"), P("Kilaathi", "கிளாத்தி", "kg", "Fish"),
      P("Kaala", "காளா", "kg", "Fish"), P("Sheela", "சீலா", "kg", "Fish"),
    ],
  },
  fruit_market: {
    code: "fruit_market", labelEn: "Fruit Market", labelTa: "பழ சந்தை",
    productLabelEn: "Fruit", productLabelTa: "பழம்", defaultUnit: "box",
    units: ["box", "crate", "kg", "dozen", "piece"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.wastage],
    labourTypes: COMMON_LABOUR,
    products: [
      P("Mango", "மாம்பழம்", "box", "Fruits"), P("Banana", "வாழைப்பழம்", "dozen", "Fruits"),
      P("Apple", "ஆப்பிள்", "box", "Fruits"), P("Orange", "ஆரஞ்சு", "crate", "Fruits"),
      P("Grapes", "திராட்சை", "box", "Fruits"), P("Papaya", "பப்பாளி", "kg", "Fruits"),
      P("Pineapple", "அன்னாசி", "piece", "Fruits"), P("Watermelon", "தர்பூசணி", "kg", "Fruits"),
      P("Guava", "கொய்யா", "kg", "Fruits"), P("Pomegranate", "மாதுளை", "box", "Fruits"),
      P("Lemon", "எலுமிச்சை", "kg", "Fruits"), P("Sapota", "சப்போட்டா", "kg", "Fruits"),
    ],
  },
  vegetable_market: {
    code: "vegetable_market", labelEn: "Vegetable Market", labelTa: "காய்கறி சந்தை",
    productLabelEn: "Vegetable", productLabelTa: "காய்கறி", defaultUnit: "kg",
    units: ["kg", "bag", "crate", "bundle", "piece"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.wastage],
    labourTypes: COMMON_LABOUR,
    products: [
      P("Tomato", "தக்காளி", "crate", "Vegetables"), P("Onion", "வெங்காயம்", "bag", "Vegetables"),
      P("Potato", "உருளைக்கிழங்கு", "bag", "Vegetables"), P("Brinjal", "கத்திரிக்காய்", "kg", "Vegetables"),
      P("Ladies Finger", "வெண்டைக்காய்", "kg", "Vegetables"), P("Beans", "பீன்ஸ்", "kg", "Vegetables"),
      P("Carrot", "கேரட்", "kg", "Vegetables"), P("Cabbage", "முட்டைக்கோஸ்", "kg", "Vegetables"),
      P("Cauliflower", "காலிஃபிளவர்", "piece", "Vegetables"), P("Green Chilli", "பச்சை மிளகாய்", "kg", "Vegetables"),
      P("Drumstick", "முருங்கைக்காய்", "kg", "Vegetables"), P("Raw Banana", "வாழைக்காய்", "dozen", "Vegetables"),
      P("Curry Leaves", "கறிவேப்பிலை", "bundle", "Greens"), P("Coriander", "கொத்தமல்லி", "bundle", "Greens"),
    ],
  },
  flower_market: {
    code: "flower_market", labelEn: "Flower Market", labelTa: "பூ சந்தை",
    productLabelEn: "Flower", productLabelTa: "பூ", defaultUnit: "kg",
    units: ["kg", "bundle", "piece", "bag"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.wastage],
    labourTypes: ["loading", "unloading", "packing", "garland", "sorting", "driver", "helper", "custom"],
    products: [
      P("Jasmine", "மல்லிகை", "kg", "Flowers"), P("Marigold", "சாமந்தி", "kg", "Flowers"),
      P("Rose", "ரோஜா", "bundle", "Flowers"), P("Chrysanthemum", "செவ்வந்தி", "kg", "Flowers"),
      P("Tube Rose", "சம்பங்கி", "kg", "Flowers"), P("Crossandra", "கனகாம்பரம்", "kg", "Flowers"),
      P("Lotus", "தாமரை", "piece", "Flowers"), P("Garland", "மாலை", "piece", "Garlands"),
      P("Banana Leaf", "வாழை இலை", "bundle", "Leaves"), P("Mango Leaf", "மாவிலை", "bundle", "Leaves"),
    ],
  },
  coconut_arecanut: {
    code: "coconut_arecanut", labelEn: "Coconut / Arecanut", labelTa: "தேங்காய் / பாக்கு",
    productLabelEn: "Item", productLabelTa: "பொருள்", defaultUnit: "piece",
    units: ["piece", "bag", "kg", "quintal"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.wastage, C.weighing],
    labourTypes: ["loading", "unloading", "husking", "sorting", "weighing", "driver", "helper", "custom"],
    products: [
      P("Coconut", "தேங்காய்", "piece", "Coconut"), P("Tender Coconut", "இளநீர்", "piece", "Coconut"),
      P("Copra", "கொப்பரை", "kg", "Coconut"), P("Arecanut", "பாக்கு", "kg", "Arecanut"),
      P("Coconut Oil", "தேங்காய் எண்ணெய்", "litre", "Oil"), P("Coir", "தென்னை நார்", "bundle", "Fibre"),
    ],
  },
  banana: {
    code: "banana", labelEn: "Banana Market", labelTa: "வாழை சந்தை",
    productLabelEn: "Banana", productLabelTa: "வாழை", defaultUnit: "bunch",
    units: ["bunch", "dozen", "kg", "piece", "bundle"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.wastage],
    labourTypes: COMMON_LABOUR,
    products: [
      P("Robusta Banana", "ரோபஸ்டா வாழை", "bunch", "Banana"), P("Poovan Banana", "பூவன் வாழை", "bunch", "Banana"),
      P("Nendran Banana", "நேந்திரம் வாழை", "dozen", "Banana"), P("Red Banana", "செவ்வாழை", "bunch", "Banana"),
      P("Rasthali Banana", "ரஸ்தாளி வாழை", "bunch", "Banana"), P("Banana Leaf", "வாழை இலை", "bundle", "Leaves"),
      P("Banana Stem", "வாழைத்தண்டு", "piece", "Banana"), P("Banana Flower", "வாழைப்பூ", "piece", "Banana"),
    ],
  },
  onion_potato: {
    code: "onion_potato", labelEn: "Onion / Potato", labelTa: "வெங்காயம் / உருளை",
    productLabelEn: "Item", productLabelTa: "பொருள்", defaultUnit: "bag",
    units: ["bag", "kg", "quintal"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.wastage, C.weighing],
    labourTypes: COMMON_LABOUR,
    products: [
      P("Onion", "வெங்காயம்", "bag", "Onion"), P("Small Onion", "சின்ன வெங்காயம்", "bag", "Onion"),
      P("Potato", "உருளைக்கிழங்கு", "bag", "Potato"), P("Garlic", "பூண்டு", "bag", "Spices"),
      P("Ginger", "இஞ்சி", "bag", "Spices"), P("Dry Chilli", "காய்ந்த மிளகாய்", "bag", "Spices"),
    ],
  },
  grains_pulses: {
    code: "grains_pulses", labelEn: "Grains / Pulses", labelTa: "தானியம் / பருப்பு",
    productLabelEn: "Grain", productLabelTa: "தானியம்", defaultUnit: "quintal",
    units: ["quintal", "bag", "kg"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.weighing],
    labourTypes: ["loading", "unloading", "weighing", "sorting", "packing", "driver", "helper", "custom"],
    products: [
      P("Paddy", "நெல்", "quintal", "Grains"), P("Rice", "அரிசி", "bag", "Grains"),
      P("Maize", "மக்காச்சோளம்", "quintal", "Grains"), P("Groundnut", "வேர்க்கடலை", "bag", "Oilseeds"),
      P("Black Gram", "உளுந்து", "bag", "Pulses"), P("Green Gram", "பாசிப்பயறு", "bag", "Pulses"),
      P("Toor Dal", "துவரம் பருப்பு", "bag", "Pulses"), P("Ragi", "கேழ்வரகு", "bag", "Millets"),
      P("Foxtail Millet", "தினை", "bag", "Millets"), P("Sesame", "எள்", "bag", "Oilseeds"),
    ],
  },
  jaggery: {
    code: "jaggery", labelEn: "Jaggery Market", labelTa: "வெல்ல சந்தை",
    productLabelEn: "Jaggery", productLabelTa: "வெல்லம்", defaultUnit: "kg",
    units: ["kg", "bag", "piece", "bundle"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.weighing],
    labourTypes: COMMON_LABOUR,
    products: [
      P("Jaggery", "வெல்லம்", "kg", "Jaggery"), P("Palm Jaggery", "பனை வெல்லம்", "kg", "Jaggery"),
      P("Jaggery Block", "வெல்லக் கட்டி", "piece", "Jaggery"), P("Brown Sugar", "நாட்டு சர்க்கரை", "bag", "Sugar"),
      P("Sugarcane", "கரும்பு", "bundle", "Sugarcane"),
    ],
  },
  general_commission: {
    code: "general_commission", labelEn: "General Commission Agent", labelTa: "பொது கமிஷன் முகவர்",
    productLabelEn: "Item", productLabelTa: "பொருள்", defaultUnit: "kg",
    units: ["kg", "box", "crate", "bag", "dozen", "piece", "bundle", "quintal"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.wastage, C.weighing],
    labourTypes: COMMON_LABOUR,
    products: [
      P("Loose Goods", "சில்லறை பொருள்", "kg", "General"), P("Packed Goods", "பேக் செய்த பொருள்", "box", "General"),
      P("Bag Goods", "மூட்டை பொருள்", "bag", "General"),
    ],
  },
  general_trader: {
    code: "general_trader", labelEn: "General Trader / Wholesale", labelTa: "பொது வர்த்தகம் / மொத்த வியாபாரம்",
    productLabelEn: "Item", productLabelTa: "பொருள்", defaultUnit: "piece",
    units: ["piece", "box", "bag", "kg", "dozen", "crate"],
    charges: [C.commission, C.transport, C.loading, C.packing],
    labourTypes: COMMON_LABOUR,
    products: [
      P("General Item", "பொது பொருள்", "piece", "General"), P("Box Item", "பெட்டி பொருள்", "box", "General"),
      P("Bag Item", "மூட்டை பொருள்", "bag", "General"),
    ],
  },
  other: {
    code: "other", labelEn: "Other", labelTa: "மற்றவை",
    productLabelEn: "Item", productLabelTa: "பொருள்", defaultUnit: "kg",
    units: ["kg", "box", "crate", "bag", "dozen", "piece", "bundle", "quintal"],
    charges: [C.commission, C.marketFee, C.transport, C.loading, C.packing, C.wastage],
    labourTypes: COMMON_LABOUR,
    products: [],
  },
};

/** Legacy values already in DBs (shops.business_type) -> trade type. */
export function normalizeTradeType(raw: unknown): TradeType {
  const v = String(raw ?? "").trim().toLowerCase();
  if ((TRADE_TYPES as readonly string[]).includes(v)) return v as TradeType;
  if (v.includes("fish")) return "fish_market";
  if (v.includes("fruit")) return "fruit_market";
  if (v.includes("veg")) return "vegetable_market";
  if (v.includes("flower")) return "flower_market";
  if (v.includes("coconut") || v.includes("arecanut")) return "coconut_arecanut";
  if (v.includes("banana")) return "banana";
  if (v.includes("onion") || v.includes("potato")) return "onion_potato";
  if (v.includes("grain") || v.includes("pulse")) return "grains_pulses";
  if (v.includes("jaggery")) return "jaggery";
  if (v.includes("trader") || v.includes("wholesale")) return "general_trader";
  return "general_commission";
}

export function tradeInfo(raw: unknown): TradeTypeInfo {
  return TRADE_TYPE_INFO[normalizeTradeType(raw)];
}

/** Display label honouring a custom trade name for "other". */
export function tradeLabel(raw: unknown, customName?: string | null, lang: "en" | "ta" = "en"): string {
  const info = tradeInfo(raw);
  if (info.code === "other" && customName?.trim()) return customName.trim();
  return lang === "ta" ? info.labelTa : info.labelEn;
}

export function productLabel(raw: unknown, customLabel?: string | null, lang: "en" | "ta" = "en"): string {
  if (customLabel?.trim()) return customLabel.trim();
  const info = tradeInfo(raw);
  return lang === "ta" ? info.productLabelTa : info.productLabelEn;
}

/** Expense category keys that make sense for a trade (ice only for fish). */
export function expenseCategoryKeysForTrade(raw: unknown): string[] {
  const base = ["transport", "box_packing", "market_fee", "labour", "rent",
    "electricity", "fuel", "vehicle_maintenance", "food_tea", "phone_internet",
    "salary", "miscellaneous"];
  return normalizeTradeType(raw) === "fish_market" ? ["transport", "ice", ...base.slice(1)] : base;
}
