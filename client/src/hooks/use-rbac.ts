import React, { useMemo } from 'react';
import { useAuth } from './use-auth';
import { hasPermission, hasAnyPermission, hasAllPermissions, getUserPermissions, ROUTE_PERMISSIONS, FEATURE_PERMISSIONS, ROLE_INFO, type Permission, type UserRole } from '@shared/rbac';

export function useRBAC() {
  const { user } = useAuth();
  
  const userRole = user?.role as UserRole;
  
  // Memoize permissions to avoid recalculation
  const permissions = useMemo(() => {
    if (!userRole) return [];
    return getUserPermissions(userRole);
  }, [userRole]);
  
  // Check if user has a specific permission
  const can = useMemo(() => (permission: Permission): boolean => {
    if (!userRole) return false;
    return hasPermission(userRole, permission);
  }, [userRole]);
  
  // Check if user has any of the specified permissions
  const canAny = useMemo(() => (permissions: Permission[]): boolean => {
    if (!userRole) return false;
    return hasAnyPermission(userRole, permissions);
  }, [userRole]);
  
  // Check if user has all of the specified permissions
  const canAll = useMemo(() => (permissions: Permission[]): boolean => {
    if (!userRole) return false;
    return hasAllPermissions(userRole, permissions);
  }, [userRole]);
  
  // Check if user can access a specific route
  const canAccessRoute = useMemo(() => (route: string): boolean => {
    if (!userRole) return false;
    const requiredPermissions = ROUTE_PERMISSIONS[route];
    if (!requiredPermissions) return true; // Allow access if no specific permissions required
    return hasAnyPermission(userRole, requiredPermissions);
  }, [userRole]);
  
  // Feature-based permission checks
  const features = useMemo(() => ({
    canViewAllSales: canAll([...FEATURE_PERMISSIONS.canViewAllSales]),
    canDeleteSales: canAll([...FEATURE_PERMISSIONS.canDeleteSales]),
    canManageUsers: canAll([...FEATURE_PERMISSIONS.canManageUsers]),
    canExportPDF: canAll([...FEATURE_PERMISSIONS.canExportPDF]),
    canManageMasters: canAll([...FEATURE_PERMISSIONS.canManageMasters]),
    canViewFinancialReports: canAll([...FEATURE_PERMISSIONS.canViewFinancialReports]),
    canManageSupplierPayments: canAll([...FEATURE_PERMISSIONS.canManageSupplierPayments]),
    canAccessAdminFeatures: canAll([...FEATURE_PERMISSIONS.canAccessAdminFeatures]),
  }), [canAll]);
  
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
    isSalesman: userRole === 'salesman'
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