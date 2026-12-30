import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  Edit, Trash2, Users, Shield, UserPlus, Settings, Key, UserCheck, UserX, Lock,
} from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { ProtectedRoute } from "@/components/protected-route";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useEntitlements } from "@/hooks/use-entitlements";
import { ApiError, apiJson } from "@/lib/queryClient";
import { isPlatformRole, normalizeList } from "@/types/api";
import type { Permission, TenantRole } from "@shared/rbac";
import { ROLE_INFO, ROLE_PERMISSIONS, TENANT_ROLES } from "@shared/rbac";
import { validatePassword } from "@shared/saas";

interface ManagedUser {
  id: number;
  username: string;
  fullName?: string | null;
  email?: string | null;
  mobile?: string | null;
  role: string;
  shopId?: number | null;
  accessibleShopIds?: number[] | null;
  canAccessMultipleShops?: boolean | null;
  isPlatformAdmin?: boolean;
  isActive: boolean;
  permissions?: Permission[] | null;
  lastLoginAt?: string | null;
  createdAt?: string | null;
}

interface ShopOption {
  id: number;
  name: string;
  tamilName?: string;
}

interface UserFormData {
  username: string;
  password: string;
  fullName: string;
  email: string;
  mobile: string;
  role: TenantRole;
  shopId?: number;
  accessibleShopIds: number[];
  isActive: boolean;
  permissions: Permission[];
}

const emptyForm: UserFormData = {
  username: "", password: "", fullName: "", email: "", mobile: "",
  role: "cashier", shopId: undefined, accessibleShopIds: [],
  isActive: true, permissions: [],
};

const isPlatformRow = (u: ManagedUser) => u.isPlatformAdmin === true || isPlatformRole(u.role);

