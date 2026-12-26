/// <reference path="../types/speech.d.ts" />
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Mic, MicOff, Volume2, VolumeX, ShoppingCart, Trash2, Plus, Minus } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Product, Customer, Party } from "@shared/schema";

interface VoiceCommand {
  type: "add_product" | "remove_product" | "set_quantity" | "set_customer" | "checkout" | "clear_cart" | "help";
  data?: any;
}

interface CartItem {
  productId: number;
  product: Product;
  quantity: number;
  price: number;
  total: number;
  voucherId?: number; // Track which voucher this item comes from
}

export function VoicePOS() {
  const { language, t } = useLanguage();
  const { toast } = useToast();
  
  // State
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);
  
  // Refs
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  // Data queries
  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: purchaseVouchers = [] } = useQuery<any[]>({
    queryKey: ["/api/purchase-vouchers"],
    staleTime: 0, // Always fetch fresh data
    refetchOnWindowFocus: true, // Refresh when window gains focus
  });

  // Get available voucher-product combinations (each voucher is treated as separate inventory)
  const getAvailableVoucherProducts = () => {
    if (!selectedParty) return [];
    
    // Only include ACTIVE vouchers - when a voucher is closed, its products become unavailable
    return purchaseVouchers
      .filter((v: any) => v.partyId === selectedParty.id && v.isActive === true)
      .map((voucher: any) => {
        const product = products.find(p => p.id === voucher.productId);
        return product ? { product, voucher, key: `${voucher.id}-${product.id}` } : null;
      })
      .filter(item => item !== null);
  };

  // Get available parties/suppliers that have ACTIVE vouchers only
  const getAvailableParties = () => {
    const partiesWithActiveVouchers = Array.from(new Set(
      purchaseVouchers
        .filter((v: any) => v.isActive === true)
        .map((v: any) => v.partyId)
    ));
    return parties.filter(party => partiesWithActiveVouchers.includes(party.id));
  };

  // Get available products from active purchase vouchers only
  const getAvailableProducts = () => {
    const voucherProducts = getAvailableVoucherProducts();
    // Return unique products (but we'll track voucher internally)
    return voucherProducts
      .reduce<any[]>((unique, item) => {
        if (!unique.find(u => u.id === item.product.id)) {
          unique.push(item.product);
        }
        return unique;
      }, []);
  };

  // Initialize speech recognition
  useEffect(() => {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = language === "ta" ? "ta-IN" : "en-US";
      recognition.maxAlternatives = 1;

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let finalTranscript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          }
        }
        if (finalTranscript) {
          setTranscript(finalTranscript);
          processVoiceCommand(finalTranscript);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);
        speak(t("Voice recognition error. Please try again.", "குரல் அடையாளம் பிழை. மீண்டும் முயற்சிக்கவும்."));
      };

      recognition.onend = () => {
        setIsListening(false);
        // Don't auto-restart, let user control it manually
      };
    } else {
      toast({
        title: t("Voice not supported", "குரல் ஆதரவு இல்லை"),
        description: t("Your browser doesn't support voice recognition", "உங்கள் உலாவி குரல் அடையாளத்தை ஆதரிக்கவில்லை"),
        variant: "destructive",
      });
    }

    // Initialize speech synthesis
    synthRef.current = window.speechSynthesis;

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, [language]);

  const speak = (text: string) => {
    if (synthRef.current && !isSpeaking) {
      setIsSpeaking(true);
      synthRef.current.cancel(); // Clear any pending speech
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === "ta" ? "ta-IN" : "en-US";
      utterance.rate = 0.8;
      utterance.pitch = 1;
      utterance.volume = 1;
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      synthRef.current.speak(utterance);
    }
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      speak(t("Stopped listening", "கேட்பதை நிறுத்தியது"));
    } else {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.start();
          setIsListening(true);
          speak(t("Listening for your command", "உங்கள் கட்டளைக்காக கேட்கிறேன்"));
        } catch (error) {
          console.error("Failed to start recognition:", error);
          setIsListening(false);
          toast({
            title: t("Voice Error", "குரல் பிழை"),
            description: t("Could not start voice recognition. Please try again.", "குரல் அடையாளத்தைத் தொடங்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்."),
            variant: "destructive",
          });
        }
      } else {
        toast({
          title: t("Voice not available", "குரல் கிடைக்கவில்லை"),
          description: t("Voice recognition is not supported in your browser", "உங்கள் உலாவியில் குரல் அடையாளம் ஆதரிக்கப்படவில்லை"),
          variant: "destructive",
        });
      }
    }
  };

  const processVoiceCommand = (command: string) => {
    const lowerCommand = command.toLowerCase();
    
    // Tamil and English command patterns
    const patterns = {
      addProduct: [
        /add (\w+)/i,
        /(\w+) add/i,
        /(சேர்|கூട்டு) (\w+)/i,
        /(\w+) (சேர்|கூட்டு)/i
      ],
      setQuantity: [
        /(\d+) (\w+)/i,
        /(\w+) (\d+)/i,
        /(\d+) (கிலோ|kg) (\w+)/i
      ],
      setCustomer: [
        /customer (\w+)/i,
        /(வாடிக்கையாளர்|customer) (\w+)/i
      ],
      checkout: [
        /checkout/i,
        /bill/i,
        /complete/i,
        /(பில்|முடி|checkout)/i
      ],
      clear: [
        /clear/i,
        /reset/i,
        /(அழி|clear|reset)/i
      ],
      help: [
        /help/i,
        /(உதவி|help)/i
      ]
    };

    // Process add product commands
    for (const pattern of patterns.addProduct) {
      const match = lowerCommand.match(pattern);
      if (match) {
        const productName = match[1] || match[2];
        addProductByName(productName);
        return;
      }
    }

    // Process quantity commands
    for (const pattern of patterns.setQuantity) {
      const match = lowerCommand.match(pattern);
      if (match) {
        const quantity = parseInt(match[1]);
        const productName = match[2] || match[4];
        if (!isNaN(quantity) && productName) {
          setProductQuantity(productName, quantity);
          return;
        }
      }
    }

    // Process customer commands
    for (const pattern of patterns.setCustomer) {
      const match = lowerCommand.match(pattern);
      if (match) {
        const customerName = match[1] || match[2];
        setCustomerByName(customerName);
        return;
      }
    }

    // Process checkout
    if (patterns.checkout.some(pattern => pattern.test(lowerCommand))) {
      handleCheckout();
      return;
    }

    // Process clear
    if (patterns.clear.some(pattern => pattern.test(lowerCommand))) {
      clearCart();
      return;
    }

    // Process help
    if (patterns.help.some(pattern => pattern.test(lowerCommand))) {
      showHelp();
      return;
    }

    // If no command matched
    speak(t("Command not recognized. Say 'help' for available commands.", "கட்டளை புரியவில்லை. கிடைக்கும் கட்டளைகளுக்கு 'உதவி' என்று சொல்லுங்கள்."));
  };

  const addProductByName = (productName: string) => {
    // Use available products from active vouchers if party is selected
    const availableProducts = selectedParty ? getAvailableProducts() : products;
    
    const product = availableProducts.find(p => 
      p.englishName.toLowerCase().includes(productName.toLowerCase()) ||
      p.tamilName.toLowerCase().includes(productName.toLowerCase())
    );

    if (product) {
      addProductToCart(product);
      speak(t(`Added ${product.englishName} to cart`, `${product.tamilName} வண்டியில் சேர்க்கப்பட்டது`));
    } else {
      speak(t(`Product ${productName} not found or not available from selected supplier`, `${productName} தயாரிப்பு கிடைக்கவில்லை அல்லது தேர்ந்தெடுக்கப்பட்ட விநியோகஸ்தரிடமிருந்து கிடைக்கவில்லை`));
    }
  };

  const addProductToCart = (product: Product) => {
    setCart(prev => {
      const existingItem = prev.find(item => item.productId === product.id);
      if (existingItem) {
        return prev.map(item =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1, total: (item.quantity + 1) * item.price }
            : item
        );
      } else {
        const price = parseFloat(product.price);
        return [...prev, {
          productId: product.id,
          product,
          quantity: 1,
          price,
          total: price
        }];
      }
    });
  };

  const setProductQuantity = (productName: string, quantity: number) => {
    const product = products.find(p => 
      p.englishName.toLowerCase().includes(productName.toLowerCase()) ||
      p.tamilName.toLowerCase().includes(productName.toLowerCase())
    );

    if (product) {
      setCart(prev => {
        const existingItem = prev.find(item => item.productId === product.id);
        if (existingItem) {
          return prev.map(item =>
            item.productId === product.id
              ? { ...item, quantity, total: quantity * item.price }
              : item
          );
        } else {
          const price = parseFloat(product.price);
          return [...prev, {
            productId: product.id,
            product,
            quantity,
            price,
            total: quantity * price
          }];
        }
      });
      speak(t(`Set ${product.englishName} quantity to ${quantity}`, `${product.tamilName} அளவு ${quantity} ஆக அமைக்கப்பட்டது`));
    } else {
      speak(t(`Product ${productName} not found`, `${productName} தயாரிப்பு கிடைக்கவில்லை`));
    }
  };

  const setCustomerByName = (customerName: string) => {
    const customer = customers.find(c => 
      c.name.toLowerCase().includes(customerName.toLowerCase())
    );

    if (customer) {
      setSelectedCustomer(customer);
      speak(t(`Selected customer ${customer.name}`, `வாடிக்கையாளர் ${customer.name} தேர்ந்தெடுக்கப்பட்டார்`));
    } else {
      speak(t(`Customer ${customerName} not found`, `${customerName} வாடிக்கையாளர் கிடைக்கவில்லை`));
    }
  };

  const clearCart = () => {
    setCart([]);
    setSelectedCustomer(null);
    setSelectedParty(null);
    speak(t("Cart cleared", "வண்டி காலியாக்கப்பட்டது"));
  };

  const showHelp = () => {
    const helpText = language === "ta" 
      ? "கிடைக்கும் கட்டளைகள்: தயாரிப்பு சேர், அளவு அமை, வாடிக்கையாளர் தேர், பில், அழி, உதவி"
      : "Available commands: add product, set quantity, select customer, checkout, clear, help";
    speak(helpText);
  };

  const handleCheckout = () => {
    if (cart.length === 0) {
      speak(t("Cart is empty", "வண்டி காலியாக உள்ளது"));
      return;
    }

    if (!selectedCustomer) {
      speak(t("Please select a customer first", "முதலில் வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்"));
      return;
    }

    // For now, just show summary
    const total = cart.reduce((sum, item) => sum + item.total, 0);
    const itemCount = cart.length;
    speak(t(
      `Checkout: ${itemCount} items, total ${total} rupees for ${selectedCustomer.name}`,
      `பில்: ${itemCount} பொருட்கள், மொத்தம் ${total} ரூபாய் ${selectedCustomer.name} க்கு`
    ));
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.total, 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>{t("Voice Point of Sale", "குரல் விற்பனை")}</span>
            <div className="flex items-center space-x-2">
              <Button
                onClick={toggleListening}
                variant={isListening ? "destructive" : "default"}
                size="sm"
                className="flex items-center space-x-2"
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>{isListening ? t("Stop", "நிறுத்து") : t("Listen", "கேள்")}</span>
              </Button>
              <Button
                onClick={() => speak(t("Voice system ready", "குரல் அமைப்பு தயார்"))}
                variant="outline"
                size="sm"
                disabled={isSpeaking}
              >
                {isSpeaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* Status */}
            <div className="flex items-center space-x-4">
              <Badge variant={isListening ? "destructive" : "secondary"}>
                {isListening ? t("Listening...", "கேட்கிறது...") : t("Ready", "தயார்")}
              </Badge>
              {isSpeaking && (
                <Badge variant="outline">
                  {t("Speaking...", "பேசுகிறது...")}
                </Badge>
              )}
            </div>

            {/* Last transcript */}
            {transcript && (
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-sm">
                  <strong>{t("Last command:", "கடைசி கட்டளை:")}</strong> {transcript}
                </p>
              </div>
            )}

            {/* Voice commands help */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <h4 className="font-medium mb-2">{t("English Commands:", "ஆங்கில கட்டளைகள்:")}</h4>
                <ul className="space-y-1 text-muted-foreground">
                  <li>• "Add fish" or "Fish add"</li>
                  <li>• "5 kg fish" or "Fish 5"</li>
                  <li>• "Customer John"</li>
                  <li>• "Checkout" or "Bill"</li>
                  <li>• "Clear" or "Reset"</li>
                </ul>
              </div>
              <div>
                <h4 className="font-medium mb-2">{t("Tamil Commands:", "தமிழ் கட்டளைகள்:")}</h4>
                <ul className="space-y-1 text-muted-foreground">
                  <li>• "மீன் சேர்" அல்லது "சேர் மீன்"</li>
                  <li>• "5 கிலோ மீன்"</li>
                  <li>• "வாடிக்கையாளர் ராம்"</li>
                  <li>• "பில்" அல்லது "முடி"</li>
                  <li>• "அழி"</li>
                </ul>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Selected Customer & Party */}
      {(selectedCustomer || selectedParty) && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                {selectedCustomer && (
                  <p className="text-sm break-words" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>
                    <strong>{t("Customer:", "வாடிக்கையாளர்:")}</strong> {selectedCustomer.name}
                  </p>
                )}
                {selectedParty && (
                  <p className="text-sm break-words" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>
                    <strong>{t("Party:", "கட்சி:")}</strong> {selectedParty.name}
                  </p>
                )}
              </div>
              <Button
                onClick={clearCart}
                variant="outline"
                size="sm"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                {t("Clear", "அழி")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Shopping Cart */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <ShoppingCart className="h-5 w-5" />
              <span>{t("Cart", "வண்டி")} ({cart.length})</span>
            </div>
            <div className="text-lg font-bold">
              ₹{cartTotal.toFixed(2)}
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {cart.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              {t("Cart is empty. Use voice commands to add products.", "வண்டி காலியாக உள்ளது. பொருட்களைச் சேர்க்க குரல் கட்டளைகளைப் பயன்படுத்தவும்.")}
            </p>
          ) : (
            <div className="space-y-3">
              {cart.map((item) => (
                <div key={item.productId} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex-1">
                    <h4 className="font-medium">
                      {language === "ta" ? item.product.tamilName : item.product.englishName}
                    </h4>
                    <p className="text-sm text-muted-foreground">
                      ₹{item.price} × {item.quantity}
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Button
                      onClick={() => {
                        setCart(prev => prev.map(cartItem =>
                          cartItem.productId === item.productId && cartItem.quantity > 1
                            ? { ...cartItem, quantity: cartItem.quantity - 1, total: (cartItem.quantity - 1) * cartItem.price }
                            : cartItem
                        ));
                      }}
                      variant="outline"
                      size="sm"
                      disabled={item.quantity <= 1}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-8 text-center">{item.quantity}</span>
                    <Button
                      onClick={() => {
                        setCart(prev => prev.map(cartItem =>
                          cartItem.productId === item.productId
                            ? { ...cartItem, quantity: cartItem.quantity + 1, total: (cartItem.quantity + 1) * cartItem.price }
                            : cartItem
                        ));
                      }}
                      variant="outline"
                      size="sm"
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                    <div className="text-right min-w-[80px]">
                      <p className="font-medium">₹{item.total.toFixed(2)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick Actions */}
      <div className="flex justify-center space-x-4">
        <Button
          onClick={() => speak(t("Say 'help' to hear available commands", "கிடைக்கும் கட்டளைகளைக் கேட்க 'உதவி' என்று சொல்லுங்கள்"))}
          variant="outline"
        >
          {t("Voice Help", "குரல் உதவி")}
        </Button>
        <Button
          onClick={handleCheckout}
          disabled={cart.length === 0 || !selectedCustomer}
          className="bg-green-600 hover:bg-green-700"
        >
          {t("Checkout", "பில்")}
        </Button>
      </div>
    </div>
  );
}