#!/usr/bin/env node

/**
 * Fish Trading POS System - Integration Testing
 * End-to-end workflow testing for complete business processes
 */

const axios = require('axios');
const fs = require('fs');

const BASE_URL = 'http://localhost:5000';
let sessionCookie = '';
let testData = {
  customer: null,
  product: null,
  purchase: null,
  sale: null,
  collection: null
};

// Helper function for API requests
async function apiRequest(method, endpoint, data = null) {
  try {
    const config = {
      method,
      url: `${BASE_URL}${endpoint}`,
      headers: {
        'Content-Type': 'application/json',
        'Cookie': sessionCookie
      }
    };
    
    if (data) config.data = data;
    
    const response = await axios(config);
    return { success: true, data: response.data };
  } catch (error) {
    return { 
      success: false, 
      error: error.response?.data || error.message,
      status: error.response?.status
    };
  }
}

async function login() {
  console.log('🔐 Logging in...');
  const response = await apiRequest('POST', '/api/login', {
    username: 'admin',
    password: 'password123'
  });
  
  if (!response.success) {
    throw new Error('Login failed');
  }
  
  sessionCookie = 'connect.sid=test-session'; // Simplified for testing
  console.log('✅ Logged in successfully');
}

async function testCompleteCustomerWorkflow() {
  console.log('\n📋 Testing Complete Customer Workflow');
  
  // 1. Create a new customer
  console.log('   Creating new customer...');
  const customerData = {
    name: 'ராஜா டெஸ்ட்',
    englishName: 'Raja Test',
    mobile: '9876543210',
    address: 'Test Address, Dindigul',
    placeId: 1,
    creditLimit: '10000.00',
    openingBalance: '500.00'
  };
  
  const customerResponse = await apiRequest('POST', '/api/customers', customerData);
  if (!customerResponse.success) {
    throw new Error('Failed to create customer');
  }
  
  testData.customer = customerResponse.data;
  console.log(`   ✅ Customer created: ${testData.customer.name} (ID: ${testData.customer.id})`);
  
  // 2. Verify customer appears in list
  const customersListResponse = await apiRequest('GET', '/api/customers');
  if (!customersListResponse.success) {
    throw new Error('Failed to get customers list');
  }
  
  const customerExists = customersListResponse.data.some(c => c.id === testData.customer.id);
  if (!customerExists) {
    throw new Error('Customer not found in customers list');
  }
  console.log('   ✅ Customer appears in customers list');
  
  // 3. Update customer information
  const updateData = { mobile: '9876543211' };
  const updateResponse = await apiRequest('PUT', `/api/customers/${testData.customer.id}`, updateData);
  if (!updateResponse.success) {
    throw new Error('Failed to update customer');
  }
  console.log('   ✅ Customer updated successfully');
  
  return testData.customer;
}

async function testCompleteSalesWorkflow() {
  console.log('\n🛒 Testing Complete Sales Workflow');
  
  // 1. Get available products
  const productsResponse = await apiRequest('GET', '/api/products');
  if (!productsResponse.success || productsResponse.data.length === 0) {
    throw new Error('No products available for sale');
  }
  
  const product = productsResponse.data[0];
  console.log(`   Using product: ${product.tamilName} (₹${product.price})`);
  
  // 2. Check available purchases for the product
  const purchasesResponse = await apiRequest('GET', '/api/purchases');
  if (!purchasesResponse.success) {
    throw new Error('Failed to get purchases');
  }
  
  const availablePurchase = purchasesResponse.data.find(p => 
    p.productId === product.id && 
    (parseFloat(p.quantity) - parseFloat(p.soldQuantity || 0)) > 0
  );
  
  if (!availablePurchase) {
    console.log('   ⚠️ No available purchase stock, creating mock purchase record');
  } else {
    console.log(`   ✅ Found available stock: ${availablePurchase.quantity} ${product.unit}`);
  }
  
  // 3. Create a sale
  const saleData = {
    customerId: testData.customer.id,
    productId: product.id,
    quantity: '2.5',
    price: product.price,
    total: (parseFloat(product.price) * 2.5).toString()
  };
  
  const saleResponse = await apiRequest('POST', '/api/sales', saleData);
  if (!saleResponse.success) {
    throw new Error(`Failed to create sale: ${saleResponse.error}`);
  }
  
  testData.sale = saleResponse.data;
  console.log(`   ✅ Sale created: ${saleData.quantity}${product.unit} @ ₹${saleData.price} = ₹${saleData.total}`);
  
  // 4. Verify sale appears in sales list
  const salesResponse = await apiRequest('GET', '/api/sales');
  if (!salesResponse.success) {
    throw new Error('Failed to get sales list');
  }
  
  const saleExists = salesResponse.data.some(s => s.id === testData.sale.id);
  if (!saleExists) {
    throw new Error('Sale not found in sales list');
  }
  console.log('   ✅ Sale appears in sales list');
  
  return testData.sale;
}

