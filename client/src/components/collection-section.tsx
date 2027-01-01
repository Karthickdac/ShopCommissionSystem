import { useState, useEffect, useRef } from "react";
import { istToday } from "@/lib/date";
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
import { Banknote, Calendar, FileText, MessageCircle, Search, ChevronDown, Printer } from "lucide-react";
import { printBillDocument, collectionReceiptDocument } from "@/utils/document-print";
import { useShop } from "@/hooks/use-shop";
import { queryClient, apiRequest, newIdempotencyKey } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { insertCollectionSchema, type Customer, type Collection, type Place } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";
import { z } from "zod";

export function CollectionSection() {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const { toast } = useToast();
  
  // Get edit ID from URL parameters
  const urlParams = new URLSearchParams(window.location.search);
  const editId = urlParams.get('edit');
  const isEditing = !!editId;
  
  // Place and customer search states
  const [selectedPlaceId, setSelectedPlaceId] = useState<number | null>(null);
  const [placeSearchTerm, setPlaceSearchTerm] = useState("");
  const [showPlaceDropdown, setShowPlaceDropdown] = useState(false);
  const [customerSearchTerm, setCustomerSearchTerm] = useState("");
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const customerDropdownRef = useRef<HTMLDivElement>(null);
  const placeDropdownRef = useRef<HTMLDivElement>(null);

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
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

  // Create a custom form schema that matches our form structure exactly
  const formSchema = z.object({
    customerId: z.number().min(1, "Please select a customer"),
    placeId: z.union([z.number(), z.null()]).optional(),
    amount: z.string().min(1, "Amount is required").refine((val) => {
      const num = parseFloat(val);
      return !isNaN(num) && num > 0;
    }, "Amount must be a valid positive number"),
    paymentType: z.string().default("cash"),
    collectionDate: z.string().min(1, "Collection date is required"),
    notes: z.string().optional(),
  });

  const form = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: {
      placeId: null as number | null,
      customerId: 0,
      amount: "",
      paymentType: "cash",
      collectionDate: istToday(),
      notes: "",
    },
    mode: "onChange",
  });

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(event.target as Node)) {
        setShowCustomerDropdown(false);
      }
      if (placeDropdownRef.current && !placeDropdownRef.current.contains(event.target as Node)) {
        setShowPlaceDropdown(false);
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
      form.setValue("placeId", selectedPlaceId as number);
      // Clear customer selection when place changes
      setSelectedCustomerId(null);
      setCustomerSearchTerm("");
      form.setValue("customerId", 0);
    } else if (selectedPlaceId && isEditing) {
      // During editing, just update the place without clearing customer
      form.setValue("placeId", selectedPlaceId as number);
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
          // Also set the place search term for display
          const place = places.find(p => p.id === placeToSet);
          if (place) {
            setPlaceSearchTerm(getPlaceDisplayName(place));
          }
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
      const formattedDate = collectionDate.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      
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
      setPlaceSearchTerm(""); // Clear place search term
      setShowPlaceDropdown(false);
      setShowCustomerDropdown(false);
      form.reset({
        placeId: null as number | null,
        customerId: 0,
        amount: "",
        paymentType: "cash",
        collectionDate: istToday(),
        notes: "",
      });
    }
  }, [isEditing, form]);

  const attemptKeyRef = useRef<string | null>(null);
  const dateTouchedRef = useRef(false);
  const createCollectionMutation = useMutation({
    mutationFn: async (data: any) => {
      try {
        console.log("Making API request with data:", data);
        console.log("User authentication status:", user);
        const method = isEditing ? "PATCH" : "POST";
        const url = isEditing ? `/api/collections/${editId}` : "/api/collections";
        console.log("Request URL:", url);
        console.log("Request method:", method);
        
        if (!attemptKeyRef.current) attemptKeyRef.current = newIdempotencyKey();
        const response = await apiRequest(method, url, data, { idempotencyKey: attemptKeyRef.current });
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
      attemptKeyRef.current = null;
      console.log("Collection creation successful:", data);
      
      toast({
        title: t("Success", "வெற்றி"),
        description: isEditing ? t("Collection updated successfully", "வசூல் வெற்றிகரமாக புதுப்பிக்கப்பட்டது") : t("Collection recorded successfully", "வசூல் வெற்றிகரமாக பதிவு செய்யப்பட்டது"),
      });
      
      // Force refresh queries to ensure UI updates immediately
      queryClient.invalidateQueries({ queryKey: ["/api/collections"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      
      // Refetch collections immediately to update the UI
      queryClient.refetchQueries({ queryKey: ["/api/collections"] });
      
      // Send WhatsApp confirmation if customer has mobile number
      const customer = customers.find(c => c.id === variables.customerId);
      if (customer && customer.mobile) {
        sendCollectionWhatsAppMutation.mutate({
          customer,
          collectionAmount: variables.amount,
          remainingBalance: customer.currentBalance ? parseFloat(String(customer.currentBalance ?? "0")) - parseFloat(variables.amount) : 0
        });
      }
      
      // Reset form and search state completely
      setTimeout(() => {
        form.reset({
          placeId: null as number | null,
          customerId: 0,
          amount: "",
          paymentType: "cash",
          collectionDate: istToday(),
          notes: "",
        });
        setSelectedCustomerId(null);
        setCustomerSearchTerm("");
        setShowCustomerDropdown(false);
        setSelectedPlaceId(null);
        setPlaceSearchTerm(""); // Clear place search term
        setShowPlaceDropdown(false);
        console.log("Form reset completed");
      }, 100);
      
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
      customer: CustomerWithBalance;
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
        title: language === 'ta' ? "WhatsApp செய்தி அனுப்பப்பட்டது!" : "WhatsApp message sent!",
        description: language === 'ta' ? "வசூல் உறுதிப்படுத்தல் வாடிக்கையாளருக்கு அனுப்பப்பட்டது" : "Collection confirmation sent to customer",
      });
    },
    onError: (error: Error) => {
      console.error("WhatsApp collection confirmation failed:", error);
      // Don't show error toast for WhatsApp failure - it's optional
    },
  });

  const onSubmit = (data: z.infer<typeof formSchema>) => {
    // Shop desktops stay open overnight: an untouched default date must
    // roll to IST today, else today's collection lands on yesterday and
    // "Collected Today" stays ₹0. Manually picked dates are respected.
    if (!isEditing && !dateTouchedRef.current) data = { ...data, collectionDate: istToday() };
    console.log("Form onSubmit called with data:", data);
    console.log("Form errors:", form.formState.errors);
    console.log("Selected customer ID:", selectedCustomerId);
    
    // Use selectedCustomerId if available, otherwise use form data
    const customerId = selectedCustomerId || data.customerId;
    
    // Create the submission data that matches the database schema
    const submissionData = {
      shopId: user?.shopId || 1,
      customerId: customerId,
      placeId: data.placeId || null,
      amount: parseFloat(data.amount).toString(),
      paymentType: data.paymentType,
      collectionDate: data.collectionDate,
      notes: data.notes || "",
    };
    
    console.log("Submission data:", submissionData);
    
    // Validate the submission data against the actual schema
    const validationResult = insertCollectionSchema.safeParse(submissionData);
    if (!validationResult.success) {
      console.error("Form validation failed:", validationResult.error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Form validation failed", "படிவ சரிபார்ப்பு தோல்வியுற்றது"),
        variant: "destructive",
      });
      return;
    }
    
    console.log("Submitting collection data:", submissionData);
    
    // Check if mutation is already pending to prevent double submission
    if (createCollectionMutation.isPending) {
      console.log("Mutation already pending, skipping submission");
      return;
    }
    
    createCollectionMutation.mutate(submissionData);
  };

  const getPlaceDisplayName = (place: Place) =>
    language === "ta" ? (place.tamilName || place.englishName) : (place.englishName || place.tamilName);

  const getCustomerDisplayName = (customer: CustomerWithBalance) => {
    if (customer.placeId) {
      const place = places.find(p => p.id === customer.placeId);
      const placeName = place ? getPlaceDisplayName(place) : '';
      return placeName ? `${placeName} - ${customer.name || customer.englishName}` : customer.name || customer.englishName;
    }
    return customer.name || customer.englishName;
  };

  // Get customers filtered by selected place, sorted by balance (highest first)
  const getCustomersForSelectedPlace = () => {
    if (!selectedPlaceId) return [];
    
    return customers.filter(customer => customer.placeId === selectedPlaceId)
      .sort((a, b) => {
        // Sort by balance (highest first), then alphabetically by name
        const balanceA = parseFloat(a.currentBalance || '0');
        const balanceB = parseFloat(b.currentBalance || '0');
        if (balanceB !== balanceA) {
          return balanceB - balanceA; // Higher balance first
        }
        const customerNameA = a.name || a.englishName || '';
        const customerNameB = b.name || b.englishName || '';
        return customerNameA.localeCompare(customerNameB);
      });
  };

  // Get filtered places based on search term
  const getFilteredPlaces = () => {
    if (!placeSearchTerm) return places;
    
    const searchTermLower = placeSearchTerm.toLowerCase();
    return places.filter(place => {
      const tamilName = (place.tamilName || "").toLowerCase();
      const englishName = (place.englishName || "").toLowerCase();
      return tamilName.includes(searchTermLower) || englishName.includes(searchTermLower);
    });
  };

  // Handle place search and selection
  const handlePlaceSearch = (value: string) => {
    setPlaceSearchTerm(value);
    setShowPlaceDropdown(value.length > 0 || places.length > 0);
    if (value.length === 0) {
      setSelectedPlaceId(null);
    }
  };

  const handlePlaceSelect = (place: Place) => {
    setSelectedPlaceId(place.id);
    setPlaceSearchTerm(getPlaceDisplayName(place));
    setShowPlaceDropdown(false);
    form.setValue("placeId", place.id, { shouldValidate: true });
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

  const handleCustomerSelect = (customer: CustomerWithBalance) => {
    setSelectedCustomerId(customer.id);
    setCustomerSearchTerm(customer.name || customer.englishName || "");
    setShowCustomerDropdown(false);
    form.setValue("customerId", customer.id);
    form.trigger("customerId");
  };

  const formatDate = (date: string | Date) => {
    const d = new Date(date);
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      timeZone: 'Asia/Kolkata'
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

  const todayCollections = collections.filter((c) => {
    const d = new Date(c.collectionDate);
    return !isNaN(d.getTime()) &&
      d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === istToday();
  });
  const todayTotal = todayCollections.reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0);

  const getRecentCollections = () => {
    return collections
      .sort((a, b) => new Date(b.createdAt!).getTime() - new Date(a.createdAt!).getTime())
      .slice(0, 10);
  };

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-clip rounded-lg bg-white p-3 shadow-md sm:p-4 md:p-6">
      <h2 className="mb-4 break-words text-xl font-bold text-gray-800 sm:text-2xl">
        {t("Union Collection", "சங்க வசூல்")}
      </h2>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3">
        <div className="min-w-0 rounded-xl bg-green-50 px-3 py-2.5">
          <div className="truncate text-xs font-medium text-green-800">{t("Collected Today", "இன்றைய வசூல்")}</div>
          <div className="mt-0.5 break-all text-base font-bold tabular-nums text-green-700 sm:text-lg">₹{todayTotal.toFixed(2)}</div>
        </div>
        <div className="min-w-0 rounded-xl bg-blue-50 px-3 py-2.5">
          <div className="truncate text-xs font-medium text-blue-800">{t("Collections Today", "இன்றைய வசூல்கள்")}</div>
          <div className="mt-0.5 break-all text-base font-bold tabular-nums text-blue-700 sm:text-lg">{todayCollections.length}</div>
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        {/* Collection Entry */}
        <Card className="min-w-0 max-w-full">
          <CardHeader>
            <CardTitle className="flex min-w-0 items-center gap-2 text-lg leading-snug sm:text-xl">
              <Banknote className="h-5 w-5 shrink-0 text-green-600" />
              <span className="min-w-0 break-words">{isEditing ? t("Edit Collection", "வசூல் திருத்து") : t("Record Collection", "வசூல் பதிவு")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="min-w-0 px-3 sm:px-6">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit, (errors) => {
                console.log("Form validation errors:", errors);
                toast({
                  title: t("Validation Error", "சரிபார்ப்பு பிழை"),
                  description: t("Please check all required fields", "தேவையான அனைத்து புலங்களையும் சரிபார்க்கவும்"),
                  variant: "destructive",
                });
              })} className="min-w-0 space-y-4">
                <FormField
                  control={form.control}
                  name="placeId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Place", "இடம்")}</FormLabel>
                      <div className="relative" ref={placeDropdownRef}>
                        <FormControl>
                          <div className="relative">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                            <Input
                              value={placeSearchTerm}
                              onChange={(e) => handlePlaceSearch(e.target.value)}
                              placeholder={t("Search place by name...", "பெயரின் மூலம் இடத்தைத் தேடுங்கள்...")}
                              className="h-11 min-h-[44px] w-full min-w-0 pl-10 pr-10 text-base md:text-base"
                              onFocus={() => setShowPlaceDropdown(true)}
                            />
                            <ChevronDown className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                          </div>
                        </FormControl>
                        
                        {/* Place Dropdown */}
                        {showPlaceDropdown && getFilteredPlaces().length > 0 && (
                          <div className="absolute left-0 right-0 z-50 mt-1 max-h-[min(55dvh,15rem)] w-full min-w-0 overflow-y-auto overscroll-contain rounded-md border border-gray-300 bg-white shadow-lg">
                            {getFilteredPlaces().map((place) => (
                              <div
                                key={place.id}
                                className="flex min-h-[44px] cursor-pointer flex-col justify-center border-b border-gray-100 px-3 py-2 last:border-b-0 hover:bg-gray-100 active:bg-gray-100"
                                onClick={() => handlePlaceSelect(place)}
                              >
                                <div className="min-w-0 break-words font-medium text-gray-900 [overflow-wrap:anywhere]">
                                  {getPlaceDisplayName(place)}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        
                        {/* No results message */}
                        {showPlaceDropdown && placeSearchTerm && getFilteredPlaces().length === 0 && (
                          <div className="absolute left-0 right-0 z-50 mt-1 w-full min-w-0 break-words rounded-md border border-gray-300 bg-white p-4 text-center text-gray-500 shadow-lg">
                            {t("No places found", "இடங்கள் கிடைக்கவில்லை")}
                          </div>
                        )}
                      </div>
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
                              className="h-11 min-h-[44px] w-full min-w-0 pl-10 pr-10 text-base md:text-base"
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
                          <div className="absolute left-0 right-0 z-50 mt-1 max-h-[min(55dvh,15rem)] w-full min-w-0 overflow-y-auto overscroll-contain rounded-md border border-gray-300 bg-white shadow-lg">
                            {getSortedCustomers().map((customer) => (
                              <div
                                key={customer.id}
                                className="flex min-h-[44px] cursor-pointer flex-col justify-center border-b border-gray-100 px-3 py-2 last:border-b-0 hover:bg-gray-100 active:bg-gray-100"
                                onClick={() => handleCustomerSelect(customer)}
                              >
                                <div className="font-medium text-gray-900 break-words" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>
                                  {customer.name || customer.englishName}
                                </div>
                                {customer.currentBalance && (
                                  <div className={`break-all text-xs tabular-nums ${
                                    parseFloat(customer.currentBalance) < 0 ? "text-red-600" : "text-green-600"
                                  }`}>
                                    {t("Balance", "மீதம்")}: ₹{parseFloat(customer.currentBalance).toFixed(2)}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        
                        {/* No results message */}
                        {showCustomerDropdown && selectedPlaceId && customerSearchTerm && getSortedCustomers().length === 0 && (
                          <div className="absolute left-0 right-0 z-50 mt-1 w-full min-w-0 break-words rounded-md border border-gray-300 bg-white p-4 text-center text-gray-500 shadow-lg">
                            {t("No customers found in this place", "இந்த இடத்தில் வாடிக்கையாளர்கள் இல்லை")}
                          </div>
                        )}
                        
                        {/* No place selected message */}
                        {!selectedPlaceId && customerSearchTerm && (
                          <div className="absolute left-0 right-0 z-50 mt-1 w-full min-w-0 break-words rounded-md border border-gray-300 bg-white p-4 text-center text-orange-500 shadow-lg">
                            {t("Please select a place first", "முதலில் இடத்தைத் தேர்ந்தெடுக்கவும்")}
                          </div>
                        )}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {selectedCustomer && (
                  <div className="min-w-0 rounded-lg bg-gray-50 p-3">
                    <div className="text-sm text-gray-600">
                      {t("Outstanding Balance", "மீதமுள்ள தொகை")}
                    </div>
                    <div className={`break-all text-lg font-semibold tabular-nums ${
                      parseFloat(selectedCustomer.currentBalance || "0") < 0 ? "text-red-600" : "text-green-600"
                    }`}>
                      ₹{parseFloat(selectedCustomer.currentBalance || "0").toFixed(2)}
                    </div>
                  </div>
                )}

                <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Collection Amount", "வசூல் தொகை")}</FormLabel>
                      <FormControl>
                        <Input {...field} type="number" inputMode="decimal" step="0.01" min="0.01" placeholder="0.00" className="h-11 min-h-[44px] w-full min-w-0 text-base tabular-nums md:text-base" />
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
                          <SelectTrigger className="h-11 min-h-[44px] w-full min-w-0 text-base md:text-base">
                            <SelectValue placeholder={t("Select payment type", "பணம் செலுத்தும் முறையைத் தேர்ந்தெடுக்கவும்")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className="max-h-[min(50dvh,20rem)] w-[calc(100vw-2rem)] max-w-[var(--radix-select-trigger-width)] overflow-y-auto overscroll-contain">
                          <SelectItem value="cash">{t("Cash", "ரொக்கம்")}</SelectItem>
                          <SelectItem value="gpay">{t("GPay", "ஜிபே")}</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                </div>

                <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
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
                          value={typeof field.value === 'string' ? field.value : istToday()}
                          onChange={(e) => { dateTouchedRef.current = true; field.onChange(e.target.value); }}
                          className="h-11 min-h-[44px] w-full min-w-0 text-base md:text-base"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                </div>

                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Notes", "குறிப்புகள்")}</FormLabel>
                      <FormControl>
                        <Textarea {...field} rows={3} className="min-h-[44px] w-full min-w-0 text-base md:text-base" placeholder={t("Optional notes", "விருப்பமான குறிப்புகள்")} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 -mx-3 border-t border-gray-100 bg-white/95 px-3 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
                  <Button 
                    type="submit"
                    className="min-h-[48px] w-full min-w-0 whitespace-normal break-words bg-green-600 text-base hover:bg-green-700"
                    disabled={createCollectionMutation.isPending}
                    onClick={(e) => {
                      console.log("Submit button clicked");
                      console.log("Form data before submit:", form.getValues());
                      console.log("Form errors:", form.formState.errors);
                      console.log("Selected customer ID:", selectedCustomerId);
                      console.log("Is form valid:", form.formState.isValid);
                    }}
                  >
                    <Banknote className="h-4 w-4 mr-2" />
                    {isEditing ? t("Update Collection", "வசூலைப் புதுப்பி") : t("Record Collection", "வசூல் பதிவு செய்")}
                    {createCollectionMutation.isPending && ` (${t("Saving...", "சேமிக்கிறது...")})`}
                  </Button>
                  

                </div>
              </form>
            </Form>
          </CardContent>
        </Card>

        {/* Recent Collections */}
        <Card className="min-w-0 max-w-full">
          <CardHeader>
            <CardTitle className="flex min-w-0 items-center gap-2 text-lg leading-snug sm:text-xl">
              <FileText className="h-5 w-5 shrink-0 text-blue-600" />
              <span className="min-w-0 break-words">{t("Recent Collections", "சமீபத்திய வசூல்கள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="min-w-0 px-3 sm:px-6">
            <div className="max-h-[70dvh] min-w-0 space-y-3 overflow-y-auto overscroll-contain pr-0.5 lg:max-h-96">
              {getRecentCollections().length === 0 ? (
                <div className="text-center text-gray-500 py-8">
                  <Banknote className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>{t("No collections recorded yet", "இன்னும் வசூல்கள் பதிவு செய்யப்படவில்லை")}</p>
                </div>
              ) : (
                getRecentCollections().map((collection) => {
                  const customer = customers.find(c => c.id === collection.customerId);
                  return (
                    <div key={collection.id} className="min-w-0 max-w-full rounded border border-gray-200 bg-white p-3 transition-shadow hover:shadow-sm">
                      <div className="flex min-w-0 flex-col gap-2 min-[430px]:flex-row min-[430px]:items-start min-[430px]:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="break-words text-sm font-medium [overflow-wrap:anywhere]">
                            {customer ? getCustomerDisplayName(customer) : t("Unknown Customer", "அறியப்படாத வாடிக்கையாளர்")}
                          </div>
                          {collection.notes && (
                            <div className="mt-1 break-words text-xs text-gray-500 [overflow-wrap:anywhere]">
                              {collection.notes}
                            </div>
                          )}
                        </div>
                        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 min-[430px]:ml-3 min-[430px]:max-w-[45%] min-[430px]:shrink-0 min-[430px]:flex-col min-[430px]:items-end min-[430px]:text-right">
                          <div className="break-all font-medium tabular-nums text-green-600">
                            ₹{parseFloat(collection.amount).toFixed(2)}
                          </div>
                          <div className="flex items-center whitespace-nowrap text-xs text-gray-600">
                            <Calendar className="h-3 w-3 mr-1" />
                            {formatDate(collection.collectionDate)}
                          </div>
                          <Button variant="ghost" size="sm" className="min-h-[44px] shrink-0 px-3 min-[430px]:mt-1"
                            onClick={() => printBillDocument(collectionReceiptDocument({
                              shop: shop ?? {},
                              receiptNo: `COL-${collection.id}`,
                              dateTime: formatDate(collection.collectionDate) || "",
                              customerName: (customer ? getCustomerDisplayName(customer) : null) || t("Unknown Customer", "அறியப்படாத வாடிக்கையாளர்"),
                              amount: parseFloat(collection.amount),
                              method: ({ gpay: 'GPay', upi: 'UPI', cash: 'Cash / ரொக்கம்', bank: 'Bank / வங்கி', cheque: 'Cheque / காசோலை' } as Record<string,string>)[String(collection.paymentType || 'cash').toLowerCase()] || collection.paymentType || 'Cash / ரொக்கம்',
                              balanceAfter: customer ? parseFloat(String(customer.currentBalance ?? "0")) : undefined,
                              notes: collection.notes ?? undefined,
                            }))}>
                            <Printer className="h-3 w-3 mr-1" />{t("Receipt", "ரசீது")}
                          </Button>
                          {collection.paymentType && (
                            <div className={`inline-block shrink-0 whitespace-nowrap rounded px-2 py-1 text-xs min-[430px]:mt-1 ${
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
