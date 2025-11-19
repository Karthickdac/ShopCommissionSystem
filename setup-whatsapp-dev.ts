import { EncryptionService } from './server/encryption.js';
import postgres from 'postgres';

const db = postgres(process.env.DATABASE_URL!);
const encryption = EncryptionService.getInstance();

async function setupWhatsApp() {
  try {
    console.log('Setting up WhatsApp for development database...\n');
    
    // Encrypt credentials
    const encInstanceId = encryption.encrypt('691C93EA3B9BB');
    const encToken = encryption.encrypt('691c9337d1fec');
    
    // Insert credentials
    await db`
      INSERT INTO whatsapp_credentials (shop_id, encrypted_instance_id, encrypted_access_token)
      VALUES (1, ${encInstanceId}, ${encToken})
      ON CONFLICT (shop_id) DO UPDATE 
      SET encrypted_instance_id = EXCLUDED.encrypted_instance_id,
          encrypted_access_token = EXCLUDED.encrypted_access_token,
          updated_at = CURRENT_TIMESTAMP
    `;
    console.log('✓ WhatsApp credentials added');
    
    // Add Tamil bill template
    const billTemplateTamil = `🐟 *KMM FISH TRADERS* 🐟
🧾 *பில் உறுதிப்படுத்தல்*

👤 அன்புள்ள *{{customer_name}}*,

📋 *பில் எண்:* {{bill_no}}
📅 *தேதி:* {{date}}

🛒 *வாங்கிய பொருட்கள்:*
{{items}}

💰 *மொத்தம்:* ₹{{total}}
💸 *முந்தைய பாக்கி:* ₹{{previous_balance}}
💸 *தர வேண்டிய பாக்கி தொகை:* ₹{{new_balance}}

✅ மீன் வாங்கியதற்கு நன்றி!

📞 *தொடர்பு:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`;

    await db`
      INSERT INTO whatsapp_templates (name, language, template)
      VALUES ('bill_confirmation', 'tamil', ${billTemplateTamil})
      ON CONFLICT (name, language) DO UPDATE SET template = EXCLUDED.template
    `;
    console.log('✓ Bill template (Tamil) added');
    
    // Add collection template
    const collectionTemplateTamil = `🐟 *KMM FISH TRADERS* 🐟
🧾 *பணம் செலுத்துதல் ரசீது*

👤 அன்புள்ள *{{customer_name}}*,

💰 *பெறப்பட்ட தொகை:* ₹{{amount}}
💳 *பணம் செலுத்தும் முறை:* {{payment_type}}
🧾 *ரசீது எண்:* {{receipt_no}}
📅 *தேதி:* {{date}}
💸 *தர வேண்டிய பாக்கி தொகை:* ₹{{remaining_balance}}

✅ பணம் வெற்றிகரமாக பெறப்பட்டது. நன்றி!

📞 *தொடர்பு:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`;

    await db`
      INSERT INTO whatsapp_templates (name, language, template)
      VALUES ('collection_confirmation', 'tamil', ${collectionTemplateTamil})
      ON CONFLICT (name, language) DO UPDATE SET template = EXCLUDED.template
    `;
    console.log('✓ Collection template (Tamil) added');
    
    console.log('\n✅ WhatsApp development setup complete!');
    console.log('   Instance ID: 691C93EA3B9BB');
    console.log('   Access Token: 691c9337d1fec (encrypted in database)');
    
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    await db.end();
  }
}

setupWhatsApp();
