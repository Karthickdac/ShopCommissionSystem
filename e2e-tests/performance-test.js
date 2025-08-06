#!/usr/bin/env node

/**
 * Fish Trading POS System - Performance Testing
 * Load testing and performance benchmarks
 */

const axios = require('axios');
const fs = require('fs');

const BASE_URL = 'http://localhost:5000';
let sessionCookie = '';

async function loginAndGetSession() {
  try {
    const response = await axios.post(`${BASE_URL}/api/login`, {
      username: 'admin',
      password: 'password123'
    });
    
    // Extract session cookie from response headers
    const cookies = response.headers['set-cookie'];
    if (cookies) {
      sessionCookie = cookies.find(cookie => cookie.startsWith('connect.sid'));
    }
    
    return true;
  } catch (error) {
    console.error('Login failed:', error.message);
    return false;
  }
}

async function performanceTest(name, endpoint, concurrent = 10, iterations = 5) {
  console.log(`\n🔥 Performance Test: ${name}`);
  console.log(`   Concurrent requests: ${concurrent}`);
  console.log(`   Iterations per request: ${iterations}`);
  
  const results = [];
  const startTime = Date.now();
  
  // Create concurrent requests
  const promises = Array.from({ length: concurrent }, async (_, index) => {
    const requestResults = [];
    
    for (let i = 0; i < iterations; i++) {
      const requestStart = Date.now();
      
      try {
        const response = await axios.get(`${BASE_URL}${endpoint}`, {
          headers: {
            'Cookie': sessionCookie
          },
          timeout: 10000
        });
        
        const requestEnd = Date.now();
        const duration = requestEnd - requestStart;
        
        requestResults.push({
          success: true,
          duration,
          status: response.status,
          dataSize: JSON.stringify(response.data).length
        });
        
      } catch (error) {
        const requestEnd = Date.now();
        const duration = requestEnd - requestStart;
        
        requestResults.push({
          success: false,
          duration,
          error: error.message,
          status: error.response?.status || 0
        });
      }
    }
    
    return requestResults;
  });
  
  // Wait for all concurrent requests to complete
  const allResults = await Promise.all(promises);
  const flatResults = allResults.flat();
  
  const endTime = Date.now();
  const totalTime = endTime - startTime;
  
  // Calculate metrics
  const successfulRequests = flatResults.filter(r => r.success);
  const failedRequests = flatResults.filter(r => !r.success);
  
  const durations = successfulRequests.map(r => r.duration);
  const avgDuration = durations.reduce((a, b) => a + b, 0) / durations.length;
  const minDuration = Math.min(...durations);
  const maxDuration = Math.max(...durations);
  const medianDuration = durations.sort()[Math.floor(durations.length / 2)];
  
  const totalRequests = concurrent * iterations;
  const successRate = (successfulRequests.length / totalRequests) * 100;
  const requestsPerSecond = totalRequests / (totalTime / 1000);
  
  // Display results
  console.log(`   ✅ Successful requests: ${successfulRequests.length}/${totalRequests} (${successRate.toFixed(1)}%)`);
  console.log(`   ⚡ Requests per second: ${requestsPerSecond.toFixed(2)}`);
  console.log(`   📊 Response times (ms):`);
  console.log(`      Average: ${avgDuration.toFixed(2)}`);
  console.log(`      Median: ${medianDuration.toFixed(2)}`);
  console.log(`      Min: ${minDuration}`);
  console.log(`      Max: ${maxDuration}`);
  console.log(`   ⏱️ Total test time: ${totalTime}ms`);
  
  if (failedRequests.length > 0) {
    console.log(`   ❌ Failed requests: ${failedRequests.length}`);
    const errorCounts = {};
    failedRequests.forEach(req => {
      const key = req.error || `HTTP ${req.status}`;
      errorCounts[key] = (errorCounts[key] || 0) + 1;
    });
    Object.entries(errorCounts).forEach(([error, count]) => {
      console.log(`      ${error}: ${count}`);
    });
  }
  
  return {
    name,
    endpoint,
    concurrent,
    iterations,
    totalRequests,
    successfulRequests: successfulRequests.length,
    failedRequests: failedRequests.length,
    successRate,
    requestsPerSecond,
    avgDuration,
    medianDuration,
    minDuration,
    maxDuration,
    totalTime
  };
}

