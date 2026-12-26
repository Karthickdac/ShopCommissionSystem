import { db } from "./db";
import { cities } from "@shared/schema";
import { eq } from "drizzle-orm";

export const tamilNaduCities = [
  { name: "Chennai", tamilName: "சென்னை" },
  { name: "Coimbatore", tamilName: "கோயம்புத்தூர்" },
  { name: "Madurai", tamilName: "மதுரை" },
  { name: "Salem", tamilName: "சேலம்" },
  { name: "Tiruppur", tamilName: "திருப்பூர்" },
  { name: "Erode", tamilName: "ஈரோடு" },
  { name: "Kanchipuram", tamilName: "காஞ்சிபுரம்" },
  { name: "Vellore", tamilName: "வேலூர்" },
  { name: "Thiruvannamalai", tamilName: "திருவண்ணாமலை" },
  { name: "Dindigul", tamilName: "திண்டுக்கல்" },
  { name: "Karur", tamilName: "கரூர்" },
  { name: "Namakkal", tamilName: "நாமக்கல்" },
  { name: "Villupuram", tamilName: "விழுப்புரம்" },
  { name: "Cuddalore", tamilName: "குட்டலூர்" },
  { name: "Ariyalur", tamilName: "அரியலூர்" },
  { name: "Perambalur", tamilName: "பெரம்பலூர்" },
  { name: "Chengalpattu", tamilName: "சிங்கப்பட்டு" },
  { name: "Ranipet", tamilName: "ராணிப்பேட்டை" },
  { name: "Tirupathur", tamilName: "திருப்பத்தூர்" },
  { name: "Krishnagiri", tamilName: "கிருஷ்ணகிரி" },
  { name: "Kanyakumari", tamilName: "கன்னியாகுமारி" },
  { name: "Nagercoil", tamilName: "நாகர்கோவில்" },
  { name: "Virudunagar", tamilName: "விருதுநகர்" },
  { name: "Tenkasi", tamilName: "தென்காசி" },
  { name: "Ramanathapuram", tamilName: "ராமநாதபுரம்" },
  { name: "Sivagangai", tamilName: "சிவகங்கை" },
  { name: "Pudukkottai", tamilName: "புதுக்கோட்டை" },
  { name: "Thanjavur", tamilName: "தஞ்சாவூர்" },
  { name: "Tiruvarur", tamilName: "திருவாரூர்" },
  { name: "Nagapattinam", tamilName: "நாகப்பட்டினம்" },
  { name: "Mayiladuthurai", tamilName: "மயிலாடுதுரை" },
  { name: "Tiruvallur", tamilName: "திருவள்ளூர்" },
  { name: "Ambur", tamilName: "அம்பூர்" },
  { name: "Vaniyambadi", tamilName: "வனியம்பாடி" },
  { name: "Sriperumbudur", tamilName: "ஸ்ரீபெரும்புதூர்" },
  { name: "Mahabalipuram", tamilName: "மாமல்லபுரம்" },
  { name: "Avadi", tamilName: "அவடி" },
  { name: "Tiruttani", tamilName: "திருத்தணி" },
  { name: "Kanakasaileswaram", tamilName: "கனகசைலேசுவரம்" },
  { name: "Koyambedu", tamilName: "கோயம்பேடு" },
  { name: "Sholinganallur", tamilName: "சோலிங்கனல்லூர்" },
];

export async function seedCitiesForShop(shopId: number) {
  try {
    // Check if cities already exist for this shop
    const existingCities = await db.select().from(cities).where(eq(cities.shopId, shopId));
    
    if (existingCities.length > 0) {
      
      return;
    }
    
    // Only seed if no cities exist
    await db.insert(cities).values(
      tamilNaduCities.map(city => ({
        shopId,
        name: city.name,
        tamilName: city.tamilName,
      }))
    );
    
  } catch (error) {
    console.error("Error seeding cities:", error);
  }
}

/** Places are shop-specific (POS tiles). Do NOT seed default places:
 *  a new shop starts with zero places and adds/imports its own.
 *  Kept as a no-op so existing call sites stay valid. */
export async function seedPlacesForShop(_shopId: number) {
  return;
}

/** Transaction-safe variants for signup: throw on error so the whole
 *  tenant creation rolls back instead of leaving a half-seeded shop. */
export async function seedCitiesForShopTx(tx: any, shopId: number) {
  const existing = await tx.select().from(cities).where(eq(cities.shopId, shopId));
  if (existing.length > 0) return existing;
  return tx.insert(cities).values(
    tamilNaduCities.map((city) => ({ shopId, name: city.name, tamilName: city.tamilName })),
  ).returning();
}
export async function seedPlacesForShopTx(_tx: any, _shopId: number) {
  // No default places (see seedPlacesForShop). Signup creates the shop
  // with zero places; the shop adds/imports its own place tiles.
  return;
}
