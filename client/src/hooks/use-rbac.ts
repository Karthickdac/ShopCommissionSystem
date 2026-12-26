import { useMemo } from 'react';
import { useAuth } from './use-auth';
import {
  hasPermission, hasAllPermissions, getUserPermissions, isPlatformRole,
  ROUTE_PERMISSIONS, FEATURE_PERMISSIONS, ROLE_INFO,
  type Permission, type UserRole,
} from '@shared/rbac';

export function useRBAC() {
  const { user, isPlatformAdmin, isTenantAdmin } = useAuth();

  const userRole = user?.role as UserRole | undefined;
  const userCustomPermissions = useMemo(
    () => (Array.isArray(user?.permissions) ? user.permissions : []),
    [user?.permissions],
  );

  const permissions = useMemo(() => {
    if (!userRole) return [];
    const rolePermissions = getUserPermissions(userRole) || [];
    return Array.from(new Set([...rolePermissions, ...(userCustomPermissions as Permission[])]));
  }, [userRole, userCustomPermissions]);

  // Platform Admin (incl. legacy super_admin rows) has every permission.
  // Tenant isolation and plan gates are still enforced server-side.
  const can = useMemo(() => (permission: Permission): boolean => {
    if (!userRole) return false;
    if (isPlatformAdmin) return true;
    return hasPermission(userRole, permission) || userCustomPermissions.includes(permission);
  }, [userRole, userCustomPermissions, isPlatformAdmin]);

  const canAny = useMemo(() => (requiredPermissions: Permission[]): boolean => {
    if (!userRole) return false;
    return requiredPermissions.some((permission) => can(permission));
  }, [userRole, can]);

  const canAll = useMemo(() => (requiredPermissions: Permission[]): boolean => {
    if (!userRole) return false;
    return requiredPermissions.every((permission) => can(permission));
  }, [userRole, can]);

  const canAccessRoute = useMemo(() => (route: string): boolean => {
    if (!userRole) return false;
    if (route === '/platform') return isPlatformAdmin;
    if (route === '/billing' || route === '/settings/business' || route === '/onboarding') {
      return isTenantAdmin;
    }
    const requiredPermissions = ROUTE_PERMISSIONS[route];
    if (!requiredPermissions) return true;
    return canAny(requiredPermissions);
  }, [userRole, canAny, isPlatformAdmin, isTenantAdmin]);

  const features = useMemo(() => {
    if (isPlatformAdmin) {
      return {
        canViewAllSales: true,
        canDeleteSales: true,
        canManageUsers: true,
        canExportPDF: true,
        canManageMasters: true,
        canViewFinancialReports: true,
        canManageSupplierPayments: true,
        canAccessAdminFeatures: true,
      };
    }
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
  }, [isPlatformAdmin, canAll]);

  const roleInfo = useMemo(() => {
    if (isPlatformAdmin) return ROLE_INFO.platform_admin;
    if (!userRole) return null;
    return ROLE_INFO[userRole] ?? null;
  }, [userRole, isPlatformAdmin]);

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
    isTenantAdmin,
    isPlatformAdmin,
    isAccountant: userRole === 'accountant',
    isCashier: userRole === 'cashier',
    isSalesman: userRole === 'salesman',
    /** @deprecated Use isPlatformAdmin. Kept for untouched legacy callers. */
    isSuperAdmin: isPlatformAdmin,
    isManager: userRole === 'manager',
  };
}

export function checkFeaturePermission(userRole: UserRole, featureName: keyof typeof FEATURE_PERMISSIONS): boolean {
  if (!userRole) return false;
  if (isPlatformRole(userRole)) return true;
  return hasAllPermissions(userRole, [...FEATURE_PERMISSIONS[featureName]]);
}

export function useRouteProtection(route: string) {
  const { canAccessRoute } = useRBAC();
  return canAccessRoute(route);
}
