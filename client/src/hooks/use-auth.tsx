import { createContext, ReactNode, useContext, useMemo } from "react";
import { useQuery, useMutation, UseMutationResult } from "@tanstack/react-query";
import { apiRequest, queryClient } from "../lib/queryClient";
import {
  isPlatformUser,
  isTenantAdminUser,
  normalizeSessionUser,
  type Plan,
  type PlanFeatures,
  type PlanLimits,
  type SessionUser,
  type SubscriptionInfo,
  type TenantInfo,
  type UsageInfo,
} from "@/types/api";
import { useToast } from "@/hooks/use-toast";

export interface LoginData {
  /** Mobile, email or username. `username` kept for legacy callers. */
  identifier?: string;
  username?: string;
  password: string;
}

export interface SignupData {
  businessName: string;
  ownerName: string;
  mobile: string;
  email: string;
  password: string;
  city?: string;
  shopName?: string;
  tamilName?: string;
  tradeType?: string;
  customTradeName?: string;
}

type AuthContextType = {
  user: SessionUser | null;
  isLoading: boolean;
  error: Error | null;
  isPlatformAdmin: boolean;
  isTenantAdmin: boolean;
  tenant: TenantInfo | null;
  subscription: SubscriptionInfo | null;
  plan: Plan | null;
  features: PlanFeatures | null;
  limits: PlanLimits | null;
  usage: UsageInfo | null;
  isReadOnly: boolean;
  loginMutation: UseMutationResult<SessionUser, Error, LoginData>;
  signupMutation: UseMutationResult<SessionUser, Error, SignupData>;
  logoutMutation: UseMutationResult<void, Error, void>;
};

export const AuthContext = createContext<AuthContextType | null>(null);

async function fetchSessionUser(): Promise<SessionUser | null> {
  const res = await fetch("/api/user", { credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Failed to load session (${res.status})`);
  return normalizeSessionUser(await res.json().catch(() => null));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const { data: user, error, isLoading } = useQuery<SessionUser | null, Error>({
    queryKey: ["/api/user"],
    queryFn: fetchSessionUser,
    retry: false,
  });

  const loginMutation = useMutation({
    mutationFn: async (credentials: LoginData) => {
      const identifier = (credentials.identifier ?? credentials.username ?? "").trim();
      const res = await apiRequest(
        "POST",
        "/api/login",
        // Send both keys: new backend reads identifier, legacy reads username.
        { identifier, username: identifier, password: credentials.password },
        { suppressUnauthorizedRedirect: true },
      );
      const session = normalizeSessionUser(await res.json().catch(() => null));
      if (!session) throw new Error("Login failed");
      return session;
    },
    onSuccess: (session: SessionUser) => {
      queryClient.setQueryData(["/api/user"], session);
      // Hard reload so the session cookie + shop context apply everywhere.
      const target = isPlatformUser(session) && !session.selectedShopId ? "/platform" : "/";
      window.location.replace(target);
    },
    onError: (err: Error) => {
      toast({ title: "Login failed", description: err.message, variant: "destructive" });
    },
  });

  const signupMutation = useMutation({
    mutationFn: async (data: SignupData) => {
      const res = await apiRequest("POST", "/api/signup", data, {
        suppressUnauthorizedRedirect: true,
      });
      const session = normalizeSessionUser(await res.json().catch(() => null));
      if (!session) throw new Error("Signup failed");
      return session;
    },
    onSuccess: (session: SessionUser) => {
      queryClient.setQueryData(["/api/user"], session);
      window.location.replace("/onboarding");
    },
    // Signup page renders the error inline (incl. 409 duplicate); no toast here.
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/logout", undefined, {
        suppressUnauthorizedRedirect: true,
      });
    },
    onSuccess: () => {
      queryClient.clear();
      window.location.replace("/");
    },
    onError: (err: Error) => {
      toast({ title: "Logout failed", description: err.message, variant: "destructive" });
    },
  });

  const value = useMemo<AuthContextType>(
    () => ({
      user: user ?? null,
      isLoading,
      error,
      isPlatformAdmin: isPlatformUser(user),
      isTenantAdmin: isTenantAdminUser(user),
      tenant: user?.tenant ?? null,
      subscription: user?.subscription ?? null,
      plan: user?.plan ?? null,
      features: user?.features ?? null,
      limits: user?.limits ?? null,
      usage: user?.usage ?? null,
      isReadOnly: !!user?.isReadOnly,
      loginMutation,
      signupMutation,
      logoutMutation,
    }),
    [user, isLoading, error, loginMutation, signupMutation, logoutMutation],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
