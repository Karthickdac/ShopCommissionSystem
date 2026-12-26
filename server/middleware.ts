import type { Request, Response, NextFunction } from "express";
import { isPlatformAdmin } from "./security";

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ message: "Authentication required" });
  if (!(req.user as any).isActive) return res.status(403).json({ message: "Account is deactivated" });
  next();
}
export function requireActiveUser(req: Request, res: Response, next: NextFunction) {
  return requireAuth(req, res, next);
}
export function requireRole(allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ message: "Authentication required" });
    // Platform admin bypass is explicit; legacy super roles confer nothing.
    if (isPlatformAdmin(req.user as any)) return next();
    if (!allowedRoles.includes((req.user as any).role)) {
      return res.status(403).json({ message: "Insufficient permissions" });
    }
    next();
  };
}
