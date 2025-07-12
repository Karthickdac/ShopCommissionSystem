import type { Express } from "express";
import { createServer, type Server } from "http";
import { setupAuth } from "./auth";
import { storage } from "./storage";
import { whatsappService } from "./whatsapp-service";
import { 
  insertPlaceSchema, insertPartySchema, insertCustomerSchema,
  insertProductSchema, insertPurchaseSchema, insertSaleSchema,
  insertCollectionSchema
} from "@shared/schema";

export async function registerRoutes(app: Express): Promise<Server> {
  setupAuth(app);

  // Places routes
  app.get("/api/places", async (req, res) => {
    try {
      const places = await storage.getAllPlaces();
      res.json(places);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch places" });
    }
  });

  app.post("/api/places", async (req, res) => {
    try {
      const place = insertPlaceSchema.parse(req.body);
      const newPlace = await storage.createPlace(place);
      res.status(201).json(newPlace);
    } catch (error) {
      res.status(400).json({ message: "Invalid place data" });
    }
  });

  app.put("/api/places/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPlaceSchema.partial().parse(req.body);
      const updatedPlace = await storage.updatePlace(id, updates);
      if (!updatedPlace) {
        return res.status(404).json({ message: "Place not found" });
      }
      res.json(updatedPlace);
    } catch (error) {
      res.status(400).json({ message: "Invalid place data" });
    }
  });

  app.delete("/api/places/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const deleted = await storage.deletePlace(id);
      if (!deleted) {
        return res.status(404).json({ message: "Place not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete place" });
    }
  });

  // Parties routes
  app.get("/api/parties", async (req, res) => {
    try {
      const parties = await storage.getAllParties();
      res.json(parties);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch parties" });
    }
  });

  app.post("/api/parties", async (req, res) => {
    try {
      const party = insertPartySchema.parse(req.body);
      const newParty = await storage.createParty(party);
      res.status(201).json(newParty);
    } catch (error) {
      res.status(400).json({ message: "Invalid party data" });
    }
  });

  app.put("/api/parties/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPartySchema.partial().parse(req.body);
      const updatedParty = await storage.updateParty(id, updates);
      if (!updatedParty) {
        return res.status(404).json({ message: "Party not found" });
      }
      res.json(updatedParty);
    } catch (error) {
      res.status(400).json({ message: "Invalid party data" });
    }
  });

  app.delete("/api/parties/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const deleted = await storage.deleteParty(id);
      if (!deleted) {
        return res.status(404).json({ message: "Party not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete party" });
    }
  });

  // Customers routes
  app.get("/api/customers", async (req, res) => {
    try {
      const { placeId } = req.query;
      if (placeId) {
        const customers = await storage.getCustomersByPlace(parseInt(placeId as string));
        res.json(customers);
      } else {
        const customers = await storage.getAllCustomers();
        res.json(customers);
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch customers" });
    }
  });

  app.post("/api/customers", async (req, res) => {
    try {
      const customer = insertCustomerSchema.parse(req.body);
      const newCustomer = await storage.createCustomer(customer);
      res.status(201).json(newCustomer);
    } catch (error) {
      res.status(400).json({ message: "Invalid customer data" });
    }
  });

  app.put("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertCustomerSchema.partial().parse(req.body);
      const updatedCustomer = await storage.updateCustomer(id, updates);
      if (!updatedCustomer) {
        return res.status(404).json({ message: "Customer not found" });
      }
      res.json(updatedCustomer);
    } catch (error) {
      res.status(400).json({ message: "Invalid customer data" });
    }
  });

  app.delete("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const deleted = await storage.deleteCustomer(id);
      if (!deleted) {
        return res.status(404).json({ message: "Customer not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete customer" });
    }
  });

  // Products routes
  app.get("/api/products", async (req, res) => {
    try {
      const products = await storage.getAllProducts();
      res.json(products);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch products" });
    }
  });

  app.post("/api/products", async (req, res) => {
    try {
      const product = insertProductSchema.parse(req.body);
      const newProduct = await storage.createProduct(product);
      res.status(201).json(newProduct);
    } catch (error) {
      res.status(400).json({ message: "Invalid product data" });
    }
  });

  app.put("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertProductSchema.partial().parse(req.body);
      const updatedProduct = await storage.updateProduct(id, updates);
      if (!updatedProduct) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.json(updatedProduct);
    } catch (error) {
      res.status(400).json({ message: "Invalid product data" });
    }
  });

  app.delete("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const deleted = await storage.deleteProduct(id);
      if (!deleted) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete product" });
    }
  });

  // Purchases routes
  app.get("/api/purchases", async (req, res) => {
    try {
      const purchases = await storage.getAllPurchases();
      res.json(purchases);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch purchases" });
    }
  });

  app.post("/api/purchases", async (req, res) => {
    try {
      // Parse and validate the purchase data
      const purchaseData = {
        ...req.body,
        purchaseDate: new Date(req.body.purchaseDate),
        partyId: parseInt(req.body.partyId),
        productId: parseInt(req.body.productId),
        quantity: req.body.quantity.toString(),
        price: req.body.price.toString(),
        total: req.body.total.toString(),
      };
      
      const purchase = insertPurchaseSchema.parse(purchaseData);
      const newPurchase = await storage.createPurchase(purchase);
      
      res.status(201).json(newPurchase);
    } catch (error) {
      console.error("Purchase creation error:", error);
      res.status(400).json({ 
        message: "Invalid purchase data", 
        details: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Sales routes
  app.get("/api/sales", async (req, res) => {
    try {
      const sales = await storage.getAllSales();
      res.json(sales);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch sales" });
    }
  });

  app.post("/api/sales", async (req, res) => {
    try {
      // Generate bill number before creating sale
      const billNo = await storage.generateBillNo();
      
      if (!billNo) {
        throw new Error("Failed to generate bill number");
      }
      
      // Parse and validate the sale data
      const saleData = {
        billNo,
        customerId: parseInt(req.body.customerId),
        partyId: parseInt(req.body.partyId),
        productId: parseInt(req.body.productId),
        quantity: req.body.quantity.toString(),
        price: req.body.price.toString(),
        total: req.body.total.toString(),
        saleDate: new Date(req.body.saleDate),
        paid: req.body.paid || false,
      };
      
      const sale = insertSaleSchema.parse(saleData);
      const newSale = await storage.createSale(sale);
      
      res.status(201).json(newSale);
    } catch (error) {
      console.error("Sale creation error:", error);
      res.status(400).json({ 
        message: "Invalid sale data", 
        details: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Send WhatsApp bill confirmation
  app.post("/api/sales/whatsapp-confirmation", async (req, res) => {
    try {
      const { customer, billItems, total, billNo, language } = req.body;
      
      if (!customer || !billItems || !total || !billNo) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const success = await whatsappService.sendBillConfirmation(
        customer,
        billItems,
        total,
        billNo,
        language || 'english'
      );

      res.json({ success, message: success ? "WhatsApp message sent" : "Failed to send WhatsApp message" });
    } catch (error) {
      console.error("WhatsApp confirmation error:", error);
      res.status(500).json({ error: "Failed to send WhatsApp confirmation" });
    }
  });

  // Collections routes
  app.get("/api/collections", async (req, res) => {
    try {
      const collections = await storage.getAllCollections();
      res.json(collections);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch collections" });
    }
  });

  app.post("/api/collections", async (req, res) => {
    try {
      const collectionData = {
        customerId: parseInt(req.body.customerId),
        amount: req.body.amount.toString(),
        collectionDate: new Date(req.body.collectionDate),
        notes: req.body.notes || null,
      };
      
      const collection = insertCollectionSchema.parse(collectionData);
      const newCollection = await storage.createCollection(collection);
      res.status(201).json(newCollection);
    } catch (error) {
      console.error("Collection creation error:", error);
      res.status(400).json({ 
        message: "Invalid collection data",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // Send WhatsApp collection confirmation
  app.post("/api/collections/whatsapp-confirmation", async (req, res) => {
    try {
      const { customer, collectionAmount, remainingBalance, language } = req.body;
      
      if (!customer || !collectionAmount) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const success = await whatsappService.sendCollectionConfirmation(
        customer,
        parseFloat(collectionAmount),
        parseFloat(remainingBalance || 0),
        language || 'english'
      );

      res.json({ success, message: success ? "WhatsApp message sent" : "Failed to send WhatsApp message" });
    } catch (error) {
      console.error("WhatsApp collection confirmation error:", error);
      res.status(500).json({ error: "Failed to send WhatsApp confirmation" });
    }
  });

  // Send WhatsApp payment reminder
  app.post("/api/customers/payment-reminder", async (req, res) => {
    try {
      const { customerId, language } = req.body;
      
      if (!customerId) {
        return res.status(400).json({ error: "Customer ID is required" });
      }

      const customer = await storage.getCustomer(parseInt(customerId));
      if (!customer) {
        return res.status(404).json({ error: "Customer not found" });
      }

      const success = await whatsappService.sendPaymentReminder(
        customer,
        parseFloat(customer.outstandingBalance),
        language || 'english'
      );

      res.json({ success, message: success ? "Payment reminder sent" : "Failed to send payment reminder" });
    } catch (error) {
      console.error("WhatsApp payment reminder error:", error);
      res.status(500).json({ error: "Failed to send payment reminder" });
    }
  });

  // Reports routes
  app.get("/api/reports/sales", async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      if (startDate && endDate) {
        const sales = await storage.getSalesByDateRange(
          new Date(startDate as string),
          new Date(endDate as string)
        );
        res.json(sales);
      } else {
        const sales = await storage.getAllSales();
        res.json(sales);
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to generate sales report" });
    }
  });

  app.get("/api/reports/collections", async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      if (startDate && endDate) {
        const collections = await storage.getCollectionsByDateRange(
          new Date(startDate as string),
          new Date(endDate as string)
        );
        res.json(collections);
      } else {
        const collections = await storage.getAllCollections();
        res.json(collections);
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to generate collections report" });
    }
  });

  // WhatsApp notification endpoint
  app.post("/api/whatsapp/send", async (req, res) => {
    try {
      const { to, message } = req.body;
      
      // Mock WhatsApp integration - replace with actual Twilio implementation
      console.log(`Sending WhatsApp to ${to}: ${message}`);
      
      // In production, use Twilio API:
      // const twilioClient = require('twilio')(accountSid, authToken);
      // await twilioClient.messages.create({
      //   from: 'whatsapp:+14155238886',
      //   to: `whatsapp:${to}`,
      //   body: message
      // });
      
      res.json({ success: true, message: "WhatsApp notification sent" });
    } catch (error) {
      res.status(500).json({ message: "Failed to send WhatsApp notification" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
