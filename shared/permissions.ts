// Role-based permissions system for multi-branch support

export const PERMISSIONS = {
  // Branch Management
  'shop.view': 'View shop details',
  'shop.create': 'Create new shops',
  'shop.edit': 'Edit shop information',
  'shop.delete': 'Delete shops',
  'shop.settings': 'Manage shop settings',
  
  // User Management
  'users.view': 'View users',
  'users.create': 'Create new users',
  'users.edit': 'Edit user information',
  'users.delete': 'Delete users',
  'users.roles': 'Manage user roles and permissions',
  
  // Sales
  'sales.view': 'View sales data',
  'sales.create': 'Create sales entries',
  'sales.edit': 'Edit sales entries',
  'sales.delete': 'Delete sales entries',
  'sales.pos': 'Access POS system',
  'sales.voice': 'Use voice POS',
  'sales.ocr': 'Use OCR sales entry',
  
  // Purchases
  'purchases.view': 'View purchase data',
  'purchases.create': 'Create purchase entries',
  'purchases.edit': 'Edit purchase entries',
  'purchases.delete': 'Delete purchase entries',
  'purchases.vouchers': 'Manage purchase vouchers',
  'purchases.bills': 'Generate supplier bills',
  
  // Inventory
  'inventory.view': 'View inventory',
  'inventory.manage': 'Manage inventory levels',
  'inventory.products': 'Manage products',
  'inventory.parties': 'Manage suppliers/parties',
  
  // Finance
  'finance.view': 'View financial data',
  'finance.collections': 'Manage collections',
  'finance.payments': 'Process payments',
  'finance.reports': 'Generate financial reports',
  'finance.accounting': 'Access accounting features',
  
  // Reports
  'reports.sales': 'Generate sales reports',
  'reports.purchase': 'Generate purchase reports',
  'reports.financial': 'Generate financial reports',
  'reports.export': 'Export reports',
  
  // System
  'system.admin': 'System administration',
  'system.templates': 'Manage templates',
  'system.backup': 'Backup and restore',
  'system.logs': 'View system logs',
  'billing.view': 'View subscription and billing',
  'billing.manage': 'Manage subscription and plan',
  'business.settings': 'Manage business profile and branding',
  'platform.console': 'Access the platform admin console',
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  // Platform operator (legacy super_admin rows mean the same).
  platform_admin: Object.keys(PERMISSIONS) as Permission[],
  super_admin: Object.keys(PERMISSIONS) as Permission[],
  superadmin: Object.keys(PERMISSIONS) as Permission[],
  
  admin: [
    'shop.view', 'shop.edit', 'shop.settings',
    'users.view', 'users.create', 'users.edit', 'users.roles',
    'sales.view', 'sales.create', 'sales.edit', 'sales.pos', 'sales.voice', 'sales.ocr',
    'purchases.view', 'purchases.create', 'purchases.edit', 'purchases.vouchers', 'purchases.bills',
    'inventory.view', 'inventory.manage', 'inventory.products', 'inventory.parties',
    'finance.view', 'finance.collections', 'finance.payments', 'finance.reports', 'finance.accounting',
    'reports.sales', 'reports.purchase', 'reports.financial', 'reports.export',
    'system.templates', 'system.backup',
    'billing.view', 'billing.manage', 'business.settings',
  ],
  
  manager: [
    'shop.view',
    'users.view',
    'sales.view', 'sales.create', 'sales.edit', 'sales.pos', 'sales.voice', 'sales.ocr',
    'purchases.view', 'purchases.create', 'purchases.edit', 'purchases.vouchers', 'purchases.bills',
    'inventory.view', 'inventory.manage', 'inventory.products', 'inventory.parties',
    'finance.view', 'finance.collections', 'finance.payments', 'finance.reports',
    'reports.sales', 'reports.purchase', 'reports.financial', 'reports.export',
  ],
  
  accountant: [
    'shop.view',
    'sales.view',
    'purchases.view', 'purchases.bills',
    'inventory.view',
    'finance.view', 'finance.collections', 'finance.payments', 'finance.reports', 'finance.accounting',
    'reports.sales', 'reports.purchase', 'reports.financial', 'reports.export',
  ],
  
  cashier: [
    'shop.view',
    'sales.view', 'sales.create', 'sales.pos', 'sales.voice',
    'inventory.view',
    'finance.collections',
  ],
  
  purchase: ['shop.view','purchases.view','purchases.create','purchases.edit','purchases.vouchers','purchases.bills','inventory.view','inventory.parties','reports.purchase'],
  collection: ['shop.view','sales.view','finance.collections','reports.sales'],
  viewer: ['shop.view','sales.view','inventory.view'],
  salesman: [
    'shop.view',
    'sales.view', 'sales.create', 'sales.pos',
    'inventory.view',
    'finance.collections',
  ],
};

export function hasPermission(userRole: string, userPermissions: string[], permission: Permission): boolean {
  // Check if user has explicit permission
  if (userPermissions.includes(permission)) {
    return true;
  }
  
  // Check role-based permissions
  const rolePermissions = ROLE_PERMISSIONS[userRole] || [];
  return rolePermissions.includes(permission);
}

export function hasAnyPermission(userRole: string, userPermissions: string[], permissions: Permission[]): boolean {
  return permissions.some(permission => hasPermission(userRole, userPermissions, permission));
}

export function getUserPermissions(userRole: string, userPermissions: string[]): Permission[] {
  const rolePermissions = ROLE_PERMISSIONS[userRole] || [];
  const allPermissions = new Set([...rolePermissions, ...userPermissions as Permission[]]);
  return Array.from(allPermissions);
}

export function canAccessShop(user: { shopId: number | null, canAccessMultipleShops: boolean, accessibleShopIds: number[], isPlatformAdmin?: boolean, tenantId?: number | null }, shopId: number): boolean {
  // Platform admin can access all shops (support view; audited server-side).
  // Tenant users are additionally scoped to their tenant server-side.
  if (user.isPlatformAdmin) return true;
  if (user.canAccessMultipleShops && user.accessibleShopIds.length === 0) {
    return true;
  }
  
  // User's primary shop
  if (user.shopId === shopId) {
    return true;
  }
  
  // Additional accessible shops
  if (user.canAccessMultipleShops && user.accessibleShopIds.includes(shopId)) {
    return true;
  }
  
  return false;
}