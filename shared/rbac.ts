// Role-Based Access Control (RBAC) System
// Defines permissions and access levels for different user roles

// 'platform_admin' is the SaaS platform operator. Legacy 'super_admin' /
// 'superadmin' rows mean the same thing and are labelled Platform Admin.
// Tenant (business) roles never include a platform role.
export type UserRole = 'platform_admin' | 'superadmin' | 'super_admin' | 'admin' | 'manager' | 'accountant' | 'cashier' | 'salesman' | 'purchase' | 'collection' | 'viewer';
export type TenantRole = 'admin' | 'manager' | 'accountant' | 'cashier' | 'salesman' | 'purchase' | 'collection' | 'viewer';
export const TENANT_ROLES: TenantRole[] = ['admin', 'manager', 'cashier', 'purchase', 'collection', 'accountant', 'viewer', 'salesman'];
export const isPlatformRole = (role?: string | null): boolean =>
  role === 'platform_admin' || role === 'super_admin' || role === 'superadmin';

export type Permission = 
  // Sales permissions
  | 'sales.create'
  | 'sales.read'
  | 'sales.update' 
  | 'sales.delete'
  | 'sales.view_all'
  | 'sales.voice_pos'
  | 'sales.ocr_sales'
  | 'sales.combined_sales'
  
  // Inventory permissions
  | 'inventory.purchase'
  | 'inventory.vouchers'
  | 'inventory.ocr_purchase'
  | 'inventory.masters'
  | 'inventory.templates'
  | 'inventory.bills'
  | 'inventory.stock'
  | 'inventory.stock_manage'
  
  // Finance permissions
  | 'finance.collections'
  | 'finance.reports'
  | 'finance.view_all_financial'
  | 'finance.supplier_payments'
  | 'finance.customer_statements'
  
  // Administration permissions
  | 'admin.users'
  | 'admin.shop_settings'
  | 'admin.system_config'
  | 'admin.backup_restore'
  | 'admin.view_logs'
  
  // Master data permissions
  | 'masters.customers'
  | 'masters.suppliers'
  | 'masters.products'
  | 'masters.places'
  | 'masters.create'
  | 'masters.update'
  | 'masters.delete'
  
  // Report permissions
  | 'reports.sales'
  | 'reports.purchase'
  | 'reports.financial'
  | 'reports.customer_wise'
  | 'reports.item_wise'
  | 'reports.party_wise'
  | 'reports.export_pdf'
  | 'admin.billing'
  | 'admin.business_settings'
  | 'platform.console';

