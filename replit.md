# Overview

This is a comprehensive Fish Trading Point of Sale (POS) system built with React/TypeScript frontend and Node.js/Express backend. The application manages fish trading operations including customer management, inventory tracking, sales processing, and automated WhatsApp bill notifications. The system supports multiple shops, multi-user roles, and provides extensive reporting capabilities with Tamil language support for local fish trading businesses.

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
- **Password Security**: Scrypt-based password hashing with salt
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
- **User Roles**: Super Admin, Admin, Manager, Cashier with hierarchical permissions
- **Shop Access Control**: Users can only access data from their assigned shops
- **Session Management**: Secure session handling with database persistence
- **Permission System**: Granular permissions for different operations (view, create, edit, delete)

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
  - MTech WhatsApp API for message sending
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
- **Production Build**: Custom build script `build-production.js` handles Vite + esbuild compilation
- **Static Files**: Fixed path mismatch - files now correctly served from `server/public/`
- **Build Output**: Frontend assets (2MB), backend bundle (187KB), deployment ready
- **TypeScript Issues**: Resolved duplicate method implementations in storage layer
- **Platform Support**: Ready for Render, Railway, Heroku, Vercel, and other Node.js platforms
- **Deployment Status**: Build pipeline fixed, production-ready (August 18, 2025)