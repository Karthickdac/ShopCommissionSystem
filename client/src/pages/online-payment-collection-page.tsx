import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, FileSpreadsheet, CheckCircle, Clock, AlertCircle, Eye } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { BankStatementTransaction, Customer, Place } from "@shared/schema";
import { format } from "date-fns";
// Layout component import temporarily removed for implementation

interface ParsedTransaction {
  transactionDate: string;
  transactionTime?: string;
  amount: string;
  transactionNote: string;
  bankReference?: string;
  paymentMode: string;
}

// Parse CSV bank statement transactions
function parseCSVTransactions(csvText: string): ParsedTransaction[] {
  const lines = csvText.trim().split('\n');
  const transactions: ParsedTransaction[] = [];
  
  // Skip header row
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    
    // Parse CSV columns (adjust based on bank statement format)
    const columns = line.split(',').map(col => col.replace(/"/g, '').trim());
    
    if (columns.length >= 4) {
      // Expected format: Date,Time,Amount,Description,Reference
      const [date, time, amount, description, reference = ''] = columns;
      
      // Skip if not a valid transaction
      if (!date || !amount || !description) continue;
      
      // Extract customer info from transaction note if it matches pattern
      const noteMatch = description.match(/(\d+)-(.+)/);
      
      transactions.push({
        transactionDate: date,
        transactionTime: time || '',
        amount: amount.replace(/[^\d.-]/g, ''), // Clean amount
        transactionNote: description,
        bankReference: reference || `UPI/${Date.now()}/${description}`,
        paymentMode: 'upi'
      });
    }
  }
  
  return transactions;
}

export default function OnlinePaymentCollectionPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [parsedTransactions, setParsedTransactions] = useState<ParsedTransaction[]>([]);
  const [selectedTransaction, setSelectedTransaction] = useState<BankStatementTransaction | null>(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<number | null>(null);

  // Fetch existing bank statement transactions
  const { data: transactions = [], isLoading: transactionsLoading, refetch: refetchTransactions } = useQuery<BankStatementTransaction[]>({
    queryKey: ['/api/bank-statement-transactions'],
    enabled: !!user?.shopId,
  });

  // Fetch customers for validation and dropdown
  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ['/api/customers'],
    enabled: !!user?.shopId,
  });

  // Fetch places for dropdown
  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ['/api/places'],
    enabled: !!user?.shopId,
  });

  // Parse bank statement file locally and send transactions
  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      let transactions: ParsedTransaction[] = [];
      
      if (file.type === 'application/pdf') {
        // For PDF files, send to backend for processing
        const formData = new FormData();
        formData.append('file', file);
        
        const response = await fetch('/api/bank-statement-transactions/parse-pdf', {
          method: 'POST',
          body: formData,
          credentials: 'include',
        });
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || 'Failed to parse PDF file');
        }
        
        const result = await response.json();
        transactions = result.transactions || [];
        
        if (!transactions || transactions.length === 0) {
          throw new Error('No transactions found in PDF. Ensure the PDF contains "pymt" entries.');
        }
      } else {
        // Parse CSV/text files locally
        const text = await file.text();
        transactions = parseCSVTransactions(text);
      }
      
      // Send parsed transactions to backend
      return fetch('/api/bank-statement-transactions/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactions }),
        credentials: 'include',
      }).then(res => {
        if (!res.ok) throw new Error('Failed to upload transactions');
        return res.json();
      });
    },
    onSuccess: (data) => {
      setParsedTransactions(data.transactions || []);
      refetchTransactions();
      toast({
        title: "Bank Statement Uploaded",
        description: `Successfully parsed ${data.transactions?.length || 0} transactions`,
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Upload Failed",
        description: error.message || "Failed to upload bank statement",
      });
    }
  });

  // Process individual transaction with optional customer/place override
  const processMutation = useMutation({
    mutationFn: async (data: { transactionId: number; customerId?: number; placeId?: number }) => {
      return apiRequest(`/api/bank-statement-transactions/${data.transactionId}/process`, {
        method: 'POST',
        body: JSON.stringify({
          customerId: data.customerId,
          placeId: data.placeId
        }),
      });
    },
    onSuccess: () => {
      refetchTransactions();
      setShowConfirmDialog(false);
      setSelectedCustomerId(null);
      setSelectedPlaceId(null);
      toast({
        title: "Transaction Processed",
        description: "Collection entry created successfully",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Processing Failed",
        description: error.message || "Failed to process transaction",
      });
    }
  });

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setUploadedFile(file);
      uploadMutation.mutate(file);
    }
  };

  const handleProcessTransaction = (transaction: BankStatementTransaction) => {
    setSelectedTransaction(transaction);
    setSelectedCustomerId(transaction.extractedCustomerId || null);
    setSelectedPlaceId(null);
    setShowConfirmDialog(true);
  };

  const confirmProcessTransaction = () => {
    if (selectedTransaction) {
      processMutation.mutate({
        transactionId: selectedTransaction.id,
        customerId: selectedCustomerId || undefined,
        placeId: selectedPlaceId || undefined,
      });
    }
  };

  const getCustomerPlace = (customerId: number | null) => {
    if (!customerId) return null;
    const customer = customers.find(c => c.id === customerId);
    return customer?.placeId || null;
  };

  const getStatusBadge = (transaction: BankStatementTransaction) => {
    if (transaction.isProcessed) {
      return <Badge variant="default" className="bg-green-100 text-green-800"><CheckCircle className="w-3 h-3 mr-1" />Processed</Badge>;
    }
    if (transaction.extractedCustomerId) {
      return <Badge variant="secondary"><Clock className="w-3 h-3 mr-1" />Ready</Badge>;
    }
    return <Badge variant="destructive"><AlertCircle className="w-3 h-3 mr-1" />No Customer</Badge>;
  };

  const formatAmount = (amount: string | number) => {
    const num = typeof amount === 'string' ? parseFloat(amount) : amount;
    return `₹${num.toFixed(2)}`;
  };

  return (
    <div className="container mx-auto p-6">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Online Payment Collection</h1>
            <p className="text-muted-foreground">
              Upload bank statements and process UPI/online payments automatically
            </p>
          </div>
        </div>

        {/* Upload Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Upload Bank Statement
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <Label htmlFor="bank-statement">Select Bank Statement File</Label>
                <Input
                  id="bank-statement"
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept=".pdf,.csv,.xlsx,.xls"
                  className="mt-1"
                />
                <p className="text-sm text-muted-foreground mt-1">
                  Supported formats: PDF, CSV, XLS, or XLSX. Upload your bank statement file directly.
                </p>
              </div>
              
              {uploadMutation.isPending && (
                <Alert>
                  <FileSpreadsheet className="h-4 w-4" />
                  <AlertDescription>
                    Processing bank statement... Please wait.
                  </AlertDescription>
                </Alert>
              )}
              
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    // Create sample CSV for testing
                    const sampleCSV = `Date,Time,Amount,Description,Reference
2025-08-01,10:30:00,5000.00,155-Auto Arul,UPI/123456789/Auto Arul
2025-08-01,11:45:00,2500.00,181-Kambili,UPI/987654321/Kambili
2025-08-01,14:20:00,3000.00,192-Rajan,UPI/555666777/Rajan`;
                    
                    const blob = new Blob([sampleCSV], { type: 'text/csv' });
                    const file = new File([blob], 'sample-bank-statement.csv', { type: 'text/csv' });
                    
                    setUploadedFile(file);
                    uploadMutation.mutate(file);
                  }}
                  className="w-fit"
                >
                  <FileSpreadsheet className="w-4 h-4 mr-2" />
                  Test with Sample CSV
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    // Create sample PDF-like text for testing
                    const samplePDFContent = `Bank Statement Extract
Date: 01/08/2025
Transactions:
01/08/2025 10:30 AM Credit 5000.00 155-Auto Arul UPI/123456789
01/08/2025 11:45 AM Credit 2500.00 181-Kambili UPI/987654321
01/08/2025 02:20 PM Credit 3000.00 192-Rajan UPI/555666777`;
                    
                    const blob = new Blob([samplePDFContent], { type: 'application/pdf' });
                    const file = new File([blob], 'sample-bank-statement.pdf', { type: 'application/pdf' });
                    
                    setUploadedFile(file);
                    uploadMutation.mutate(file);
                  }}
                  className="w-fit"
                >
                  <FileSpreadsheet className="w-4 h-4 mr-2" />
                  Test with Sample PDF
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Transactions Grid */}
        <Card>
          <CardHeader>
            <CardTitle>Bank Statement Transactions</CardTitle>
            <p className="text-sm text-muted-foreground">
              Transactions extracted from bank statements with customer matching
            </p>
          </CardHeader>
          <CardContent>
            {transactionsLoading ? (
              <div className="text-center py-8">Loading transactions...</div>
            ) : transactions.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No transactions found. Upload a bank statement to get started.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Transaction Note</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map((transaction) => (
                    <TableRow key={transaction.id}>
                      <TableCell>
                        <div>
                          <div className="font-medium">{transaction.transactionDate}</div>
                          {transaction.transactionTime && (
                            <div className="text-sm text-muted-foreground">{transaction.transactionTime}</div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">{formatAmount(transaction.amount)}</TableCell>
                      <TableCell>
                        <div className="max-w-xs">
                          <div className="font-mono text-sm bg-gray-50 p-1 rounded">
                            {transaction.transactionNote}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {transaction.extractedCustomerId ? (
                          <div>
                            <div className="font-medium">{transaction.extractedCustomerName}</div>
                            <div className="text-sm text-muted-foreground">ID: {transaction.extractedCustomerId}</div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">No customer found</span>
                        )}
                      </TableCell>
                      <TableCell>{getStatusBadge(transaction)}</TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          {!transaction.isProcessed && transaction.extractedCustomerId && (
                            <Button
                              size="sm"
                              onClick={() => handleProcessTransaction(transaction)}
                              disabled={processMutation.isPending}
                            >
                              <CheckCircle className="w-4 h-4 mr-1" />
                              Confirm
                            </Button>
                          )}
                          <Button size="sm" variant="outline">
                            <Eye className="w-4 h-4 mr-1" />
                            View
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Confirmation Dialog */}
        <Dialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Confirm Collection Entry</DialogTitle>
            </DialogHeader>
            {selectedTransaction && (
              <div className="space-y-4">
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    Review and confirm payment details before creating collection entry.
                  </AlertDescription>
                </Alert>
                
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <Label className="text-xs">Date</Label>
                    <p className="font-medium">{selectedTransaction.transactionDate}</p>
                  </div>
                  <div>
                    <Label className="text-xs">Amount</Label>
                    <p className="font-medium">{formatAmount(selectedTransaction.amount)}</p>
                  </div>
                </div>

                <div className="border-t pt-4 space-y-3">
                  <div>
                    <Label htmlFor="customer-select" className="text-sm">Customer *</Label>
                    <Select value={selectedCustomerId?.toString() || ""} onValueChange={(val) => setSelectedCustomerId(val ? parseInt(val) : null)}>
                      <SelectTrigger id="customer-select" className="mt-1">
                        <SelectValue placeholder="Select customer" />
                      </SelectTrigger>
                      <SelectContent>
                        {customers.map(customer => (
                          <SelectItem key={customer.id} value={customer.id.toString()}>
                            {customer.englishName || customer.name} (ID: {customer.id})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {selectedCustomerId && (
                    <div>
                      <Label htmlFor="place-select" className="text-sm">Place (Location)</Label>
                      <Select value={selectedPlaceId?.toString() || getCustomerPlace(selectedCustomerId)?.toString() || ""} onValueChange={(val) => setSelectedPlaceId(val ? parseInt(val) : null)}>
                        <SelectTrigger id="place-select" className="mt-1">
                          <SelectValue placeholder="Select place" />
                        </SelectTrigger>
                        <SelectContent>
                          {places.map(place => (
                            <SelectItem key={place.id} value={place.id.toString()}>
                              {place.englishName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                <div>
                  <Label className="text-xs">Transaction Note</Label>
                  <p className="font-mono text-xs bg-gray-50 p-2 rounded mt-1">
                    {selectedTransaction.transactionNote}
                  </p>
                </div>
                
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setShowConfirmDialog(false)} size="sm">
                    Cancel
                  </Button>
                  <Button onClick={confirmProcessTransaction} disabled={processMutation.isPending || !selectedCustomerId} size="sm">
                    {processMutation.isPending ? "Processing..." : "Confirm"}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}