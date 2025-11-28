import React, { useMemo } from 'react';
import { useAuth } from './use-auth';
import { hasPermission, hasAnyPermission, hasAllPermissions, getUserPermissions, ROUTE_PERMISSIONS, FEATURE_PERMISSIONS, ROLE_INFO, type Permission, type UserRole } from '@shared/rbac';

export function useRBAC() {
  const { user } = useAuth();
  
  const userRole = user?.role as UserRole;
  const userCustomPermissions = user?.permissions || [];
  
  // Memoize permissions to avoid recalculation - combine role and custom permissions
  const permissions = useMemo(() => {
    if (!userRole) return [];
    const rolePermissions = getUserPermissions(userRole) || [];
    const customPermissions = Array.isArray(userCustomPermissions) ? userCustomPermissions as Permission[] : [];
    // Combine and deduplicate permissions
    return [...new Set([...rolePermissions, ...customPermissions])];
  }, [userRole, userCustomPermissions]);
  
  // Check if user has a specific permission (role-based OR custom assigned) - super admin/superadmin has all
  const can = useMemo(() => (permission: Permission): boolean => {
    if (!userRole) return false;
    // Super admin and superadmin roles have all permissions
    if (userRole === 'super_admin' || userRole === 'superadmin') return true;
    // Check both role-based permissions and custom assigned permissions
    const roleHasPermission = hasPermission(userRole, permission);
    const customHasPermission = userCustomPermissions.includes(permission);
    return roleHasPermission || customHasPermission;
  }, [userRole, userCustomPermissions]);
  
  // Check if user has any of the specified permissions
  const canAny = useMemo(() => (requiredPermissions: Permission[]): boolean => {
    if (!userRole) return false;
    return requiredPermissions.some(permission => can(permission));
  }, [userRole, can]);
  
  // Check if user has all of the specified permissions
  const canAll = useMemo(() => (requiredPermissions: Permission[]): boolean => {
    if (!userRole) return false;
    return requiredPermissions.every(permission => can(permission));
  }, [userRole, can]);
  
  // Check if user can access a specific route
  const canAccessRoute = useMemo(() => (route: string): boolean => {
    if (!userRole) return false;
    const requiredPermissions = ROUTE_PERMISSIONS[route];
    if (!requiredPermissions) return true; // Allow access if no specific permissions required
    return canAny(requiredPermissions);
  }, [userRole, canAny]);
  
  // Feature-based permission checks - super admin and superadmin always get everything
  const features = useMemo(() => {
    const superAdminFeatures = {
      canViewAllSales: true,
      canDeleteSales: true,
      canManageUsers: true,
      canExportPDF: true,
      canManageMasters: true,
      canViewFinancialReports: true,
      canManageSupplierPayments: true,
      canAccessAdminFeatures: true,
    };
    if (userRole === 'super_admin' || userRole === 'superadmin') return superAdminFeatures;
    return {
      canViewAllSales: canAll([...FEATURE_PERMISSIONS.canViewAllSales]),
      canDeleteSales: canAll([...FEATURE_PERMISSIONS.canDeleteSales]),
      canManageUsers: canAll([...FEATURE_PERMISSIONS.canManageUsers]),
      canExportPDF: canAll([...FEATURE_PERMISSIONS.canExportPDF]),
      canManageMasters: canAll([...FEATURE_PERMISSIONS.canManageMasters]),
      canViewFinancialReports: canAll([...FEATURE_PERMISSIONS.canViewFinancialReports]),
      canManageSupplierPayments: canAll([...FEATURE_PERMISSIONS.canManageSupplierPayments]),
      canAccessAdminFeatures: canAll([...FEATURE_PERMISSIONS.canAccessAdminFeatures]),
    };
  }, [userRole, canAll]);
  
  // Role information
  const roleInfo = useMemo(() => {
    if (!userRole) return null;
    return ROLE_INFO[userRole];
  }, [userRole]);
  
  return {
    userRole,
    permissions,
    can,
    canAny,
    canAll,
    canAccessRoute,
    features,
    roleInfo,
    isAdmin: userRole === 'admin',
    isAccountant: userRole === 'accountant',
    isCashier: userRole === 'cashier',
    isSalesman: userRole === 'salesman',
    isSuperAdmin: userRole === 'super_admin' || userRole === 'superadmin',
    isManager: userRole === 'manager'
  };
}

// Check if user has permission for a specific feature
export function checkFeaturePermission(userRole: UserRole, featureName: keyof typeof FEATURE_PERMISSIONS): boolean {
  if (!userRole) return false;
  return hasAllPermissions(userRole, [...FEATURE_PERMISSIONS[featureName]]);
}

// Hook for protecting routes
export function useRouteProtection(route: string) {
  const { canAccessRoute } = useRBAC();
  return canAccessRoute(route);
}