import React from 'react';
import { useRBAC } from '@/hooks/use-rbac';
import { useLanguage } from '@/lib/language-context';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Shield, AlertTriangle } from 'lucide-react';
import type { Permission } from '@shared/rbac';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredPermissions: Permission[];
  fallback?: React.ReactNode;
}

export function ProtectedRoute({ children, requiredPermissions, fallback }: ProtectedRouteProps) {
  const { canAny, userRole, roleInfo } = useRBAC();
  const { t } = useLanguage();
  
  if (!canAny(requiredPermissions)) {
    if (fallback) {
      return <>{fallback}</>;
    }
    
    return (
      <div className="container mx-auto px-4 py-8">
        <Card className="max-w-md mx-auto">
          <CardHeader className="text-center">
            <div className="mx-auto w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mb-4">
              <Shield className="w-6 h-6 text-red-600" />
            </div>
            <CardTitle className="text-red-800">
              {t("Access Denied", "அணுகல் மறுக்கப்பட்டது")}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-center space-y-4">
            <div className="flex items-center justify-center gap-2 text-amber-600">
              <AlertTriangle className="w-5 h-5" />
              <span className="text-sm font-medium">
                {t("Insufficient Permissions", "போதுமான அனுమதிகள் இல்லை")}
              </span>
            </div>
            
            <div className="bg-gray-50 rounded-lg p-4 text-left">
              <div className="text-sm text-gray-600 mb-2">
                {t("Your Role", "உங்கள் பதவி")}:
              </div>
              {roleInfo && (
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${roleInfo.color}`}>
                  {t(roleInfo.label, roleInfo.labelTamil)}
                </span>
              )}
            </div>
            
            <p className="text-gray-600 text-sm">
              {t(
                "You don't have the required permissions to access this page. Please contact your administrator if you need access.",
                "இந்தப் பக்கத்தை அணுக உங்களுக்கு தேவையான அனுமதிகள் இல்லை. அணுகல் தேவைப்பட்டால் உங்கள் நிர்வாகியைத் தொடர்பு கொள்ளுங்கள்."
              )}
            </p>
            
            <div className="text-xs text-gray-500 mt-4 pt-4 border-t">
              {t("Required permissions", "தேவையான அனுமதிகள்")}: {requiredPermissions.join(", ")}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }
  
  return <>{children}</>;
}

// Component for showing/hiding elements based on permissions
interface ConditionalRenderProps {
  children: React.ReactNode;
  requiredPermissions: Permission[];
  fallback?: React.ReactNode;
}

export function ConditionalRender({ children, requiredPermissions, fallback }: ConditionalRenderProps) {
  const { canAny } = useRBAC();
  
  if (!canAny(requiredPermissions)) {
    return fallback ? <>{fallback}</> : null;
  }
  
  return <>{children}</>;
}

// Role badge component
export function RoleBadge({ className = "" }: { className?: string }) {
  const { roleInfo } = useRBAC();
  const { t } = useLanguage();
  
  if (!roleInfo) return null;
  
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${roleInfo.color} ${className}`}>
      {t(roleInfo.label, roleInfo.labelTamil)}
    </span>
  );
}