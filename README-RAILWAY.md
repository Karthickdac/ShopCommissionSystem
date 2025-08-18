# Fish Trading POS - Railway Deployment

A comprehensive Fish Trading Point of Sale system built for Tamil fish trading businesses.

## Features
- Multi-shop management with role-based access
- Tamil language support for bills and reports
- WhatsApp bill notifications
- Inventory and supplier management
- Customer balance tracking
- Daily sales consolidation
- Mobile-first responsive design

## Tech Stack
- **Frontend**: React + TypeScript + Tailwind CSS
- **Backend**: Node.js + Express + TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **Authentication**: Passport.js with session management
- **Deployment**: Railway (TypeScript native)

## Railway Deployment

This project is optimized for Railway deployment with zero configuration needed.

### Prerequisites
- GitHub account
- Railway account (free tier available)

### Deploy Steps
1. Upload this code to GitHub repository
2. Connect repository to Railway
3. Add PostgreSQL service
4. Set environment variables
5. Deploy automatically

### Environment Variables
```
NODE_ENV=production
SESSION_SECRET=your-secure-session-secret
DATABASE_URL=auto-provided-by-railway-postgresql
```

### Optional Integrations
```
MTECH_API_KEY=for-whatsapp-notifications
GUPSHUP_API_KEY=alternative-whatsapp-provider
SENDGRID_API_KEY=for-email-notifications
```

## Project Structure
```
├── client/          # React frontend
├── server/          # Express backend
├── shared/          # Shared types and schemas
├── package.json     # Railway-optimized configuration
├── railway.toml     # Railway deployment config
└── tsconfig.json    # TypeScript configuration
```

## Railway Benefits
- Native TypeScript support
- Automatic deployments from GitHub
- Built-in PostgreSQL integration
- Zero configuration deployment
- Excellent logging and monitoring

## Support
The Fish Trading POS is production-ready and tested. Railway's TypeScript-native platform ensures smooth deployment without configuration issues.

## License
Private - Fish Trading Business Software