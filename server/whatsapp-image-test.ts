// Test file for image-based WhatsApp notifications
import { billImageService } from './bill-image-service';
import { mtechWhatsAppService } from './mtech-whatsapp-service';

// Test data
const testBillData = {
  customer: {
    id: 1,
    name: "Test Customer",
    mobile: "917010923391", // Test number
    currentBalance: "500.00"
  } as any,
  billItems: [
    {
      product: { tamilName: "சங்கரா", englishName: "Sankara" },
      quantity: 2.5,
      price: 150.00,
      total: 375.00
    },
    {
      product: { tamilName: "நெத்திலி", englishName: "Nethili" },
      quantity: 1.0,
      price: 120.00,
      total: 120.00
    }
  ],
  total: 495.00,
  billNo: "TEST-001",
  date: new Date().toLocaleDateString(),
  previousBalance: 500.00,
  currentBalance: 995.00
};

export async function testImageBasedWhatsApp() {
  try {
    console.log('Testing image-based WhatsApp notification...');
    
    // Generate bill image
    const imageUrl = await billImageService.generateBillImage(testBillData);
    console.log('Bill image generated:', imageUrl);
    
    // Send WhatsApp notification with image
    const result = await mtechWhatsAppService.sendBillConfirmationWithImage(
      testBillData.customer,
      imageUrl,
      testBillData.billNo,
      testBillData.total,
      'english'
    );
    
    console.log('WhatsApp notification result:', result);
    return result;
  } catch (error) {
    console.error('Test failed:', error);
    return false;
  }
}

// Only run if called directly
if (require.main === module) {
  testImageBasedWhatsApp().then(result => {
    console.log('Test completed with result:', result);
    process.exit(result ? 0 : 1);
  });
}