async function testCompleteCollectionWorkflow() {
  console.log('\n💰 Testing Complete Collection Workflow');
  
  // 1. Get customer balance before collection
  const customerResponse = await apiRequest('GET', `/api/customers/${testData.customer.id}`);
  if (!customerResponse.success) {
    throw new Error('Failed to get customer details');
  }
  
  const initialBalance = parseFloat(customerResponse.data.currentBalance || 0);
  console.log(`   Customer balance before collection: ₹${initialBalance}`);
  
  // 2. Create a collection
  const collectionData = {
    customerId: testData.customer.id,
    amount: '1000.00',
    paymentMethod: 'cash',
    collectionDate: new Date().toISOString().split('T')[0],
    notes: 'Test collection payment'
  };
  
  const collectionResponse = await apiRequest('POST', '/api/collections', collectionData);
  if (!collectionResponse.success) {
    throw new Error(`Failed to create collection: ${collectionResponse.error}`);
  }
  
  testData.collection = collectionResponse.data;
  console.log(`   ✅ Collection created: ₹${collectionData.amount} via ${collectionData.paymentMethod}`);
  
  // 3. Verify customer balance is updated
  const updatedCustomerResponse = await apiRequest('GET', `/api/customers/${testData.customer.id}`);
  if (!updatedCustomerResponse.success) {
    throw new Error('Failed to get updated customer details');
  }
  
  const newBalance = parseFloat(updatedCustomerResponse.data.currentBalance || 0);
  const expectedBalance = initialBalance - parseFloat(collectionData.amount);
  
  console.log(`   Customer balance after collection: ₹${newBalance}`);
  console.log(`   Expected balance: ₹${expectedBalance}`);
  
  // Allow for small floating point differences
  if (Math.abs(newBalance - expectedBalance) > 0.01) {
    throw new Error(`Balance not updated correctly. Expected: ₹${expectedBalance}, Got: ₹${newBalance}`);
  }
  
  console.log('   ✅ Customer balance updated correctly');
  
  return testData.collection;
}

async function testReportsGeneration() {
  console.log('\n📊 Testing Reports Generation');
  
  // 1. Test customer balance report
  const balanceReportResponse = await apiRequest('GET', '/api/reports/customer-balance');
  if (!balanceReportResponse.success) {
    throw new Error('Failed to generate customer balance report');
  }
  
  const customerInReport = balanceReportResponse.data.find(c => c.id === testData.customer.id);
  if (!customerInReport) {
    throw new Error('Test customer not found in balance report');
  }
  
  console.log(`   ✅ Customer balance report generated (${balanceReportResponse.data.length} customers)`);
  
  // 2. Test daily sales report
  const today = new Date().toISOString().split('T')[0];
  const dailyReportResponse = await apiRequest('GET', `/api/reports/daily-sales?date=${today}`);
  if (!dailyReportResponse.success) {
    throw new Error('Failed to generate daily sales report');
  }
  
  console.log(`   ✅ Daily sales report generated for ${today}`);
  
  // 3. Test customer-wise sales report
  const customerSalesResponse = await apiRequest('GET', `/api/reports/customer-wise-sales?customerId=${testData.customer.id}`);
  if (!customerSalesResponse.success) {
    throw new Error('Failed to generate customer-wise sales report');
  }
  
  console.log('   ✅ Customer-wise sales report generated');
  
  return true;
}

