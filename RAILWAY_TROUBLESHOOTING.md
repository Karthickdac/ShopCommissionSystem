# Railway Deployment Troubleshooting

## Common Issues and Fixes

### 1. Application Not Starting
**Check Railway logs for these specific errors:**

#### Database Connection Issues
```
Error: DATABASE_URL must be set
```
**Fix**: Add PostgreSQL service in Railway dashboard

#### Port Configuration
```
Error: Port not available
```
**Fix**: Railway auto-assigns PORT, ensure your app uses `process.env.PORT`

#### TypeScript/tsx Issues
```
Error: Cannot find module 'tsx'
```
**Fix**: Ensure tsx is in dependencies, not devDependencies

### 2. Environment Variables Missing
**Required Variables:**
- `DATABASE_URL` (auto-provided by PostgreSQL service)
- `NODE_ENV=production`
- `SESSION_SECRET=your-secure-key`

### 3. Build Failures
**Common Causes:**
- Missing dependencies
- TypeScript compilation errors
- Incorrect start command

### 4. Database Not Connected
**Steps to Fix:**
1. Add PostgreSQL service in Railway
2. Verify DATABASE_URL is automatically set
3. Check database connection in logs

## Quick Diagnostic Steps

### Check Railway Logs
1. Go to Railway dashboard
2. Click your project
3. Go to "Deployments" tab
4. Click latest deployment
5. Check build and runtime logs

### Verify Services
- **Web Service**: Should show "Running"
- **PostgreSQL**: Should show "Running"
- **Environment Variables**: Check all are set

### Test Database Connection
Look for these success indicators in logs:
```
✅ Database connected
✅ Server listening on port 5000
✅ Express server ready
```

## Immediate Fixes

### If App Shows Error Page
1. Check environment variables are set
2. Verify PostgreSQL service is running
3. Check for TypeScript compilation errors

### If App Won't Load
1. Verify deployment completed successfully
2. Check public URL is correct
3. Look for startup errors in logs

### If Database Errors
1. Ensure PostgreSQL service is added
2. Verify DATABASE_URL environment variable
3. Check database schema deployment