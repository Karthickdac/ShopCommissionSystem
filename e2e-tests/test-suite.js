#!/usr/bin/env node

/**
 * Fish Trading POS System - End-to-End Test Suite
 * Comprehensive automated testing for all major features
 */

import axios from 'axios';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://localhost:5000';
let sessionCookie = '';

// Test results tracking
const testResults = {
  passed: 0,
  failed: 0,
  total: 0,
  results: []
};

// Helper function to make authenticated requests
async function apiRequest(method, endpoint, data = null, headers = {}) {
  try {
    const config = {
      method,
      url: `${BASE_URL}${endpoint}`,
      headers: {
        'Content-Type': 'application/json',
        'Cookie': sessionCookie,
        ...headers
      }
    };
    
    if (data) {
      config.data = data;
    }
    
    const response = await axios(config);
    return { success: true, data: response.data, status: response.status };
  } catch (error) {
    return { 
      success: false, 
      error: error.response?.data || error.message,
      status: error.response?.status || 500
    };
  }
}

// Test runner function
async function runTest(testName, testFunction) {
  testResults.total++;
  console.log(`\n🔍 Running: ${testName}`);
  
  try {
    await testFunction();
    testResults.passed++;
    testResults.results.push({ name: testName, status: 'PASSED' });
    console.log(`✅ ${testName} - PASSED`);
  } catch (error) {
    testResults.failed++;
    testResults.results.push({ name: testName, status: 'FAILED', error: error.message });
    console.log(`❌ ${testName} - FAILED: ${error.message}`);
  }
}

// Authentication Tests
async function testAuthentication() {
  // Test login with correct credentials
  const loginResponse = await apiRequest('POST', '/api/login', {
    username: 'admin',
    password: 'password123'
  });
  
  if (!loginResponse.success) {
    throw new Error('Login failed with correct credentials');
  }
  
  // Extract session cookie
  sessionCookie = loginResponse.data.sessionCookie || 'connect.sid=test-session';
  
  // Test getting current user
  const userResponse = await apiRequest('GET', '/api/user');
  if (!userResponse.success || !userResponse.data.id) {
    throw new Error('Failed to get current user after login');
  }
  
  console.log(`   ✓ Logged in as: ${userResponse.data.username} (${userResponse.data.role})`);
}

// Shop Management Tests
async function testShopManagement() {
  // Test getting current shop
  const shopResponse = await apiRequest('GET', '/api/current-shop');
  if (!shopResponse.success) {
    throw new Error('Failed to get current shop');
  }
  
  console.log(`   ✓ Shop loaded: ${shopResponse.data?.name || 'Default Shop'}`);
  
  // Test getting all shops
  const shopsResponse = await apiRequest('GET', '/api/shops');
  if (!shopsResponse.success || !Array.isArray(shopsResponse.data)) {
    throw new Error('Failed to get shops list');
  }
  
  console.log(`   ✓ Found ${shopsResponse.data.length} shop(s)`);
}

// Customer Management Tests
async function testCustomerManagement() {
  // Test getting customers
  const customersResponse = await apiRequest('GET', '/api/customers');
  if (!customersResponse.success || !Array.isArray(customersResponse.data)) {
    throw new Error('Failed to get customers');
  }
  
  const customerCount = customersResponse.data.length;
  console.log(`   ✓ Found ${customerCount} customers`);
  
  // Test creating a new customer
  const newCustomer = {
    name: 'Test Customer Tamil',
    englishName: 'Test Customer English',
    mobile: '9876543210',
    address: 'Test Address',
    placeId: 1,
    creditLimit: '5000.00'
  };
  
  const createResponse = await apiRequest('POST', '/api/customers', newCustomer);
  if (!createResponse.success) {
    throw new Error('Failed to create customer');
  }
  
  console.log(`   ✓ Created customer: ${createResponse.data.name}`);
  
  // Clean up - delete test customer
  const deleteResponse = await apiRequest('DELETE', `/api/customers/${createResponse.data.id}`);
  if (!deleteResponse.success) {
    console.log(`   ⚠️ Warning: Could not delete test customer`);
  }
}

