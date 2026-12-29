import { Link, Redirect, Route } from "wouter";
import { Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { SidebarLayout } from "@/components/sidebar-layout";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { PlatformShopBanner } from "@/components/platform-shop-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/lib/language-context";
import { ROUTE_PERMISSIONS, hasAnyPermission, type UserRole } from "@shared/rbac";

export type RouteGuard = "platform" | "tenant" | "tenantAdmin";

/**
 * Authenticated route. `guard`:
 * - platform: Platform Admin only (tenant users get an explanation)
 * - tenant: tenant users only (platform admin is sent to /platform,
 *   unless they are in a support view with a selected shop)
 * - tenantAdmin: Business Admin only (billing/business pages render
 *   their own staff message, so they don't use this guard)
 * Full-screen routes (tile POS) still get the subscription banner so
 * cashiers see trial/past-due/read-only state.
 */
export function ProtectedRoute({
  path,
  component: Component,
  fullScreen = false,
  guard,
}: {
  path: string;
  component: React.ComponentType;
  fullScreen?: boolean;
  guard?: RouteGuard;
}) {
  const { user, isLoading, isPlatformAdmin, isTenantAdmin } = useAuth();
  const { t } = useLanguage();

  if (isLoading) {
    return (
      <Route path={path}>
        <div className="ent-loading min-h-screen" role="status">
          <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
          <span>{t("Loading…", "ஏற்றுகிறது…")}</span>
        </div>
      </Route>
    );
  }

  if (!user) {
    return (
      <Route path={path}>
        <Redirect to="/auth" />
      </Route>
    );
  }

  if (guard === "tenant" && isPlatformAdmin && !user.selectedShopId) {
    return (
      <Route path={path}>
        <Redirect to="/platform" />
      </Route>
    );
  }

  const routePerms = ROUTE_PERMISSIONS[path];
  const role = (user as any).role as UserRole | undefined;
  const rbacDenied = !!routePerms && !isPlatformAdmin && !isTenantAdmin && !!role && role !== "admin" && !hasAnyPermission(role, routePerms);
  const denied =
    (guard === "platform" && !isPlatformAdmin) ||
    (guard === "tenantAdmin" && !isTenantAdmin) ||
    rbacDenied;

  if (denied) {
    return (
      <Route path={path}>
        <SidebarLayout>
          <Card className="mx-auto max-w-xl">
            <CardContent className="space-y-3 p-6 text-center">
              <ShieldCheck className="mx-auto h-10 w-10 text-slate-400" />
              <p className="font-bold">
                {guard === "platform"
                  ? t("This area is for the Platform Admin only.", "இந்தப் பகுதி பிளாட்ஃபார்ம் நிர்வாகிக்கு மட்டும்.")
                  : rbacDenied ? t("You do not have permission for this page. Ask your Shop Admin.", "இந்தப் பக்கத்திற்கு உங்களுக்கு அனுமதி இல்லை. கடை நிர்வாகியிடம் கேளுங்கள்.") : t("This area is for your Business Admin.", "இந்தப் பகுதி உங்கள் வணிக நிர்வாகிக்கு மட்டும்.")}
              </p>
              <Button asChild variant="outline">
                <Link href="/">{t("Back to dashboard", "டாஷ்போர்டிற்குத் திரும்பு")}</Link>
              </Button>
            </CardContent>
          </Card>
        </SidebarLayout>
      </Route>
    );
  }

  return (
    <Route path={path}>
      {fullScreen ? (
        <div className="flex h-dvh flex-col overflow-hidden">
          <PlatformShopBanner compact />
          <SubscriptionBanner compact />
          <div className="min-h-0 flex-1 overflow-hidden [&>*]:!h-full">
            <Component />
          </div>
        </div>
      ) : (
        <SidebarLayout>
          <Component />
        </SidebarLayout>
      )}
    </Route>
  );
}
