import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Banknote, Calendar, FileText, MessageCircle, Search, ChevronDown } from "lucide-react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { insertCollectionSchema, type Customer, type Collection, type Place } from "@shared/schema";

export function CollectionSection() {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { toast } = useToast();
  
  // Get edit ID from URL parameters
  const urlParams = new URLSearchParams(window.location.search);
  const editId = urlParams.get('edit');
  const isEditing = !!editId;
  
  // Place and customer search states
  const [selectedPlaceId, setSelectedPlaceId] = useState<number | null>(null);
  const [customerSearchTerm, setCustomerSearchTerm] = useState("");
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const customerDropdownRef = useRef<HTMLDivElement>(null);

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  // Fetch specific collection data when editing
  const { data: editingCollection } = useQuery<Collection>({
    queryKey: ["/api/collections", editId],
    enabled: isEditing && !!editId,
  });

  // Refetch customers when entering edit mode to ensure fresh balance data
  useEffect(() => {
    if (isEditing && editId) {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
    }
  }, [isEditing, editId, queryClient]);

  const form = useForm({
    resolver: zodResolver(insertCollectionSchema),
    defaultValues: {
      placeId: undefined,
      customerId: 0,
      amount: "",
      paymentType: "cash",
      collectionDate: new Date().toISOString().split('T')[0],
      notes: "",
    },
    mode: "onChange",
  });

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(event.target as Node)) {
        setShowCustomerDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Update form when place is selected (but not during editing)
  useEffect(() => {
    if (selectedPlaceId && !isEditing) {
      form.setValue("placeId", selectedPlaceId);
      // Clear customer selection when place changes
      setSelectedCustomerId(null);
      setCustomerSearchTerm("");
      form.setValue("customerId", 0);
    } else if (selectedPlaceId && isEditing) {
      // During editing, just update the place without clearing customer
      form.setValue("placeId", selectedPlaceId);
    }
  }, [selectedPlaceId, form, isEditing]);

  // Update form when customer is selected
  useEffect(() => {
    if (selectedCustomerId) {
      form.setValue("customerId", selectedCustomerId);
    }
  }, [selectedCustomerId, form]);

  // Populate form when editing - ensure we don't depend on customer array updates
  useEffect(() => {
    if (isEditing && editingCollection && customers.length > 0) {
      console.log('Populating form with:', editingCollection);
      
      // Set customer data
      const customer = customers.find(c => c.id === editingCollection.customerId);
      console.log('Found customer for editing:', customer);
      
      if (customer) {
        // Set place first to avoid conflicts
        const placeToSet = editingCollection.placeId || customer?.placeId;
        if (placeToSet) {
          setSelectedPlaceId(placeToSet);
        }
        
        // Set customer selection
        setSelectedCustomerId(customer.id);
        // Use proper customer display name
        const customerDisplayName = customer.name || customer.englishName || 'Unknown Customer';
        setCustomerSearchTerm(customerDisplayName);
        console.log('Set customer display name to:', customerDisplayName);
      }
      
      // Format date for form input
      const collectionDate = new Date(editingCollection.collectionDate);
      const formattedDate = collectionDate.toISOString().split('T')[0];
      
      // Reset form with all values at once - add longer delay to ensure state updates
      setTimeout(() => {
        const formData = {
          placeId: editingCollection.placeId || customer?.placeId,
          customerId: editingCollection.customerId,
          amount: editingCollection.amount.toString(),
          paymentType: editingCollection.paymentType || "cash",
          collectionDate: formattedDate,
          notes: editingCollection.notes || ''
        };
        
        console.log('Setting form data:', formData);
        form.reset(formData);
        
        // Force update individual fields to ensure they're set
        Object.entries(formData).forEach(([key, value]) => {
          if (value !== undefined && value !== null) {
            form.setValue(key as any, value);
          }
        });
        
        console.log('Final form values:', form.getValues());
      }, 300);
    }
  }, [isEditing, editingCollection, customers.length > 0]);

  // Reset form when switching from edit to create mode
  useEffect(() => {
    if (!isEditing) {
      setSelectedCustomerId(null);
      setCustomerSearchTerm("");
      setSelectedPlaceId(null);
      form.reset({
        placeId: undefined,
        customerId: 0,
        amount: "",
        paymentType: "cash",
        collectionDate: new Date().toISOString().split('T')[0],
        notes: "",
      });
    }
  }, [isEditing, form]);

  const createCollectionMutation = useMutation({
    mutationFn: async (data: any) => {
      try {
        console.log("Making API request with data:", data);
        console.log("User authentication status:", user);
        const method = isEditing ? "PATCH" : "POST";
        const url = isEditing ? `/api/collections/${editId}` : "/api/collections";
        console.log("Request URL:", url);
        console.log("Request method:", method);
        
        const response = await apiRequest(method, url, data);
        console.log("API response status:", response.status);
        console.log("API response:", response);
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error("API error response:", errorText);
          throw new Error(`API request failed: ${response.status} ${errorText}`);
        }
        
        return response.json();
      } catch (error) {
        console.error("API request failed:", error);
        throw error;
      }
    },
    onSuccess: (data, variables) => {
      toast({
        title: t("Success", "வெற்றி"),
        description: isEditing ? t("Collection updated successfully", "வசூல் வெற்றிகரமாக புதுப்பிக்கப்பட்டது") : t("Collection recorded successfully", "வசூல் வெற்றிகரமாக பதிவு செய்யப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/collections"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      
      // Send WhatsApp confirmation if customer has mobile number
      const customer = customers.find(c => c.id === variables.customerId);
      if (customer && customer.mobile) {
        sendCollectionWhatsAppMutation.mutate({
          customer,
          collectionAmount: variables.amount,
          remainingBalance: customer.currentBalance ? parseFloat(customer.currentBalance) - parseFloat(variables.amount) : 0
        });
      }
      
      // Reset form and search state
      form.reset();
      setSelectedCustomerId(null);
      setCustomerSearchTerm("");
      setShowCustomerDropdown(false);
      
      // If editing, redirect back to collections page
      if (isEditing) {
        window.location.href = '/collections';
      }
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const sendCollectionWhatsAppMutation = useMutation({
    mutationFn: async ({ customer, collectionAmount, remainingBalance }: {
      customer: Customer;
      collectionAmount: string;
      remainingBalance: number;
    }) => {
      const response = await fetch("/api/collections/whatsapp-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer,
          collectionAmount,
          remainingBalance,
          language
        }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to send WhatsApp confirmation");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: language === 'tamil' ? "WhatsApp செய்தி அனுப்பப்பட்டது!" : "WhatsApp message sent!",
        description: language === 'tamil' ? "வசூல் உறுதிப்படுத்தல் வாடிக்கையாளருக்கு அனுப்பப்பட்டது" : "Collection confirmation sent to customer",
      });
    },
    onError: (error: Error) => {
      console.error("WhatsApp collection confirmation failed:", error);
      // Don't show error toast for WhatsApp failure - it's optional
    },
  });

  const onSubmit = (data: any) => {
    console.log("Form onSubmit called with data:", data);
    console.log("Form errors:", form.formState.errors);
    console.log("Selected customer ID:", selectedCustomerId);
    console.log("User:", user);
    console.log("Is editing:", isEditing);
    
    // Use selectedCustomerId if available, otherwise use form data
    const customerId = selectedCustomerId || data.customerId;
    if (!customerId || customerId === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a customer", "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }

    // Validate required fields
    if (!data.amount || parseFloat(data.amount) <= 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please enter a valid amount", "செல்லுபடியாகும் தொகையை உள்ளிடவும்"),
        variant: "destructive",
      });
      return;
    }

    if (!data.collectionDate) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a collection date", "வசூல் தேதியைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }
    
    // Log form validation
    const validationData = { 
      ...data, 
      customerId,
      shopId: user?.shopId || 1,
      amount: parseFloat(data.amount).toString(),
      placeId: data.placeId ? parseInt(data.placeId) : null
    };
    
    console.log("Validation data:", validationData);
    
    const validationResult = insertCollectionSchema.safeParse(validationData);
    if (!validationResult.success) {
      console.error("Form validation failed:", validationResult.error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Form validation failed", "படிவ சரிபார்ப்பு தோல்வியுற்றது"),
        variant: "destructive",
      });
      return;
    }
    
    console.log("Submitting collection data:", validationData);
    
    // Check if mutation is already pending to prevent double submission
    if (createCollectionMutation.isPending) {
      console.log("Mutation already pending, skipping submission");
      return;
    }
    
    createCollectionMutation.mutate(validationData);
  };

  const getCustomerDisplayName = (customer: Customer) => {
    if (customer.placeId) {
      const place = places.find(p => p.id === customer.placeId);
      const placeName = place ? place.tamilName || place.englishName : '';
      return placeName ? `${placeName} - ${customer.name || customer.englishName}` : customer.name || customer.englishName;
    }
    return customer.name || customer.englishName;
  };

  // Get customers filtered by selected place
  const getCustomersForSelectedPlace = () => {
    if (!selectedPlaceId) return [];
    
    return customers.filter(customer => customer.placeId === selectedPlaceId)
      .sort((a, b) => {
        const customerNameA = a.name || a.englishName || '';
        const customerNameB = b.name || b.englishName || '';
        return customerNameA.localeCompare(customerNameB);
      });
  };

  // Filter customers based on search term within selected place
  const getSortedCustomers = () => {
    if (!customerSearchTerm) return getCustomersForSelectedPlace();
    
    const searchTermLower = customerSearchTerm.toLowerCase();
    
    return getCustomersForSelectedPlace().filter(customer => {
      // Search by customer name (Tamil and English)
      const customerName = (customer.name || "").toLowerCase();
      const englishName = (customer.englishName || "").toLowerCase();
      return customerName.includes(searchTermLower) || englishName.includes(searchTermLower);
    });
  };

  // Handle customer search and selection
  const handleCustomerSearch = (value: string) => {
    setCustomerSearchTerm(value);
    if (selectedPlaceId) {
      setShowCustomerDropdown(value.length > 0 || getCustomersForSelectedPlace().length > 0);
    }
    if (value.length === 0) {
      setSelectedCustomerId(null);
    }
  };

  const handleCustomerSelect = (customer: Customer) => {
    setSelectedCustomerId(customer.id);
    setCustomerSearchTerm(customer.name || customer.englishName || "");
    setShowCustomerDropdown(false);
  };

  const formatDate = (date: string | Date) => {
    const d = new Date(date);
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit'
    });
  };

  // Get the currently selected customer - during editing, also check editingCollection
  const selectedCustomer = selectedCustomerId 
    ? customers.find(c => c.id === selectedCustomerId)
    : (isEditing && editingCollection ? customers.find(c => c.id === editingCollection.customerId) : undefined);
  
  // Debug logging for customer balance
  if (selectedCustomer) {
    console.log('Selected customer:', selectedCustomer);
    console.log('Customer ID:', selectedCustomer.id);
    console.log('Customer balance:', selectedCustomer.currentBalance);
    console.log('Is editing:', isEditing);
    console.log('Selected customer ID state:', selectedCustomerId);
  } else if (isEditing && editingCollection) {
    console.log('No customer found - editing collection:', editingCollection);
    console.log('Looking for customer ID:', editingCollection.customerId);
    console.log('Available customers:', customers.map(c => ({ id: c.id, name: c.name })));
  }

  const getRecentCollections = () => {
    return collections
      .sort((a, b) => new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime())
      .slice(0, 10);
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">
        {t("Union Collection", "சங்க வசூல்")}
      </h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Collection Entry */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Banknote className="h-5 w-5 text-green-600" />
              <span>{isEditing ? t("Edit Collection", "வசூல் திருத்து") : t("Record Collection", "வசூல் பதிவு")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="placeId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Place", "இடம்")}</FormLabel>
                      <Select 
                        value={field.value?.toString() || ""} 
                        onValueChange={(value) => {
                          const placeId = value ? parseInt(value) : null;
                          field.onChange(placeId);
                          setSelectedPlaceId(placeId);
                        }}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={t("Select place first", "முதலில் இடத்தைத் தேர்ந்தெடுக்கவும்")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {places.map((place) => (
                            <SelectItem key={place.id} value={place.id.toString()}>
                              {place.tamilName} ({place.englishName})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="customerId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Customer", "வாடிக்கையாளர்")}</FormLabel>
                      <div className="relative" ref={customerDropdownRef}>
                        <FormControl>
                          <div className="relative">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                            <Input
                              value={customerSearchTerm}
                              onChange={(e) => handleCustomerSearch(e.target.value)}
                              placeholder={selectedPlaceId ? t("Search customer by name...", "பெயரின் மூலம் வாடிக்கையாளரைத் தேடுங்கள்...") : t("Select place first", "முதலில் இடத்தைத் தேர்ந்தெடுக்கவும்")}
                              className="pl-10 pr-10"
                              disabled={!selectedPlaceId}
                              onFocus={() => {
                                if (selectedPlaceId) {
                                  setShowCustomerDropdown(true);
                                }
                              }}
                            />
                            <ChevronDown className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                          </div>
                        </FormControl>
                        
                        {/* Customer Dropdown */}
                        {showCustomerDropdown && selectedPlaceId && getSortedCustomers().length > 0 && (
                          <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-60 overflow-y-auto">
                            {getSortedCustomers().map((customer) => (
                              <div
                                key={customer.id}
                                className="px-4 py-2 hover:bg-gray-100 cursor-pointer border-b border-gray-100 last:border-b-0"
                                onClick={() => handleCustomerSelect(customer)}
                              >
                                <div className="font-medium text-gray-900 break-words" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>
                                  {customer.name || customer.englishName}
                                </div>
                                {customer.currentBalance && (
                                  <div className={`text-xs ${
                                    parseFloat(customer.currentBalance) < 0 ? "text-red-600" : "text-green-600"
                                  }`}>
                                    Balance: ₹{parseFloat(customer.currentBalance).toFixed(2)}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        
                        {/* No results message */}
                        {showCustomerDropdown && selectedPlaceId && customerSearchTerm && getSortedCustomers().length === 0 && (
                          <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg p-4 text-center text-gray-500">
                            {t("No customers found in this place", "இந்த இடத்தில் வாடிக்கையாளர்கள் இல்லை")}
                          </div>
                        )}
                        
                        {/* No place selected message */}
                        {!selectedPlaceId && customerSearchTerm && (
                          <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg p-4 text-center text-orange-500">
                            {t("Please select a place first", "முதலில் இடத்தைத் தேர்ந்தெடுக்கவும்")}
                          </div>
                        )}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {selectedCustomer && (
                  <div className="bg-gray-50 p-3 rounded-lg">
                    <div className="text-sm text-gray-600">
                      {t("Outstanding Balance", "மீதமுள்ள தொகை")}
                    </div>
                    <div className={`text-lg font-semibold ${
                      parseFloat(selectedCustomer.currentBalance || "0") < 0 ? "text-red-600" : "text-green-600"
                    }`}>
                      ₹{parseFloat(selectedCustomer.currentBalance || "0").toFixed(2)}
                    </div>
                  </div>
                )}

                <FormField
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Collection Amount", "வசூல் தொகை")}</FormLabel>
                      <FormControl>
                        <Input {...field} type="number" step="0.01" min="0.01" placeholder="0.00" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="paymentType"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Payment Type", "பணம் செலுத்தும் முறை")}</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={t("Select payment type", "பணம் செலுத்தும் முறையைத் தேர்ந்தெடுக்கவும்")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="cash">{t("Cash", "ரொக்கம்")}</SelectItem>
                          <SelectItem value="gpay">{t("GPay", "ஜிபே")}</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="collectionDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Collection Date", "வசூல் தேதி")}</FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          type="date" 
                          value={typeof field.value === 'string' ? field.value : new Date().toISOString().split('T')[0]}
                          onChange={(e) => field.onChange(e.target.value)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Notes", "குறிப்புகள்")}</FormLabel>
                      <FormControl>
                        <Textarea {...field} rows={3} placeholder={t("Optional notes", "விருப்பமான குறிப்புகள்")} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="space-y-2">
                  <Button 
                    type="submit"
                    className="w-full bg-green-600 hover:bg-green-700"
                    disabled={createCollectionMutation.isPending}
                  >
                    <Banknote className="h-4 w-4 mr-2" />
                    {isEditing ? t("Update Collection", "வசூல் புதுப்பிக்கவும்") : t("Record Collection", "வசூல் பதிவு செய்")}
                  </Button>
                  
                  {/* Debug buttons for testing - remove in production */}
                  <Button 
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      console.log("=== FORM DEBUG INFO ===");
                      console.log("Form data:", form.getValues());
                      console.log("Form errors:", form.formState.errors);
                      console.log("Selected customer ID:", selectedCustomerId);
                      console.log("User:", user);
                      console.log("Form valid:", form.formState.isValid);
                      
                      // Try to trigger validation
                      form.trigger().then(isValid => {
                        console.log("Manual validation result:", isValid);
                        if (isValid) {
                          const data = form.getValues();
                          onSubmit(data);
                        } else {
                          console.log("Validation failed, errors:", form.formState.errors);
                        }
                      });
                    }}
                  >
                    Debug Form & Submit
                  </Button>
                  
                  <Button 
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={async () => {
                      console.log("=== DIRECT API TEST ===");
                      
                      const testData = {
                        shopId: user?.shopId || 1,
                        customerId: 155, // Test with a known customer ID
                        placeId: 4, // Test with a known place ID
                        amount: "100.00",
                        paymentType: "cash",
                        collectionDate: new Date().toISOString().split('T')[0],
                        notes: "Direct API test"
                      };
                      
                      console.log("Testing with data:", testData);
                      
                      try {
                        const response = await fetch("/api/collections", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          credentials: "include",
                          body: JSON.stringify(testData)
                        });
                        
                        console.log("Direct API response status:", response.status);
                        const responseText = await response.text();
                        console.log("Direct API response:", responseText);
                        
                        if (response.ok) {
                          toast({
                            title: "Success",
                            description: "Direct API test successful!",
                          });
                        } else {
                          toast({
                            title: "Error",
                            description: `API test failed: ${response.status} ${responseText}`,
                            variant: "destructive",
                          });
                        }
                      } catch (error) {
                        console.error("Direct API test error:", error);
                        toast({
                          title: "Error",
                          description: `Direct API test failed: ${error}`,
                          variant: "destructive",
                        });
                      }
                    }}
                  >
                    Direct API Test
                  </Button>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>

        {/* Recent Collections */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <FileText className="h-5 w-5 text-blue-600" />
              <span>{t("Recent Collections", "சமீபத்திய வசூல்கள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {getRecentCollections().length === 0 ? (
                <div className="text-center text-gray-500 py-8">
                  <Banknote className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>{t("No collections recorded yet", "இன்னும் வசூல்கள் பதிவு செய்யப்படவில்லை")}</p>
                </div>
              ) : (
                getRecentCollections().map((collection) => {
                  const customer = customers.find(c => c.id === collection.customerId);
                  return (
                    <div key={collection.id} className="bg-white p-3 rounded border border-gray-200 hover:shadow-sm transition-shadow">
                      <div className="flex justify-between items-start">
                        <div className="flex-1">
                          <div className="font-medium text-sm">
                            {customer ? getCustomerDisplayName(customer) : t("Unknown Customer", "அறியப்படாத வாடிக்கையாளர்")}
                          </div>
                          {collection.notes && (
                            <div className="text-xs text-gray-500 mt-1">
                              {collection.notes}
                            </div>
                          )}
                        </div>
                        <div className="text-right ml-3">
                          <div className="font-medium text-green-600">
                            ₹{parseFloat(collection.amount).toFixed(2)}
                          </div>
                          <div className="text-xs text-gray-600 flex items-center">
                            <Calendar className="h-3 w-3 mr-1" />
                            {formatDate(collection.collectionDate)}
                          </div>
                          {collection.paymentType && (
                            <div className={`text-xs px-2 py-1 rounded mt-1 ${
                              collection.paymentType === 'gpay' ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800'
                            }`}>
                              {collection.paymentType === 'gpay' ? t("GPay", "ஜிபே") : t("Cash", "ரொக்கம்")}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