async function runPerformanceTests() {
  console.log('🚀 Starting Performance Tests for Fish Trading POS System');
  console.log('=' .repeat(70));
  
  // Login first
  console.log('🔐 Authenticating...');
  const loginSuccess = await loginAndGetSession();
  if (!loginSuccess) {
    console.error('❌ Authentication failed');
    process.exit(1);
  }
  console.log('✅ Authentication successful');
  
  const results = [];
  
  // Test critical endpoints
  results.push(await performanceTest('Dashboard Data', '/api/user', 5, 3));
  results.push(await performanceTest('Customer List', '/api/customers', 8, 4));
  results.push(await performanceTest('Product List', '/api/products', 8, 4));
  results.push(await performanceTest('Sales Data', '/api/sales', 6, 3));
  results.push(await performanceTest('Purchase Data', '/api/purchases', 6, 3));
  results.push(await performanceTest('Collections Data', '/api/collections', 5, 3));
  results.push(await performanceTest('Customer Balance Report', '/api/reports/customer-balance', 3, 2));
  
  // Generate performance report
  console.log('\n' + '=' .repeat(70));
  console.log('📈 PERFORMANCE SUMMARY');
  console.log('=' .repeat(70));
  
  const overallStats = {
    totalRequests: results.reduce((sum, r) => sum + r.totalRequests, 0),
    totalSuccessful: results.reduce((sum, r) => sum + r.successfulRequests, 0),
    totalFailed: results.reduce((sum, r) => sum + r.failedRequests, 0),
    avgRequestsPerSecond: results.reduce((sum, r) => sum + r.requestsPerSecond, 0) / results.length,
    avgResponseTime: results.reduce((sum, r) => sum + r.avgDuration, 0) / results.length
  };
  
  console.log(`Total Requests: ${overallStats.totalRequests}`);
  console.log(`Success Rate: ${((overallStats.totalSuccessful / overallStats.totalRequests) * 100).toFixed(1)}%`);
  console.log(`Average RPS: ${overallStats.avgRequestsPerSecond.toFixed(2)}`);
  console.log(`Average Response Time: ${overallStats.avgResponseTime.toFixed(2)}ms`);
  
  // Performance benchmarks
  console.log('\n📊 PERFORMANCE BENCHMARKS:');
  results.forEach(result => {
    const performance = result.avgDuration < 100 ? '🟢 Excellent' :
                      result.avgDuration < 300 ? '🟡 Good' :
                      result.avgDuration < 1000 ? '🟠 Fair' : '🔴 Poor';
    console.log(`${performance} ${result.name}: ${result.avgDuration.toFixed(2)}ms avg`);
  });
  
  // Save detailed performance report
  const reportData = {
    timestamp: new Date().toISOString(),
    overallStats,
    results,
    benchmarks: {
      excellent: '< 100ms',
      good: '100-300ms',
      fair: '300-1000ms',
      poor: '> 1000ms'
    }
  };
  
  const reportPath = `performance-report-${Date.now()}.json`;
  fs.writeFileSync(reportPath, JSON.stringify(reportData, null, 2));
  console.log(`\n📄 Performance report saved: ${reportPath}`);
  
  // Exit with status based on performance
  const hasSlowEndpoints = results.some(r => r.avgDuration > 1000);
  const hasHighFailureRate = overallStats.totalFailed / overallStats.totalRequests > 0.05;
  
  if (hasSlowEndpoints || hasHighFailureRate) {
    console.log('\n⚠️ Performance issues detected');
    process.exit(1);
  } else {
    console.log('\n✅ All performance benchmarks passed');
    process.exit(0);
  }
}

// Run performance tests
if (require.main === module) {
  runPerformanceTests().catch(error => {
    console.error('❌ Performance tests failed:', error.message);
    process.exit(1);
  });
}

module.exports = { runPerformanceTests };