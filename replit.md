> **LEGACY DOCUMENT — historical Replit-era notes, kept for reference only.**
> It describes an older architecture (Replit object-storage sidecar,
> `server/public/` build output, "production ready" claims) that no longer
> applies. Current truth: [README.md](README.md) for features/architecture
> and [DEPLOY.md](DEPLOY.md) for deployment (Render/Railway/Docker/VPS,
> single production path `npm run build && npm start` serving `dist/`).
> Do not follow setup or credential details below.

# Overview

**Fish Market PRO** - A comprehensive Fish Market Point of Sale (POS) system built with React/TypeScript frontend and Node.js/Express backend. The application manages fish market operations including customer management, inventory tracking, sales processing, and automated WhatsApp bill notifications. The system supports multiple shops with a dedicated Super Admin role, multi-user roles, and provides extensive reporting capabilities with Tamil language support for local fish trading businesses.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **Framework**: React with TypeScript using Vite as the build tool
- **UI Library**: Radix UI components with shadcn/ui design system
- **Styling**: Tailwind CSS with custom CSS variables for theming
- **State Management**: TanStack React Query for server state management
- **File Uploads**: Uppy.js for handling file uploads with drag-and-drop support
- **Mobile-First Design**: PWA-ready with viewport optimizations and touch gesture support

## Backend Architecture
- **Runtime**: Node.js with Express.js framework using TypeScript
- **Database ORM**: Drizzle ORM with PostgreSQL database
- **Authentication**: Passport.js with local strategy and express-session
- **Password Security**: Bcrypt-based password hashing with salt
- **Session Storage**: Database-backed session store for scalability
- **File Processing**: Sharp for image processing and Puppeteer for PDF generation
- **API Design**: RESTful endpoints with role-based access control

## Database Design
- **Primary Database**: PostgreSQL with Drizzle ORM schema definitions
- **Multi-tenant Architecture**: Shop-based data isolation with user-shop relationships
- **Core Entities**: Shops, Users, Products, Customers, Sales, Purchases, Collections, Bank Statements
- **Audit System**: Comprehensive logging for all financial transactions
- **Schema Management**: Drizzle Kit for database migrations and schema synchronization

## Authentication & Authorization
- **User Roles**: 
  - `superadmin`: Complete system administration across all shops (NEW - November 28, 2025)
  - `super_admin`: Full system access (legacy role, maintained for compatibility)
  - `admin`: Full shop-level access and management
  - `manager`: Shop management and operations
  - `accountant`: Financial management and reporting
  - `cashier`: Sales transactions and collections
  - `salesman`: Sales and customer management
- **Shop Access Control**: 
  - Super Admin automatically gets "Super" shop and can switch between any shop using dropdown
  - Regular users assigned to specific shops
- **Session Management**: Secure session handling with database persistence
- **Permission System**: Granular permissions for different operations with super admin bypass for all checks

## File Storage & Processing
- **Cloud Storage**: Google Cloud Storage integration via Replit sidecar
- **Image Processing**: Sharp library for bill image generation and processing
- **PDF Generation**: Puppeteer with Tamil font support for reports and bills
- **File Upload**: Multer middleware for handling multipart form data

# External Dependencies

## Database Services
- **PostgreSQL**: Primary database with connection pooling via postgres.js
- **Neon Database**: Serverless PostgreSQL provider for cloud deployment

## Third-party APIs
- **WhatsApp Integration**: 
  - MTech WhatsApp API for message sending (instance ID configured via MTECH_INSTANCE_ID env var)
  - Gupshup WhatsApp Business API as alternative provider
  - Template-based messaging system for bills and notifications
- **SendGrid**: Email service integration for notifications
- **Anthropic AI**: Claude API integration for advanced features

## Cloud Services
- **Google Cloud Storage**: File storage and management
- **Replit Sidecar**: Authentication and credential management for cloud services

## Payment & Communication
- **WhatsApp Business API**: Automated bill delivery and customer communication
- **UPI Integration**: Bank statement processing and transaction matching
- **SMS Gateway**: Alternative communication channel for notifications

## Development & Deployment
- **Production Build**: ✅ WORKING - Custom build script `build-production.js` handles Vite + esbuild compilation
- **Static Files**: ✅ FIXED - Files correctly served from `server/public/` with proper path mapping
- **Build Output**: ✅ OPTIMIZED - Frontend assets (2MB), backend bundle (187KB), deployment ready
- **TypeScript Issues**: ✅ RESOLVED - Fixed critical production-blocking type errors
- **API Endpoints**: ✅ COMPLETE - All routes working including shop selection endpoints
- **CSS Processing**: ✅ FIXED - PostCSS configuration added for proper Tailwind compilation
- **Platform Support**: ✅ READY - Render, Railway, Heroku, Vercel, and other Node.js platforms
- **Production Scripts**: ✅ CREATED - `build-production.js` and `start-production.js` for deployment
- **Mobile Sidebar**: ✅ WORKING - Touch events working with `ontouchstart` direct assignment approach
- **Deployment Status**: ✅ PRODUCTION READY - All build, runtime, and mobile issues resolved

# Recent Changes (November 28, 2025)

## Super Admin System Implementation
✅ **New Superadmin Role Created**:
- Added new `superadmin` role with complete unrestricted system access
- Role has all permissions for sales, inventory, finance, admin features, and reporting
- Distinct from `super_admin` legacy role but both have identical privileges

✅ **Automatic Super Shop Creation**:
- System automatically creates a shop named "Super" (Tamil: "சூப்பர்") on startup
- Super admin user linked to this shop as primary base
- Ensures super admin always has a shop context

✅ **Shop Selector Dropdown**:
- Added shop selector in top-right header (next to user info)
- Only visible to super admin users
- Allows super admin to instantly switch between shops to act as their admin
- Displays all available shops in English and Tamil names
- Selection persists in session on backend

✅ **Full Permission Access**:
- Backend middleware updated to bypass all permission checks for superadmin/super_admin
- Frontend RBAC system grants all features and permissions to super admin
- Can manage users across all shops
- Can access all admin features without restrictions

✅ **Database Schema Updated**:
- Added `superadmin` role to users table enum
- Maintains backward compatibility with existing `super_admin` role
- Database migration completed with data preservation

## Technical Implementation Details

### Backend Changes:
- **server/middleware.ts**: Updated `requireRole` to bypass role checks for superadmin/super_admin
- **server/middleware/shop-access.ts**: 
  - Updated `requirePermission` for unrestricted access
  - Updated `requireShopAccess` to allow any shop access
  - Updated `requireRole` for role bypass
- **server/routes.ts**: Added `initializeSuperAdmin()` function to auto-create Super shop and link superadmin user
- **server/auth.ts**: Added `/api/select-shop` endpoint for shop switching

### Frontend Changes:
- **client/src/hooks/use-rbac.ts**: 
  - Updated permission checks to recognize both `super_admin` and `superadmin`
  - Feature flags always return true for superadmin users
- **client/src/components/super-admin-shop-selector.tsx**: New component for shop selection dropdown
- **client/src/components/sidebar-layout.tsx**: Integrated shop selector into main header

### Database & Schema:
- **shared/schema.ts**: Added `superadmin` to role enum
- **shared/rbac.ts**: 
  - Added `superadmin` to UserRole type
  - Added role permissions for superadmin with all system permissions
  - Added role display information (English/Tamil labels and descriptions)

## Master Data Preservation
✅ All existing master data (shops, users, products, customers) has been preserved during database migrations
✅ Username uniqueness constraint maintains data integrity while allowing same usernames across different shops
✅ Session-based shop selection keeps user preferences separate from database persistence