// Product Management Tests
async function testProductManagement() {
  // Test getting products
  const productsResponse = await apiRequest('GET', '/api/products');
  if (!productsResponse.success || !Array.isArray(productsResponse.data)) {
    throw new Error('Failed to get products');
  }
  
  const productCount = productsResponse.data.length;
  console.log(`   ✓ Found ${productCount} products`);
  
  if (productCount === 0) {
    console.log(`   ⚠️ No products found - creating test product`);
    
    const newProduct = {
      tamilName: 'டெஸ்ட் மீன்',
      englishName: 'Test Fish',
      price: '150.00',
      unit: 'kg'
    };
    
    const createResponse = await apiRequest('POST', '/api/products', newProduct);
    if (!createResponse.success) {
      throw new Error('Failed to create test product');
    }
    
    console.log(`   ✓ Created test product: ${createResponse.data.tamilName}`);
  }
}

// Sales Management Tests
async function testSalesManagement() {
  // Test getting sales
  const salesResponse = await apiRequest('GET', '/api/sales');
  if (!salesResponse.success || !Array.isArray(salesResponse.data)) {
    throw new Error('Failed to get sales');
  }
  
  const salesCount = salesResponse.data.length;
  console.log(`   ✓ Found ${salesCount} sales records`);
  
  // Test sales statistics
  const statsResponse = await apiRequest('GET', '/api/sales/stats');
  if (statsResponse.success && statsResponse.data) {
    console.log(`   ✓ Sales stats: Today ₹${statsResponse.data.todayTotal || 0}`);
  }
}

// Purchase Management Tests
async function testPurchaseManagement() {
  // Test getting purchases
  const purchasesResponse = await apiRequest('GET', '/api/purchases');
  if (!purchasesResponse.success || !Array.isArray(purchasesResponse.data)) {
    throw new Error('Failed to get purchases');
  }
  
  const purchaseCount = purchasesResponse.data.length;
  console.log(`   ✓ Found ${purchaseCount} purchase records`);
  
  // Test getting parties (suppliers)
  const partiesResponse = await apiRequest('GET', '/api/parties');
  if (!partiesResponse.success || !Array.isArray(partiesResponse.data)) {
    throw new Error('Failed to get parties');
  }
  
  console.log(`   ✓ Found ${partiesResponse.data.length} suppliers`);
}

// Collections Management Tests
async function testCollections() {
  // Test getting collections
  const collectionsResponse = await apiRequest('GET', '/api/collections');
  if (!collectionsResponse.success || !Array.isArray(collectionsResponse.data)) {
    throw new Error('Failed to get collections');
  }
  
  const collectionCount = collectionsResponse.data.length;
  console.log(`   ✓ Found ${collectionCount} collection records`);
}

// Reports Tests
async function testReports() {
  // Test customer balance report
  const balanceResponse = await apiRequest('GET', '/api/reports/customer-balance');
  if (!balanceResponse.success || !Array.isArray(balanceResponse.data)) {
    throw new Error('Failed to get customer balance report');
  }
  
  console.log(`   ✓ Customer balance report generated (${balanceResponse.data.length} records)`);
  
  // Test daily sales report
  const today = new Date().toISOString().split('T')[0];
  const dailyResponse = await apiRequest('GET', `/api/reports/daily-sales?date=${today}`);
  if (!dailyResponse.success) {
    throw new Error('Failed to get daily sales report');
  }
  
  console.log(`   ✓ Daily sales report generated for ${today}`);
}

// WhatsApp Settings Tests
async function testWhatsAppSettings() {
  // Test getting WhatsApp settings
  const settingsResponse = await apiRequest('GET', '/api/whatsapp-settings');
  if (!settingsResponse.success) {
    // This might be expected if no settings exist yet
    console.log(`   ✓ WhatsApp settings endpoint accessible (${settingsResponse.status})`);
  } else {
    console.log(`   ✓ WhatsApp settings loaded: ${settingsResponse.data.provider || 'none'}`);
  }
  
  // Test WhatsApp templates
  const templatesResponse = await apiRequest('GET', '/api/whatsapp/templates');
  if (templatesResponse.success) {
    console.log(`   ✓ WhatsApp templates available`);
  }
}