// Role definitions with their permissions
export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  platform_admin: [
    // Platform Admin - SaaS operator, all tenants (support view is audited server-side)
    'sales.create', 'sales.read', 'sales.update', 'sales.delete', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills', 'inventory.stock', 'inventory.stock_manage',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'admin.users', 'admin.shop_settings', 'admin.system_config',
    'admin.backup_restore', 'admin.view_logs',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update', 'masters.delete',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf', 'admin.billing', 'admin.business_settings', 'platform.console'
  ],

  superadmin: [
    // Legacy platform role - same permissions as platform_admin
    'sales.create', 'sales.read', 'sales.update', 'sales.delete', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills', 'inventory.stock', 'inventory.stock_manage',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'admin.users', 'admin.shop_settings', 'admin.system_config',
    'admin.backup_restore', 'admin.view_logs',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update', 'masters.delete',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf', 'admin.billing', 'admin.business_settings', 'platform.console'
  ],

  super_admin: [
    // Full access to everything including system administration
    'sales.create', 'sales.read', 'sales.update', 'sales.delete', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills', 'inventory.stock', 'inventory.stock_manage',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'admin.users', 'admin.shop_settings', 'admin.system_config',
    'admin.backup_restore', 'admin.view_logs',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update', 'masters.delete',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf', 'admin.billing', 'admin.business_settings', 'platform.console'
  ],
  
  admin: [
    // Full access to everything
    'sales.create', 'sales.read', 'sales.update', 'sales.delete', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills', 'inventory.stock', 'inventory.stock_manage',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'admin.users', 'admin.shop_settings', 'admin.system_config',
    'admin.backup_restore', 'admin.view_logs',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update', 'masters.delete',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf', 'admin.billing', 'admin.business_settings'
  ],
  
  manager: [
    // Manager has most permissions except system config
    'sales.create', 'sales.read', 'sales.update', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills', 'inventory.stock', 'inventory.stock_manage',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'admin.users', 'admin.shop_settings',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf'
  ],
  
  accountant: [
    // Financial management focused
    'sales.read', 'sales.view_all',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase', 'inventory.bills', 'inventory.stock',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf'
  ],
  
  cashier: [
    // Sales focused with limited access
    'sales.create', 'sales.read', 'sales.voice_pos', 'sales.combined_sales',
    'inventory.masters', 'inventory.stock', // Read-only masters access
    'finance.collections', // Can record collections
    'masters.customers', // Can view customers
    'reports.sales', 'reports.customer_wise', 'reports.export_pdf'
  ],
  
  salesman: [
    // Sales and customer management
    'sales.create', 'sales.read', 'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.masters', 'inventory.stock', // Read-only masters access
    'finance.collections', // Can record collections
    'masters.customers', 'masters.create', 'masters.update', // Customer management
    'reports.sales', 'reports.customer_wise', 'reports.export_pdf'
  ],
  purchase: [
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase', 'inventory.bills', 'inventory.stock', 'inventory.stock_manage',
    'masters.suppliers', 'masters.products', 'masters.create', 'masters.update',
    'reports.purchase', 'reports.party_wise', 'reports.export_pdf'
  ],
  collection: [
    'finance.collections', 'finance.customer_statements',
    'masters.customers', 'reports.customer_wise', 'reports.export_pdf'
  ],
  viewer: [
    'sales.read', 'masters.customers', 'reports.sales', 'inventory.stock'
  ]
};

// Helper functions for permission checking
export function hasPermission(userRole: UserRole, permission: Permission): boolean {
  return (ROLE_PERMISSIONS[userRole] ?? []).includes(permission);
}

export function hasAnyPermission(userRole: UserRole, permissions: Permission[]): boolean {
  return permissions.some(permission => hasPermission(userRole, permission));
}

export function hasAllPermissions(userRole: UserRole, permissions: Permission[]): boolean {
  return permissions.every(permission => hasPermission(userRole, permission));
}

export function getUserPermissions(userRole: UserRole): Permission[] {
  return ROLE_PERMISSIONS[userRole] || [];
}

// Route-based permissions mapping
export const ROUTE_PERMISSIONS: Record<string, Permission[]> = {
  '/': ['sales.read'],
  '/pos': ['sales.create'],
  '/individual-sale': ['sales.create'],
  '/bulk-sale': ['sales.create'],
  '/sales-bills-management': ['inventory.bills'],
  '/print-bills': ['inventory.bills'],
  '/collection': ['finance.collections'],
  '/online-payment-collection': ['finance.collections'],
  '/purchase-voucher': ['inventory.vouchers'],
  '/purchase-voucher-management': ['inventory.vouchers'],
  '/supplier-bill': ['inventory.purchase'],
  '/supplier-bills-management': ['inventory.purchase'],
  '/supplier-payments': ['finance.supplier_payments'],
  '/payment-links': ['finance.collections'],
  '/collection-calls': ['finance.collections'],
  '/expenses': ['finance.view_all_financial'],
  '/reports': ['finance.reports'],
  '/staff': ['admin.users'],
  '/vehicles': ['inventory.purchase'],
  '/stock': ['inventory.stock'],
  '/masters': ['inventory.masters'],
  '/templates': ['inventory.templates'],
  '/settings/whatsapp': ['finance.view_all_financial'],
  '/whatsapp/connection': ['finance.view_all_financial'],
  '/whatsapp/templates': ['finance.view_all_financial'],
  '/whatsapp/notifications': ['finance.view_all_financial'],
  '/whatsapp/log': ['finance.view_all_financial'],
  '/admin/shops': ['admin.shop_settings'],
  '/admin/users': ['admin.users'],
  '/billing': ['admin.billing'],
  '/settings/business': ['admin.business_settings'],
  '/onboarding': ['admin.business_settings'],
  '/platform': ['platform.console']
};

