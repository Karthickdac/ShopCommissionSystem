# Replit Configuration

## Overview
This project is a fish trading management system designed to streamline POS sales, inventory management, customer relationship management, and financial reporting. It supports bilingual operation (English and Tamil) and caters to various user roles including cashiers, accountants, salesmen, and administrators. The system provides a comprehensive, modern web application solution, migrating from a legacy desktop system, offering enhanced analytics, real-time financial calculations, and cloud-based data storage. Its ambition is to provide a complete, integrated platform for fish trading businesses.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture
The application employs a monorepo structure, separating client, server, and shared components.

### Core Technologies
- **Frontend**: React with TypeScript, Vite, shadcn/ui (Radix UI), Tailwind CSS, TanStack Query, Wouter, React Hook Form (Zod validation).
- **Backend**: Express.js with TypeScript, Node.js, Drizzle ORM.
- **Database**: PostgreSQL (Neon serverless)
- **Authentication**: Passport.js (local strategy, session-based)

### Frontend Architecture
- Component-based React application with responsive, mobile-first design.
- Hierarchical sidebar navigation with internationalization support for English and Tamil.
- Custom language context and comprehensive shadcn/ui component library.
- TanStack Query for server state management and caching.

### Backend Architecture
- RESTful API with modular file structure for routes, storage, and authentication.
- Session-based authentication with Passport.js.
- Drizzle ORM for type-safe database operations.
- Centralized error handling.

### Database Schema
Key entities include Users (with role management), Places, Parties (suppliers/partners), Customers (with credit and place association), Products (bilingual names), Purchases, Sales, and Collections. The system supports a voucher-based workflow for inventory control.

### Data Flow
Authentication via Passport.js, REST API calls from frontend to backend, Drizzle ORM for PostgreSQL interactions. TanStack Query manages frontend state; manual refetching ensures data synchronization. Sales are restricted to products and parties with existing purchase records.

### Key Architectural Decisions
- **Monorepo**: Facilitates code sharing, especially TypeScript types and Zod schemas.
- **Session-based Authentication**: Chosen for simplicity and server-side session management.
- **Drizzle ORM**: Provides type safety and PostgreSQL compatibility.
- **TanStack Query**: Manages complex server state with caching.
- **Bilingual Support**: Custom context-based internationalization for English/Tamil.
- **Role-Based Access Control (RBAC)**: Granular permissions for admin, accountant, cashier, and salesman roles, with dynamic sidebar navigation and protected routes.
- **Voucher-Specific Restriction System**: Inventory control is enforced through a voucher system where only products from active vouchers are available for sale.
- **Complete Sale Workflow**: Automated 3-step process for supplier bill generation, marking sales as billed, and closing associated purchase vouchers.
- **Mobile Navigation Experience**: Enhanced sidebar behavior for mobile devices, providing a native app-like user experience with auto-closing and distinct desktop/mobile layouts.
- **Template Management System**: Centralized interface for customizing bill, report, and design templates with live preview.
- **Tamil Unicode PDF Support**: Server-side PDF generation using Puppeteer with Google Fonts Tamil support, including a robust fallback transliteration system.
- **OCR Integration**: AI-powered OCR for sales entry (using Anthropic AI) and purchase receipt processing.
- **WhatsApp Bill Images**: Professional SVG-based bill image generation with readable text content, English product/customer names, dd/mm/yyyy date format, and outstanding balance display instead of bill amount.

## External Dependencies
- **Frontend**: React 18, Radix UI, Tailwind CSS, React Hook Form, Lucide React (icons).
- **Backend**: Node.js, tsx, Neon PostgreSQL, Passport.js, express-session, Zod.
- **Messaging**: MTech WhatsApp Business API (Instance ID: 688C69DADB1E2) for WhatsApp notifications.
- **AI**: Anthropic AI (for OCR functionality).
- **Deployment**: Production-ready for Hostinger VPS with automated deployment scripts, Nginx configuration, PM2 process management, and PostgreSQL database.