import type { Request, Response, NextFunction } from "express";
import { hasPermission, type Permission } from "@shared/permissions";
import { effectiveShopId, getContext, isPlatformAdmin } from "../security";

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
    return res.status(401).json({ error: "Authentication required" });
  }
  if (!(req.user as any).isActive) return res.status(403).json({ error: "Account is deactivated" });
  next();
}
export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: "Authentication required" });
    const user: any = req.user;
    if (isPlatformAdmin(user)) return next();
    if (!hasPermission(user.role, user.permissions || [], permission)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    next();
  };
}
/** Shop in the URL/query/body must be accessible in the request context
 *  (tenant-scoped by the global guard; platform only via selected shop). */
export function requireShopAccess(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Authentication required" });
  const user: any = req.user;
  const ctx = getContext();
  const raw = req.params.shopId ?? req.params.id ?? (req.query as any)?.shopId ?? (req.body as any)?.shopId;
  const shopId = raw != null ? parseInt(String(raw), 10) : effectiveShopId(req);
  if (!shopId || !Number.isFinite(shopId)) {
    return res.status(400).json({ error: "Shop ID required" });
  }
  const allowed = ctx
    ? ctx.shopId === shopId || ctx.accessibleShopIds.includes(shopId)
    : user.shopId === shopId || (user.accessibleShopIds || []).includes(shopId);
  if (!allowed) return res.status(403).json({ error: "Access denied to this shop" });
  req.currentShopId = shopId;
  next();
}
export function getCurrentUserShops(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Authentication required" });
  const ctx = getContext();
  req.userShopIds = ctx
    ? Array.from(new Set([ctx.shopId, ...ctx.accessibleShopIds].filter(Boolean) as number[]))
    : [];
  next();
}
export function requireRole(roles: string | string[]) {
  const allowedRoles = Array.isArray(roles) ? roles : [roles];
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: "Authentication required" });
    const user: any = req.user;
    if (isPlatformAdmin(user)) return next();
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: "Insufficient role permissions" });
    }
    next();
  };
}
/** Platform super-admin only (env-seeded is_platform_admin). */
export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || !isPlatformAdmin(req.user as any)) {
    return res.status(403).json({ error: "Platform admin access required" });
  }
  next();
}
export const requirePlatformAdmin = requireSuperAdmin;
export function requireShopAdmin(req: Request, res: Response, next: NextFunction) {
  const user: any = req.user;
  if (!user || !(isPlatformAdmin(user) || user.role === "admin" || user.role === "manager")) {
    return res.status(403).json({ error: "Shop admin access required" });
  }
  return requireShopAccess(req, res, next);
}