// Feature-based permissions
export const FEATURE_PERMISSIONS = {
  canViewAllSales: ['sales.view_all'],
  canDeleteSales: ['sales.delete'],
  canManageUsers: ['admin.users'],
  canExportPDF: ['reports.export_pdf'],
  canManageMasters: ['masters.create', 'masters.update', 'masters.delete'],
  canViewFinancialReports: ['finance.view_all_financial'],
  canManageSupplierPayments: ['finance.supplier_payments'],
  canAccessAdminFeatures: ['admin.shop_settings', 'admin.system_config']
} as const;

// Role display information
export const ROLE_INFO: Record<UserRole, { 
  label: string; 
  labelTamil: string; 
  description: string; 
  descriptionTamil: string;
  color: string;
}> = {
  admin: {
    label: 'Shop Admin',
    labelTamil: 'நிர்வாகி',
    description: 'Full access to this business and its shops',
    descriptionTamil: 'இந்த வணிகம் மற்றும் கடைகளுக்கு முழு அணுகல்',
    color: 'bg-red-100 text-red-800'
  },
  accountant: {
    label: 'Accountant',
    labelTamil: 'கணக்காளர்',
    description: 'Financial management and reporting',
    descriptionTamil: 'நிதி மேலாண்மை மற்றும் அறிக்கையிடல்',
    color: 'bg-blue-100 text-blue-800'
  },
  cashier: {
    label: 'Cashier',
    labelTamil: 'காசாளர்',
    description: 'Sales transactions and collections',
    descriptionTamil: 'விற்பனை பரிவர்த்தனைகள் மற்றும் வசூல்',
    color: 'bg-green-100 text-green-800'
  },
  salesman: {
    label: 'Salesman',
    labelTamil: 'விற்பனையாளர்',
    description: 'Sales and customer management',
    descriptionTamil: 'விற்பனை மற்றும் வாடிக்கையாளர் நிர்வாகம்',
    color: 'bg-yellow-100 text-yellow-800'
  },
  purchase: { label: 'Purchase', labelTamil: 'கொள்முதல்', description: 'Purchases and supplier bills', descriptionTamil: 'கொள்முதல் மற்றும் சப்ளையர் பில்', color: 'bg-amber-100 text-amber-800' },
  collection: { label: 'Collection', labelTamil: 'வசூல்', description: 'Customer collections and balances', descriptionTamil: 'வசூல் மற்றும் இருப்பு', color: 'bg-sky-100 text-sky-800' },
  viewer: { label: 'Viewer', labelTamil: 'பார்வையாளர்', description: 'Read-only access', descriptionTamil: 'படிக்க மட்டும்', color: 'bg-slate-100 text-slate-700' },
  platform_admin: {
    label: 'Platform Admin',
    labelTamil: 'பிளாட்ஃபார்ம் நிர்வாகி',
    description: 'Platform operator — all businesses (support view)',
    descriptionTamil: 'பிளாட்ஃபார்ம் நிர்வாகி — அனைத்து வணிகங்களும்',
    color: 'bg-purple-100 text-purple-800'
  },
  superadmin: {
    label: 'Platform Admin',
    labelTamil: 'சூப்பர் ஆட்மின்',
    description: 'Platform operator — all businesses (support view)',
    descriptionTamil: 'முழு அமைப்பு நிர்வாகம் மற்றும் அனைத்து கடை அணுகல்',
    color: 'bg-purple-100 text-purple-800'
  },
  super_admin: {
    label: 'Platform Admin',
    labelTamil: 'சூப்பர் நிர்வாகி',
    description: 'Full system access and management',
    descriptionTamil: 'முழு அமைப்பு அணுகல் மற்றும் நிர்வாகம்',
    color: 'bg-indigo-100 text-indigo-800'
  },
  manager: {
    label: 'Manager',
    labelTamil: 'மேலாளர்',
    description: 'Shop management and operations',
    descriptionTamil: 'கடை நிர்வாகம் மற்றும் செயல்பாடுகள்',
    color: 'bg-orange-100 text-orange-800'
  }
};