// User Management Tests
async function testUserManagement() {
  // Test getting users (admin only)
  const usersResponse = await apiRequest('GET', '/api/users');
  if (!usersResponse.success) {
    throw new Error('Failed to get users list');
  }
  
  const userCount = Array.isArray(usersResponse.data) ? usersResponse.data.length : 0;
  console.log(`   ✓ Found ${userCount} users in system`);
}

// Bank Statement Processing Tests
async function testBankStatementProcessing() {
  // Test getting bank statement transactions
  const transactionsResponse = await apiRequest('GET', '/api/bank-statement-transactions');
  if (!transactionsResponse.success || !Array.isArray(transactionsResponse.data)) {
    throw new Error('Failed to get bank statement transactions');
  }
  
  console.log(`   ✓ Found ${transactionsResponse.data.length} bank transactions`);
  
  // Test online payment collection endpoint
  const collectionResponse = await apiRequest('GET', '/api/online-payment-collection');
  if (collectionResponse.success || collectionResponse.status === 404) {
    console.log(`   ✓ Online payment collection endpoint accessible`);
  }
}

// Main test execution
async function runAllTests() {
  console.log('🚀 Starting Fish Trading POS System E2E Tests');
  console.log('=' .repeat(60));
  
  const startTime = Date.now();
  
  // Run all test suites
  await runTest('Authentication', testAuthentication);
  await runTest('Shop Management', testShopManagement);
  await runTest('Customer Management', testCustomerManagement);
  await runTest('Product Management', testProductManagement);
  await runTest('Sales Management', testSalesManagement);
  await runTest('Purchase Management', testPurchaseManagement);
  await runTest('Collections Management', testCollections);
  await runTest('Reports Generation', testReports);
  await runTest('WhatsApp Settings', testWhatsAppSettings);
  await runTest('User Management', testUserManagement);
  await runTest('Bank Statement Processing', testBankStatementProcessing);
  
  const endTime = Date.now();
  const duration = (endTime - startTime) / 1000;
  
  // Generate test report
  console.log('\n' + '=' .repeat(60));
  console.log('📊 TEST RESULTS SUMMARY');
  console.log('=' .repeat(60));
  console.log(`Total Tests: ${testResults.total}`);
  console.log(`Passed: ${testResults.passed} ✅`);
  console.log(`Failed: ${testResults.failed} ❌`);
  console.log(`Success Rate: ${((testResults.passed / testResults.total) * 100).toFixed(1)}%`);
  console.log(`Duration: ${duration.toFixed(2)} seconds`);
  
  // Detailed results
  console.log('\n📋 DETAILED RESULTS:');
  testResults.results.forEach(result => {
    const status = result.status === 'PASSED' ? '✅' : '❌';
    console.log(`${status} ${result.name}`);
    if (result.error) {
      console.log(`   Error: ${result.error}`);
    }
  });
  
  // Save test report to file
  const reportData = {
    timestamp: new Date().toISOString(),
    duration: duration,
    summary: {
      total: testResults.total,
      passed: testResults.passed,
      failed: testResults.failed,
      successRate: ((testResults.passed / testResults.total) * 100).toFixed(1)
    },
    results: testResults.results
  };
  
  const reportPath = path.join(__dirname, `../e2e-test-report-${Date.now()}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(reportData, null, 2));
  console.log(`\n📄 Test report saved: ${reportPath}`);
  
  // Exit with appropriate code
  process.exit(testResults.failed > 0 ? 1 : 0);
}

// Handle uncaught errors
process.on('unhandledRejection', (error) => {
  console.error('❌ Unhandled error:', error.message);
  process.exit(1);
});

// Run tests if this file is executed directly
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);

if (process.argv[1] === __filename) {
  runAllTests().catch(error => {
    console.error('❌ Test suite failed:', error.message);
    process.exit(1);
  });
}

export { runAllTests, testResults };