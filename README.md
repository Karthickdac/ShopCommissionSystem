# Fish Trading POS System

A comprehensive fish trading Point of Sale system with advanced financial processing capabilities, focusing on robust transaction management and comprehensive business intelligence.

## Features

- **Multi-language Support**: Tamil and English interface
- **Role-based Access Control**: Admin, accountant, cashier, and salesman roles
- **Comprehensive Management**: Customers, suppliers, inventory, sales, and reporting
- **Modern Tech Stack**: React, TypeScript, Express.js, PostgreSQL
- **Mobile-first Design**: Responsive interface for all devices
- **WhatsApp Integration**: Automated notifications and bill sharing

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```

2. Set up environment variables:
   ```bash
   cp .env.example .env
   # Edit .env with your database credentials
   ```

3. Set up database:
   ```bash
   npm run db:push
   ```

4. Start development server:
   ```bash
   npm run dev
   ```

5. Access the application at `http://localhost:5000`

## Deployment

This application is configured for easy deployment on modern platforms like Render, Railway, or Vercel.

See deployment configuration files:
- `render.yaml` - Render platform configuration
- `Procfile` - Process configuration

## Tech Stack

- **Frontend**: React 18, TypeScript, Tailwind CSS, shadcn/ui
- **Backend**: Express.js, Node.js
- **Database**: PostgreSQL with Drizzle ORM
- **Authentication**: Passport.js with session-based auth
- **State Management**: TanStack Query

## Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run db:push` - Push database schema changes