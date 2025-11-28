import { Request, Response, NextFunction } from 'express';
import { canAccessShop, hasPermission, Permission } from '@shared/permissions';

declare global {
  namespace Express {
    interface Request {
      currentShopId?: number;
      userShopIds?: number[];
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated() || !req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  next();
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Super admin and superadmin have unrestricted access to all permissions
    if (req.user.role === 'super_admin' || req.user.role === 'superadmin') {
      return next();
    }

    if (!hasPermission(req.user.role, req.user.permissions || [], permission)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    next();
  };
}

export function requireShopAccess(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  // Get shop ID from various sources
  const shopId = parseInt(req.params.shopId) || 
                 parseInt(req.query.shopId as string) || 
                 parseInt(req.body.shopId) ||
                 req.user.shopId;

  if (!shopId) {
    return res.status(400).json({ error: 'Shop ID required' });
  }

  // Super admin and superadmin can access any shop
  if (req.user.role !== 'super_admin' && req.user.role !== 'superadmin' && !canAccessShop(req.user, shopId)) {
    return res.status(403).json({ error: 'Access denied to this shop' });
  }

  req.currentShopId = shopId;
  next();
}

export function getCurrentUserShops(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const userShopIds = [req.user.shopId];
  if (req.user.canAccessMultipleShops) {
    if (req.user.accessibleShopIds.length === 0) {
      // Super admin - will be handled in route to get all shops
      req.userShopIds = [];
    } else {
      req.userShopIds = [...new Set([...userShopIds, ...req.user.accessibleShopIds])].filter(Boolean);
    }
  } else {
    req.userShopIds = userShopIds.filter(Boolean);
  }

  next();
}

export function requireRole(roles: string | string[]) {
  const allowedRoles = Array.isArray(roles) ? roles : [roles];
  
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Super admin and superadmin have unrestricted access to all roles
    if (req.user.role === 'super_admin' || req.user.role === 'superadmin') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient role permissions' });
    }

    next();
  };
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super admin access required' });
  }
  next();
}

export function requireShopAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || !['super_admin', 'admin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Shop admin access required' });
  }
  next();
}