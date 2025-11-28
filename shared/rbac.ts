// Role-Based Access Control (RBAC) System
// Defines permissions and access levels for different user roles

export type UserRole = 'superadmin' | 'super_admin' | 'admin' | 'manager' | 'accountant' | 'cashier' | 'salesman';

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
  | 'reports.export_pdf';

// Role definitions with their permissions
export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  superadmin: [
    // Super Admin - Highest level access with all permissions across all shops
    'sales.create', 'sales.read', 'sales.update', 'sales.delete', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'admin.users', 'admin.shop_settings', 'admin.system_config',
    'admin.backup_restore', 'admin.view_logs',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update', 'masters.delete',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf'
  ],

  super_admin: [
    // Full access to everything including system administration
    'sales.create', 'sales.read', 'sales.update', 'sales.delete', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'admin.users', 'admin.shop_settings', 'admin.system_config',
    'admin.backup_restore', 'admin.view_logs',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update', 'masters.delete',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf'
  ],
  
  admin: [
    // Full access to everything
    'sales.create', 'sales.read', 'sales.update', 'sales.delete', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills',
    'finance.collections', 'finance.reports', 'finance.view_all_financial',
    'finance.supplier_payments', 'finance.customer_statements',
    'admin.users', 'admin.shop_settings', 'admin.system_config',
    'admin.backup_restore', 'admin.view_logs',
    'masters.customers', 'masters.suppliers', 'masters.products', 'masters.places',
    'masters.create', 'masters.update', 'masters.delete',
    'reports.sales', 'reports.purchase', 'reports.financial',
    'reports.customer_wise', 'reports.item_wise', 'reports.party_wise', 'reports.export_pdf'
  ],
  
  manager: [
    // Manager has most permissions except system config
    'sales.create', 'sales.read', 'sales.update', 'sales.view_all',
    'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase',
    'inventory.masters', 'inventory.templates', 'inventory.bills',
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
    'inventory.purchase', 'inventory.vouchers', 'inventory.ocr_purchase', 'inventory.bills',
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
    'inventory.masters', // Read-only masters access
    'finance.collections', // Can record collections
    'masters.customers', // Can view customers
    'reports.sales', 'reports.customer_wise', 'reports.export_pdf'
  ],
  
  salesman: [
    // Sales and customer management
    'sales.create', 'sales.read', 'sales.voice_pos', 'sales.ocr_sales', 'sales.combined_sales',
    'inventory.masters', // Read-only masters access
    'finance.collections', // Can record collections
    'masters.customers', 'masters.create', 'masters.update', // Customer management
    'reports.sales', 'reports.customer_wise', 'reports.export_pdf'
  ]
};

// Helper functions for permission checking
export function hasPermission(userRole: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[userRole].includes(permission);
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
  '/': ['sales.read'], // Dashboard
  '/pos-sale': ['sales.create'],
  '/voice-pos': ['sales.voice_pos'],
  '/ocr-sales': ['sales.ocr_sales'],
  '/combined-sales': ['sales.combined_sales'],
  '/purchase': ['inventory.purchase'],
  '/purchase-voucher': ['inventory.vouchers'],
  '/ocr-purchase': ['inventory.ocr_purchase'],
  '/masters': ['inventory.masters'],
  '/templates': ['inventory.templates'],
  '/bills': ['inventory.bills'],
  '/collection': ['finance.collections'],
  '/reports': ['finance.reports'],
  '/supplier-payments': ['finance.supplier_payments'],
  '/sales-report': ['reports.sales'],
  '/purchase-report': ['reports.purchase'],
  '/collection-report': ['reports.financial'],
  '/customer-wise-sales': ['reports.customer_wise'],
  '/item-wise-sales': ['reports.item_wise'],
  '/party-wise-purchase': ['reports.party_wise'],
  '/net-balance': ['reports.financial'],
  '/shop-management': ['admin.shop_settings']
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
    label: 'Administrator',
    labelTamil: 'நிர்வாகி',
    description: 'Full system access and management',
    descriptionTamil: 'முழு அமைப்பு அணுகல் மற்றும் நிர்வாகம்',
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
  superadmin: {
    label: 'Super Admin',
    labelTamil: 'சூப்பர் ஆட்மின்',
    description: 'Complete system administration and all shop access',
    descriptionTamil: 'முழு அமைப்பு நிர்வாகம் மற்றும் அனைத்து கடை அணுகல்',
    color: 'bg-purple-100 text-purple-800'
  },
  super_admin: {
    label: 'Super Administrator',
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