async function testDataIntegrity() {
  console.log('\n🔍 Testing Data Integrity');
  
  // 1. Verify all created records exist
  const entities = [
    { name: 'Customer', endpoint: `/api/customers/${testData.customer.id}`, data: testData.customer },
    { name: 'Sale', endpoint: `/api/sales/${testData.sale.id}`, data: testData.sale },
    { name: 'Collection', endpoint: `/api/collections/${testData.collection.id}`, data: testData.collection }
  ];
  
  for (const entity of entities) {
    const response = await apiRequest('GET', entity.endpoint);
    if (!response.success) {
      throw new Error(`${entity.name} record not found`);
    }
    console.log(`   ✅ ${entity.name} record exists and accessible`);
  }
  
  // 2. Verify referential integrity
  const saleResponse = await apiRequest('GET', `/api/sales/${testData.sale.id}`);
  if (saleResponse.data.customerId !== testData.customer.id) {
    throw new Error('Sale-Customer relationship broken');
  }
  
  const collectionResponse = await apiRequest('GET', `/api/collections/${testData.collection.id}`);
  if (collectionResponse.data.customerId !== testData.customer.id) {
    throw new Error('Collection-Customer relationship broken');
  }
  
  console.log('   ✅ All referential integrity checks passed');
  
  return true;
}

async function cleanupTestData() {
  console.log('\n🧹 Cleaning up test data...');
  
  const cleanupTasks = [
    { name: 'Collection', endpoint: `/api/collections/${testData.collection?.id}` },
    { name: 'Sale', endpoint: `/api/sales/${testData.sale?.id}` },
    { name: 'Customer', endpoint: `/api/customers/${testData.customer?.id}` }
  ];
  
  for (const task of cleanupTasks) {
    if (task.endpoint.includes('undefined')) continue;
    
    const response = await apiRequest('DELETE', task.endpoint);
    if (response.success) {
      console.log(`   ✅ ${task.name} deleted`);
    } else {
      console.log(`   ⚠️ Could not delete ${task.name}: ${response.error}`);
    }
  }
}

async function runIntegrationTests() {
  console.log('🚀 Starting Integration Tests for Fish Trading POS System');
  console.log('=' .repeat(70));
  
  const startTime = Date.now();
  const testResults = [];
  
  try {
    // Login
    await login();
    
    // Run integration test workflows
    await testCompleteCustomerWorkflow();
    testResults.push({ name: 'Customer Workflow', status: 'PASSED' });
    
    await testCompleteSalesWorkflow();
    testResults.push({ name: 'Sales Workflow', status: 'PASSED' });
    
    await testCompleteCollectionWorkflow();
    testResults.push({ name: 'Collection Workflow', status: 'PASSED' });
    
    await testReportsGeneration();
    testResults.push({ name: 'Reports Generation', status: 'PASSED' });
    
    await testDataIntegrity();
    testResults.push({ name: 'Data Integrity', status: 'PASSED' });
    
  } catch (error) {
    console.log(`❌ Test failed: ${error.message}`);
    testResults.push({ name: 'Current Test', status: 'FAILED', error: error.message });
  } finally {
    // Always cleanup
    await cleanupTestData();
  }
  
  const endTime = Date.now();
  const duration = (endTime - startTime) / 1000;
  
  // Generate summary
  console.log('\n' + '=' .repeat(70));
  console.log('📊 INTEGRATION TEST RESULTS');
  console.log('=' .repeat(70));
  
  const passed = testResults.filter(r => r.status === 'PASSED').length;
  const failed = testResults.filter(r => r.status === 'FAILED').length;
  
  console.log(`Total Tests: ${testResults.length}`);
  console.log(`Passed: ${passed} ✅`);
  console.log(`Failed: ${failed} ❌`);
  console.log(`Duration: ${duration.toFixed(2)} seconds`);
  
  testResults.forEach(result => {
    const status = result.status === 'PASSED' ? '✅' : '❌';
    console.log(`${status} ${result.name}`);
    if (result.error) {
      console.log(`   Error: ${result.error}`);
    }
  });
  
  // Save integration test report
  const reportData = {
    timestamp: new Date().toISOString(),
    duration,
    testData,
    results: testResults,
    summary: { total: testResults.length, passed, failed }
  };
  
  const reportPath = `integration-test-report-${Date.now()}.json`;
  fs.writeFileSync(reportPath, JSON.stringify(reportData, null, 2));
  console.log(`\n📄 Integration test report saved: ${reportPath}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

// Run integration tests
if (require.main === module) {
  runIntegrationTests().catch(error => {
    console.error('❌ Integration tests failed:', error.message);
    process.exit(1);
  });
}

module.exports = { runIntegrationTests };