export default function UserManagementPage() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user: currentUser, isPlatformAdmin } = useAuth();
  const ent = useEntitlements();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [createForm, setCreateForm] = useState<UserFormData>(emptyForm);
  const [editForm, setEditForm] = useState<UserFormData>(emptyForm);

  const { data: users = [], isLoading, isError } = useQuery({
    queryKey: ["/api/users"],
    queryFn: async (): Promise<ManagedUser[]> =>
      normalizeList<ManagedUser>(await apiJson("GET", "/api/users"), "users"),
  });
  const { data: shops = [] } = useQuery({
    queryKey: ["/api/shops"],
    queryFn: async (): Promise<ShopOption[]> =>
      normalizeList<ShopOption>(await apiJson("GET", "/api/shops"), "shops"),
  });

  const tenantUsers = users.filter((u) => !isPlatformRow(u));
  const userLimit = ent.limitState("users");
  const usedCount = ent.usage?.users ?? tenantUsers.length;
  const atUserLimit =
    !isPlatformAdmin && userLimit.limit !== null && usedCount >= userLimit.limit;

  const getShopName = (shopId?: number | null) => {
    if (!shopId) return "-";
    const shop = shops.find((s) => s.id === shopId);
    return shop ? (language === "ta" && shop.tamilName ? shop.tamilName : shop.name) : `#${shopId}`;
  };

  const errorToast = (err: Error, fallback: string) =>
    toast({
      variant: "destructive",
      title: t("Error", "பிழை"),
      description:
        err instanceof ApiError && err.upgradeUrl
          ? `${err.message} ${t("See Billing to upgrade.", "மேம்படுத்த பில்லிங்கைப் பார்க்கவும்.")}`
          : err.message || fallback,
    });

  const payloadOf = (form: UserFormData, includePassword: boolean) => ({
    username: form.username.trim(),
    ...(includePassword && form.password ? { password: form.password } : {}),
    fullName: form.fullName.trim() || null,
    email: form.email.trim() || null,
    mobile: form.mobile.trim() || null,
    role: form.role,
    shopId: form.shopId,
    accessibleShopIds: form.accessibleShopIds,
    canAccessMultipleShops: form.accessibleShopIds.length > 0,
    isActive: form.isActive,
    permissions: form.permissions,
  });

  const createUserMutation = useMutation({
    mutationFn: (form: UserFormData) => apiJson("POST", "/api/users", payloadOf(form, true)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      setIsCreateDialogOpen(false);
      setCreateForm(emptyForm);
      toast({ title: t("Success", "வெற்றி"), description: t("User created successfully", "பயனர் வெற்றிகரமாக உருவாக்கப்பட்டார்") });
    },
    onError: (err: Error) => errorToast(err, t("Failed to create user", "பயனரை உருவாக்க முடியவில்லை")),
  });

  const editUserMutation = useMutation({
    mutationFn: ({ userId, form }: { userId: number; form: UserFormData }) =>
      apiJson("PATCH", `/api/users/${userId}`, payloadOf(form, false)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      setIsEditDialogOpen(false);
      setEditingUser(null);
      toast({ title: t("Success", "வெற்றி"), description: t("User updated successfully", "பயனர் வெற்றிகரமாக புதுப்பிக்கப்பட்டார்") });
    },
    onError: (err: Error) => errorToast(err, t("Failed to update user", "பயனரைப் புதுப்பிக்க முடியவில்லை")),
  });

  const deleteUserMutation = useMutation({
    mutationFn: (userId: number) => apiJson("DELETE", `/api/users/${userId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      toast({ title: t("Success", "வெற்றி"), description: t("User deleted successfully", "பயனர் வெற்றிகரமாக நீக்கப்பட்டார்") });
    },
    onError: (err: Error) => errorToast(err, t("Failed to delete user", "பயனரை நீக்க முடியவில்லை")),
  });

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.username.trim() || !createForm.password || !createForm.shopId) {
      toast({
        variant: "destructive",
        title: t("Error", "பிழை"),
        description: t("Please fill username, password and primary shop.", "பயனர் பெயர், கடவுச்சொல் மற்றும் முதன்மைக் கடையை நிரப்பவும்."),
      });
      return;
    }
    if (validatePassword(createForm.password)) {
      toast({
        variant: "destructive",
        title: t("Error", "பிழை"),
        description: t("Password must be at least 8 characters.", "கடவுச்சொல் குறைந்தது 8 எழுத்துகள் இருக்க வேண்டும்."),
      });
      return;
    }
    if (atUserLimit) {
      toast({
        variant: "destructive",
        title: t("User limit reached", "பயனர் வரம்பு எட்டப்பட்டது"),
        description: t("Upgrade your plan in Billing to add more users.", "மேலும் பயனர்களைச் சேர்க்க பில்லிங்கில் திட்டத்தை மேம்படுத்தவும்."),
      });
      return;
    }
    createUserMutation.mutate(createForm);
  };

  const handleEditUser = (u: ManagedUser) => {
    setEditingUser(u);
    setEditForm({
      username: u.username,
      password: "",
      fullName: u.fullName ?? "",
      email: u.email ?? "",
      mobile: u.mobile ?? "",
      role: (TENANT_ROLES as string[]).includes(u.role) ? (u.role as TenantRole) : "cashier",
      shopId: u.shopId ?? undefined,
      accessibleShopIds: u.accessibleShopIds ?? [],
      isActive: u.isActive,
      permissions: u.permissions ?? [],
    });
    setIsEditDialogOpen(true);
  };

  const roleLabel = (role: string) => {
    const info = ROLE_INFO[role as keyof typeof ROLE_INFO];
    return info ? t(info.label, info.labelTamil) : role;
  };
  const roleColor = (role: string) =>
    ROLE_INFO[role as keyof typeof ROLE_INFO]?.color ?? "bg-gray-100 text-gray-800";

  const toggleAccessibleShop = (
    form: UserFormData,
    setForm: React.Dispatch<React.SetStateAction<UserFormData>>,
    shopId: number,
    checked: boolean,
  ) =>
    setForm({
      ...form,
      accessibleShopIds: checked
        ? Array.from(new Set([...form.accessibleShopIds, shopId]))
        : form.accessibleShopIds.filter((id) => id !== shopId),
    });

  const userFields = (
    form: UserFormData,
    setForm: React.Dispatch<React.SetStateAction<UserFormData>>,
    mode: "create" | "edit",
  ) => (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${mode}-username`}>{t("Username", "பயனர் பெயர்")} *</Label>
          <Input
            id={`${mode}-username`}
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            placeholder={t("Enter username", "பயனர் பெயரை உள்ளிடவும்")}
            required
            disabled={mode === "edit"}
          />
        </div>
        {mode === "create" && (
          <div className="space-y-2">
            <Label htmlFor="create-password">{t("Password", "கடவுச்சொல்")} *</Label>
            <Input
              id="create-password"
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              minLength={8} autoComplete="new-password" placeholder={t("At least 8 characters", "குறைந்தது 8 எழுத்துகள்")}
              required
            />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor={`${mode}-fullName`}>{t("Full name", "முழுப் பெயர்")}</Label>
          <Input id={`${mode}-fullName`} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${mode}-mobile`}>{t("Mobile (sign-in)", "மொபைல் (உள்நுழைவு)")}</Label>
          <Input id={`${mode}-mobile`} type="tel" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="98765 43210" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${mode}-email`}>{t("Email (sign-in)", "மின்னஞ்சல் (உள்நுழைவு)")}</Label>
          <Input id={`${mode}-email`} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label>{t("Role", "பதவி")}</Label>
          <Select value={form.role} onValueChange={(v: TenantRole) => setForm({ ...form, role: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {TENANT_ROLES.map((role) => (
                <SelectItem key={role} value={role}>{roleLabel(role)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t("Business roles only — platform access is never granted here.", "வணிகப் பதவிகள் மட்டும் — பிளாட்ஃபார்ம் அணுகல் இங்கு வழங்கப்படாது.")}
          </p>
        </div>
        <div className="space-y-2">
          <Label>{t("Primary shop", "முதன்மைக் கடை")} *</Label>
          <Select
            value={form.shopId?.toString() ?? ""}
            onValueChange={(v) => setForm({ ...form, shopId: Number(v) })}
          >
            <SelectTrigger><SelectValue placeholder={t("Select a shop", "கடை தேர்ந்தெடு")} /></SelectTrigger>
            <SelectContent>
              {shops.map((shop) => (
                <SelectItem key={shop.id} value={shop.id.toString()}>
                  {language === "ta" && shop.tamilName ? shop.tamilName : shop.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t("Also can access these branches", "இந்தக் கிளைகளையும் அணுகலாம்")}</Label>
        {shops.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("No shops available.", "கடைகள் இல்லை.")}</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {shops.map((shop) => (
              <label key={shop.id} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <Checkbox
                  checked={form.accessibleShopIds.includes(shop.id)}
                  onCheckedChange={(v) => toggleAccessibleShop(form, setForm, shop.id, v === true)}
                />
                <span className="min-w-0 truncate">
                  {language === "ta" && shop.tamilName ? shop.tamilName : shop.name}
                  {shop.id === form.shopId && (
                    <span className="ml-1 text-xs text-muted-foreground">({t("primary", "முதன்மை")})</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        )}
        {!ent.hasFeature("multiShop") && !isPlatformAdmin && (
          <p className="text-xs text-amber-700">
            {t("Multi-branch access needs a multi-branch plan; extra branches may be rejected until you upgrade.", "பல-கிளை அணுகலுக்கு பல-கிளை திட்டம் தேவை; மேம்படுத்தும் வரை கூடுதல் கிளைகள் நிராகரிக்கப்படலாம்.")}
          </p>
        )}
      </div>

      {mode === "edit" && (
        <div className="flex items-center gap-3">
          <Switch
            id="edit-active"
            checked={form.isActive}
            onCheckedChange={(checked) => setForm({ ...form, isActive: checked })}
          />
          <Label htmlFor="edit-active" className="flex items-center gap-2">
            {form.isActive
              ? <><UserCheck className="h-4 w-4 text-green-600" />{t("Active", "செயலில்")}</>
              : <><UserX className="h-4 w-4 text-gray-400" />{t("Inactive", "செயலில் இல்லை")}</>}
          </Label>
        </div>
      )}
    </div>
  );

  const permissionCategories: Record<string, Permission[]> = {
    Sales: ROLE_PERMISSIONS.admin.filter((p) => p.startsWith("sales.")),
    Inventory: ROLE_PERMISSIONS.admin.filter((p) => p.startsWith("inventory.")),
    Finance: ROLE_PERMISSIONS.admin.filter((p) => p.startsWith("finance.")),
    Administration: ROLE_PERMISSIONS.admin.filter((p) => p.startsWith("admin.")),
    Masters: ROLE_PERMISSIONS.admin.filter((p) => p.startsWith("masters.")),
    Reports: ROLE_PERMISSIONS.admin.filter((p) => p.startsWith("reports.")),
  };

  return (
    <ProtectedRoute requiredPermissions={["admin.users"]}>
      <div className="mx-auto w-full max-w-6xl space-y-5 overflow-x-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Users className="h-8 w-8 shrink-0 text-teal-700" />
            <div className="min-w-0">
              <h1 className="ent-page-title">{t("User Management", "பயனர் மேலாண்மை")}</h1>
              <p className="ent-page-subtitle">
                {t("Staff of your business and their roles", "உங்கள் வணிகப் பணியாளர்கள் மற்றும் அவர்களின் பதவிகள்")}
              </p>
              {!isPlatformAdmin && (
                <p className="mt-1 text-sm font-medium">
                  {t("Users", "பயனர்கள்")}: {usedCount}
                  {userLimit.limit !== null
                    ? ` / ${userLimit.limit} ${t("in your plan", "உங்கள் திட்டத்தில்")}`
                    : ` (${t("unlimited in your plan", "திட்டத்தில் வரம்பற்றது")})`}
                  {ent.plan ? ` · ${ent.plan.name}` : ""}
                </p>
              )}
            </div>
          </div>

          <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button
                className="touch-48 bg-teal-600 text-white hover:bg-teal-700"
                disabled={atUserLimit}
                title={atUserLimit ? t("User limit reached for your plan", "உங்கள் திட்டத்தின் பயனர் வரம்பு எட்டப்பட்டது") : undefined}
              >
                {atUserLimit ? <Lock className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                {t("Add User", "பயனர் சேர்")}
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>{t("Create New User", "புதிய பயனர் உருவாக்கு")}</DialogTitle>
                <DialogDescription>
                  {t("Add a staff member with a business role and shop access.", "வணிகப் பதவி மற்றும் கடை அணுகலுடன் பணியாளரைச் சேர்க்கவும்.")}
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateUser} className="space-y-4">
                {userFields(createForm, setCreateForm, "create")}
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button type="submit" className="touch-48 bg-teal-600 text-white hover:bg-teal-700" disabled={createUserMutation.isPending}>
                    {createUserMutation.isPending ? t("Creating…", "உருவாக்கப்படுகிறது…") : t("Create User", "பயனர் உருவாக்கு")}
                  </Button>
                  <Button type="button" variant="outline" className="touch-48" onClick={() => setIsCreateDialogOpen(false)}>
                    {t("Cancel", "ரத்து")}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {atUserLimit && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
            <Lock className="h-5 w-5 shrink-0" />
            <span className="min-w-0 flex-1">
              {t(
                `You have reached your plan's user limit (${usedCount}/${userLimit.limit}). Deactivate a user or upgrade to add more.`,
                `உங்கள் திட்டத்தின் பயனர் வரம்பை எட்டிவிட்டீர்கள் (${usedCount}/${userLimit.limit}). பயனரைச் செயலிழக்கச் செய்யவும் அல்லது மேம்படுத்தவும்.`,
              )}
            </span>
            <Button asChild size="sm" className="bg-teal-600 text-white hover:bg-teal-700">
              <Link href="/billing">{t("Upgrade in Billing", "பில்லிங்கில் மேம்படுத்து")}</Link>
            </Button>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-5 w-5 text-teal-700" />
              {t("Business Users", "வணிகப் பயனர்கள்")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 sm:p-6 sm:pt-0">
            {isLoading ? (
              <div className="ent-loading">{t("Loading users…", "பயனர்கள் ஏற்றப்படுகிறார்கள்…")}</div>
            ) : isError ? (
              <p className="ent-error mx-4 mb-4" role="alert">{t("Could not load users.", "பயனர்களை ஏற்ற முடியவில்லை.")}</p>
            ) : users.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("No users yet.", "இன்னும் பயனர்கள் இல்லை.")}</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("User", "பயனர்")}</TableHead>
                      <TableHead>{t("Contact", "தொடர்பு")}</TableHead>
                      <TableHead>{t("Branch", "கிளை")}</TableHead>
                      <TableHead>{t("Role", "பதவி")}</TableHead>
                      <TableHead>{t("Status", "நிலை")}</TableHead>
                      <TableHead>{t("Last Login", "கடைசி உள்நுழைவு")}</TableHead>
                      <TableHead className="text-right">{t("Actions", "செயல்கள்")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((u) => {
                      const platformRow = isPlatformRow(u);
                      const extraShops = (u.accessibleShopIds ?? []).filter((id) => id !== u.shopId).length;
                      return (
                        <TableRow key={u.id}>
                          <TableCell className="min-w-36">
                            <div className="font-medium">{u.fullName || u.username}</div>
                            <div className="text-xs text-muted-foreground">@{u.username}</div>
                          </TableCell>
                          <TableCell className="min-w-36 text-sm">
                            <div>{u.mobile ?? "-"}</div>
                            <div className="text-xs text-muted-foreground">{u.email ?? ""}</div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {getShopName(u.shopId)}
                            {extraShops > 0 && (
                              <span className="ml-1 text-xs text-muted-foreground">+{extraShops}</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge className={roleColor(u.role)}>{roleLabel(u.role)}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={u.isActive ? "default" : "secondary"}>
                              {u.isActive ? t("Active", "செயலில்") : t("Inactive", "செயலில் இல்லை")}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : t("Never", "ஒருபோதும் இல்லை")}
                          </TableCell>
                          <TableCell>
                            {platformRow ? (
                              <span className="block text-right text-xs text-muted-foreground">
                                {t("Managed on platform", "பிளாட்ஃபார்மில் நிர்வகிக்கப்படுகிறது")}
                              </span>
                            ) : (
                              <div className="flex items-center justify-end gap-2">
                                <Button variant="outline" size="sm" onClick={() => handleEditUser(u)} aria-label={t("Edit user", "பயனரைத் திருத்து")}>
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <Button
                                      variant="destructive"
                                      size="sm"
                                      disabled={deleteUserMutation.isPending || u.id === currentUser?.id}
                                      aria-label={t("Delete user", "பயனரை நீக்கு")}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>{t("Delete User", "பயனர் நீக்கு")}</AlertDialogTitle>
                                      <AlertDialogDescription>
                                        {t("Are you sure you want to delete this user? This action cannot be undone.", "இந்தப் பயனரை நீக்க விரும்புகிறீர்களா? இந்தச் செயலை மாற்ற முடியாது.")}
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>{t("Cancel", "ரத்து")}</AlertDialogCancel>
                                      <AlertDialogAction onClick={() => deleteUserMutation.mutate(u.id)} className="bg-red-600 hover:bg-red-700">
                                        {t("Delete", "நீக்கு")}
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Edit user */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                {t("Edit User", "பயனர் திருத்து")}: {editingUser?.fullName || editingUser?.username}
              </DialogTitle>
              <DialogDescription>
                {t("Modify role, shop access, status and permissions", "பதவி, கடை அணுகல், நிலை மற்றும் அனுமதிகளை மாற்றவும்")}
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (editingUser) editUserMutation.mutate({ userId: editingUser.id, form: editForm });
              }}
            >
              <Tabs defaultValue="basic" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="basic" className="touch-48">{t("Basic Settings", "அடிப்படை அமைப்புகள்")}</TabsTrigger>
                  <TabsTrigger value="permissions" className="touch-48">{t("Permissions", "அனுமதிகள்")}</TabsTrigger>
                </TabsList>
                <TabsContent value="basic" className="space-y-4 pt-2">
                  {userFields(editForm, setEditForm, "edit")}
                  <div className="rounded-lg bg-sky-50 p-4">
                    <h4 className="mb-1 font-medium text-sky-900">{t("Role Information", "பதவி தகவல்")}</h4>
                    <p className="text-sm text-sky-800">
                      {t(ROLE_INFO[editForm.role].description, ROLE_INFO[editForm.role].descriptionTamil)}
                    </p>
                  </div>
                </TabsContent>
                <TabsContent value="permissions" className="space-y-4 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-medium">{t("Permission Management", "அனுமதி மேலாண்மை")}</h4>
                    <div className="flex gap-2">
                      <Button
                        type="button" variant="outline" size="sm"
                        onClick={() => setEditForm({ ...editForm, permissions: [...ROLE_PERMISSIONS[editForm.role]] })}
                      >
                        <Key className="mr-1 h-4 w-4" />
                        {t("Select Role Defaults", "பதவி இயல்புநிலைகளைத் தேர்ந்தெடு")}
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => setEditForm({ ...editForm, permissions: [] })}>
                        {t("Clear All", "எல்லாம் அழிக்க")}
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {Object.entries(permissionCategories).map(([category, permissions]) => (
                      <Card key={category}>
                        <CardHeader className="pb-2"><CardTitle className="text-sm">{category}</CardTitle></CardHeader>
                        <CardContent className="space-y-2">
                          {permissions.map((permission) => (
                            <label key={permission} className="flex cursor-pointer items-center gap-2 text-xs">
                              <Checkbox
                                checked={editForm.permissions.includes(permission)}
                                onCheckedChange={(v) =>
                                  setEditForm({
                                    ...editForm,
                                    permissions: v === true
                                      ? [...editForm.permissions, permission]
                                      : editForm.permissions.filter((p) => p !== permission),
                                  })
                                }
                              />
                              <span className="min-w-0 flex-1">{permission.split(".").pop()?.replace(/_/g, " ")}</span>
                            </label>
                          ))}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                  <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
                    {t(
                      `Selected ${editForm.permissions.length} permissions for this user`,
                      `இந்தப் பயனருக்கு ${editForm.permissions.length} அனுமதிகள் தேர்ந்தெடுக்கப்பட்டுள்ளன`,
                    )}
                  </div>
                </TabsContent>
              </Tabs>
              <div className="flex flex-wrap gap-2 border-t pt-4">
                <Button type="submit" className="touch-48 bg-teal-600 text-white hover:bg-teal-700" disabled={editUserMutation.isPending}>
                  {editUserMutation.isPending ? t("Updating…", "புதுப்பிக்கப்படுகிறது…") : t("Update User", "பயனர் புதுப்பி")}
                </Button>
                <Button type="button" variant="outline" className="touch-48" onClick={() => setIsEditDialogOpen(false)}>
                  {t("Cancel", "ரத்து")}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </ProtectedRoute>
  );
}
