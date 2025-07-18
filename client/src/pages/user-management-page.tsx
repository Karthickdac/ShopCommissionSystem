import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLanguage } from "@/lib/language-context";
import { useAuth } from "@/hooks/use-auth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Users, UserPlus, Edit, Trash2, Shield, Store, Clock, CheckCircle } from "lucide-react";
import { type User, type InsertUser, type Shop } from "@shared/schema";
import { hasPermission, ROLE_PERMISSIONS, getUserPermissions } from "@shared/permissions";
import { apiRequest } from "@/lib/queryClient";

export default function UserManagementPage() {
  const { t } = useLanguage();
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const { data: users = [], isLoading: usersLoading } = useQuery<User[]>({
    queryKey: ["/api/users"],
    enabled: !!currentUser && hasPermission(currentUser.role, currentUser.permissions || [], 'users.view'),
  });

  const { data: shops = [] } = useQuery<Shop[]>({
    queryKey: ["/api/shops"],
    enabled: !!currentUser && currentUser.role === 'super_admin',
  });

  const createUserMutation = useMutation({
    mutationFn: async (userData: InsertUser) => {
      const res = await apiRequest("POST", "/api/users", userData);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setShowCreateDialog(false);
      toast({
        title: t("Success", "வெற்றி"),
        description: t("User created successfully", "பயனர் வெற்றிகரமாக உருவாக்கப்பட்டது"),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: async ({ id, userData }: { id: number; userData: Partial<InsertUser> }) => {
      const res = await apiRequest("PATCH", `/api/users/${id}`, userData);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setEditingUser(null);
      toast({
        title: t("Success", "வெற்றி"),
        description: t("User updated successfully", "பயனர் வெற்றிகரமாக புதுப்பிக்கப்பட்டது"),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/users/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({
        title: t("Success", "வெற்றி"),
        description: t("User deleted successfully", "பயனர் வெற்றிகரமாக நீக்கப்பட்டது"),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const getRoleBadge = (role: string) => {
    const roleColors = {
      super_admin: "bg-red-100 text-red-800",
      admin: "bg-blue-100 text-blue-800",
      manager: "bg-green-100 text-green-800",
      accountant: "bg-yellow-100 text-yellow-800",
      cashier: "bg-gray-100 text-gray-800",
      salesman: "bg-purple-100 text-purple-800",
    };
    
    const roleNames = {
      super_admin: t("Super Admin", "சூப்பர் அட்மின்"),
      admin: t("Admin", "அட்மின்"),
      manager: t("Manager", "மேலாளர்"),
      accountant: t("Accountant", "கணக்காளர்"),
      cashier: t("Cashier", "காஷியர்"),
      salesman: t("Salesman", "விற்பனையாளர்"),
    };

    return (
      <Badge className={roleColors[role as keyof typeof roleColors] || roleColors.cashier}>
        {roleNames[role as keyof typeof roleNames] || role}
      </Badge>
    );
  };

  const UserForm = ({ user, onSubmit, onCancel }: { 
    user?: User | null; 
    onSubmit: (data: InsertUser) => void; 
    onCancel: () => void; 
  }) => {
    const [formData, setFormData] = useState<InsertUser>({
      username: user?.username || '',
      password: '',
      shopId: user?.shopId || currentUser?.shopId || 0,
      role: user?.role || 'cashier',
      permissions: user?.permissions || [],
      canAccessMultipleShops: user?.canAccessMultipleShops || false,
      accessibleShopIds: user?.accessibleShopIds || [],
      isActive: user?.isActive !== false,
    });

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      onSubmit(formData);
    };

    return (
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="username">{t("Username", "பயனர் பெயர்")}</Label>
            <Input
              id="username"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              required
            />
          </div>
          
          {!user && (
            <div>
              <Label htmlFor="password">{t("Password", "கடவுச்சொல்")}</Label>
              <Input
                id="password"
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                required
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="role">{t("Role", "பங்கு")}</Label>
            <Select value={formData.role} onValueChange={(value) => setFormData({ ...formData, role: value })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.keys(ROLE_PERMISSIONS).map((role) => (
                  <SelectItem key={role} value={role}>
                    {role.replace('_', ' ').toUpperCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="shop">{t("Primary Shop", "முதன்மை கடை")}</Label>
            <Select 
              value={formData.shopId?.toString() || '0'} 
              onValueChange={(value) => setFormData({ ...formData, shopId: parseInt(value) })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {shops.map((shop) => (
                  <SelectItem key={shop.id} value={shop.id.toString()}>
                    {shop.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <Switch
            id="multiShop"
            checked={formData.canAccessMultipleShops}
            onCheckedChange={(checked) => setFormData({ ...formData, canAccessMultipleShops: checked })}
          />
          <Label htmlFor="multiShop">{t("Can Access Multiple Shops", "பல கடைகளை அணுக முடியும்")}</Label>
        </div>

        <div className="flex items-center space-x-2">
          <Switch
            id="active"
            checked={formData.isActive}
            onCheckedChange={(checked) => setFormData({ ...formData, isActive: checked })}
          />
          <Label htmlFor="active">{t("Active", "செயலில்")}</Label>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("Cancel", "ரத்து")}
          </Button>
          <Button type="submit">
            {user ? t("Update", "புதுப்பிப்பு") : t("Create", "உருவாக்கு")}
          </Button>
        </DialogFooter>
      </form>
    );
  };

  if (!hasPermission(currentUser?.role || '', currentUser?.permissions || [], 'users.view')) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <Shield className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            {t("Access Denied", "அணுகல் மறுக்கப்பட்டது")}
          </h3>
          <p className="text-gray-500">
            {t("You don't have permission to view users", "பயனர்களைப் பார்க்க உங்களுக்கு அனுமதி இல்லை")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {t("User Management", "பயனர் மேலாண்மை")}
          </h1>
          <p className="text-gray-500 mt-1">
            {t("Manage users, roles, and permissions", "பயனர்கள், பாத்திரங்கள் மற்றும் அனுமதிகளை நிர்வகிக்கவும்")}
          </p>
        </div>

        {hasPermission(currentUser?.role || '', currentUser?.permissions || [], 'users.create') && (
          <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
            <DialogTrigger asChild>
              <Button>
                <UserPlus className="h-4 w-4 mr-2" />
                {t("Add User", "பயனர் சேர்க்க")}
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>{t("Create New User", "புதிய பயனர் உருவாக்கு")}</DialogTitle>
                <DialogDescription>
                  {t("Add a new user to the system", "சிஸ்டத்தில் புதிய பயனர் சேர்க்கவும்")}
                </DialogDescription>
              </DialogHeader>
              <UserForm
                onSubmit={(data) => createUserMutation.mutate(data)}
                onCancel={() => setShowCreateDialog(false)}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Users Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <Users className="h-5 w-5 mr-2" />
            {t("Users", "பயனர்கள்")} ({users.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("User", "பயனர்")}</TableHead>
                <TableHead>{t("Role", "பங்கு")}</TableHead>
                <TableHead>{t("Shop", "கடை")}</TableHead>
                <TableHead>{t("Status", "நிலை")}</TableHead>
                <TableHead>{t("Last Login", "கடைசி உள்நுழைவு")}</TableHead>
                <TableHead>{t("Actions", "செயல்கள்")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <div>
                      <div className="font-medium">{user.username}</div>
                      {user.canAccessMultipleShops && (
                        <div className="flex items-center text-xs text-blue-600 mt-1">
                          <Store className="h-3 w-3 mr-1" />
                          {t("Multi-shop access", "பல கடை அணுகல்")}
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>{getRoleBadge(user.role)}</TableCell>
                  <TableCell>
                    {shops.find(s => s.id === user.shopId)?.name || t("Unknown", "தெரியாது")}
                  </TableCell>
                  <TableCell>
                    {user.isActive ? (
                      <Badge className="bg-green-100 text-green-800">
                        <CheckCircle className="h-3 w-3 mr-1" />
                        {t("Active", "செயலில்")}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">
                        {t("Inactive", "செயலில் இல்லை")}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {user.lastLoginAt ? (
                      <div className="flex items-center text-sm text-gray-500">
                        <Clock className="h-3 w-3 mr-1" />
                        {new Date(user.lastLoginAt).toLocaleDateString()}
                      </div>
                    ) : (
                      <span className="text-gray-400">{t("Never", "ஒருபோதும் இல்லை")}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex space-x-2">
                      {hasPermission(currentUser?.role || '', currentUser?.permissions || [], 'users.edit') && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingUser(user)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                      )}
                      {hasPermission(currentUser?.role || '', currentUser?.permissions || [], 'users.delete') && user.id !== currentUser?.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (confirm(t("Are you sure you want to delete this user?", "இந்த பயனரை நீக்க விரும்புகிறீர்களா?"))) {
                              deleteUserMutation.mutate(user.id);
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Edit User Dialog */}
      <Dialog open={!!editingUser} onOpenChange={(open) => !open && setEditingUser(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("Edit User", "பயனர் திருத்த")}</DialogTitle>
            <DialogDescription>
              {t("Update user information and permissions", "பயனர் தகவல் மற்றும் அனுமதிகளை புதுப்பிக்கவும்")}
            </DialogDescription>
          </DialogHeader>
          <UserForm
            user={editingUser}
            onSubmit={(data) => updateUserMutation.mutate({ id: editingUser!.id, userData: data })}
            onCancel={() => setEditingUser(null)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}