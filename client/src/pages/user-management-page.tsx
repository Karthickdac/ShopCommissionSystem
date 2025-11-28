import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { useRBAC } from "@/hooks/use-rbac";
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
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Plus, Edit, Trash2, Users, Shield, UserPlus, Settings, Key, UserCheck, UserX, Lock, Unlock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { UserRole, Permission } from "@shared/rbac";
import { ROLE_INFO, ROLE_PERMISSIONS } from "@shared/rbac";

interface User {
  id: number;
  username: string;
  role: UserRole;
  shopId?: number;
  isActive: boolean;
  permissions: Permission[];
  lastLoginAt: string | null;
  createdAt: string;
}

interface Shop {
  id: number;
  name: string;
  tamilName: string;
}

interface CreateUserData {
  username: string;
  password: string;
  role: UserRole;
  shopId?: number;
}

interface EditUserData {
  role: UserRole;
  isActive: boolean;
  permissions: Permission[];
}

export default function UserManagementPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateUserData>({
    username: "",
    password: "",
    role: "cashier",
    shopId: undefined
  });
  const [editForm, setEditForm] = useState<EditUserData>({
    role: "cashier",
    isActive: true,
    permissions: []
  });

  // Fetch users and shops
  const { data: users = [], isLoading } = useQuery<User[]>({
    queryKey: ['/api/users']
  });

  const { data: shops = [] } = useQuery<Shop[]>({
    queryKey: ['/api/shops']
  });
  
  const getShopName = (shopId?: number) => {
    if (!shopId) return 'Unknown';
    const shop = shops.find(s => s.id === shopId);
    return shop ? shop.name : 'Unknown';
  };

  // Create user mutation
  const createUserMutation = useMutation({
    mutationFn: async (userData: CreateUserData) => {
      const response = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData),
        credentials: 'include'
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to create user');
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/users'] });
      setIsCreateDialogOpen(false);
      setCreateForm({ username: "", password: "", role: "cashier", shopId: undefined });
      toast({
        title: t("Success", "வெற்றி"),
        description: t("User created successfully", "பயனர் வெற்றிகரமாக உருவாக்கப்பட்டார்")
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: t("Error", "பிழை"),
        description: error.message || t("Failed to create user", "பயனரை உருவாக்க முடியவில்லை")
      });
    }
  });

  // Edit user mutation
  const editUserMutation = useMutation({
    mutationFn: async ({ userId, userData }: { userId: number, userData: EditUserData }) => {
      const response = await fetch(`/api/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData),
        credentials: 'include'
      });
      if (!response.ok) throw new Error('Failed to update user');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/users'] });
      setIsEditDialogOpen(false);
      setEditingUser(null);
      toast({
        title: t("Success", "வெற்றி"),
        description: t("User updated successfully", "பயனர் வெற்றிகரமாக புதுப்பிக்கப்பட்டார்")
      });
    }
  });

  // Delete user mutation
  const deleteUserMutation = useMutation({
    mutationFn: async (userId: number) => {
      const response = await fetch(`/api/users/${userId}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (!response.ok) throw new Error('Failed to delete user');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/users'] });
      toast({
        title: t("Success", "வெற்றি"),
        description: t("User deleted successfully", "பயனர் வெற்றிகரமாக நீக்கப்பட்டார்")
      });
    }
  });

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.username || !createForm.password || !createForm.shopId) {
      toast({
        variant: "destructive",
        title: t("Error", "பிழை"),
        description: t("Please fill in all required fields", "அனைத்து தேவையான புலங்களையும் நிரப்பவும்")
      });
      return;
    }
    createUserMutation.mutate(createForm);
  };

  const handleEditUser = (user: User) => {
    setEditingUser(user);
    setEditForm({
      role: user.role,
      isActive: user.isActive,
      permissions: user.permissions || []
    });
    setIsEditDialogOpen(true);
  };

  const handleUpdateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    editUserMutation.mutate({
      userId: editingUser.id,
      userData: editForm
    });
  };

  const togglePermission = (permission: Permission) => {
    setEditForm(prev => ({
      ...prev,
      permissions: prev.permissions.includes(permission)
        ? prev.permissions.filter(p => p !== permission)
        : [...prev.permissions, permission]
    }));
  };

  const selectAllPermissions = () => {
    setEditForm(prev => ({
      ...prev,
      permissions: ROLE_PERMISSIONS[prev.role]
    }));
  };

  const clearAllPermissions = () => {
    setEditForm(prev => ({
      ...prev,
      permissions: []
    }));
  };

  const getRoleBadgeColor = (role: UserRole) => {
    return ROLE_INFO[role]?.color || 'bg-gray-100 text-gray-800';
  };

  const getPermissionCategories = () => {
    const categories: Record<string, Permission[]> = {
      'Sales': ROLE_PERMISSIONS.admin.filter(p => p.startsWith('sales.')),
      'Inventory': ROLE_PERMISSIONS.admin.filter(p => p.startsWith('inventory.')),
      'Finance': ROLE_PERMISSIONS.admin.filter(p => p.startsWith('finance.')),
      'Administration': ROLE_PERMISSIONS.admin.filter(p => p.startsWith('admin.')),
      'Masters': ROLE_PERMISSIONS.admin.filter(p => p.startsWith('masters.')),
      'Reports': ROLE_PERMISSIONS.admin.filter(p => p.startsWith('reports.'))
    };
    return categories;
  };

  return (
    <ProtectedRoute requiredPermissions={['admin.users']}>
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-3">
            <Users className="h-8 w-8 text-blue-600" />
            <div>
              <h1 className="text-2xl font-bold">
                {t("User Management", "பயனர் மேலாண்மை")}
              </h1>
              <p className="text-gray-600">
                {t("Manage system users and their roles", "கணினி பயனர்கள் மற்றும் அவர்களின் பதவிகளை நிர்வகிக்கவும்")}
              </p>
            </div>
          </div>
          
          <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button className="flex items-center gap-2">
                <UserPlus className="h-4 w-4" />
                {t("Add User", "பயனர் சேர்")}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t("Create New User", "புதிய பயனர் உருவாக்கு")}</DialogTitle>
                <DialogDescription>
                  {t("Add a new user to the system with specified role and permissions", "குறிப்பிட்ட பதவி மற்றும் அனுமதிகளுடன் கணினியில் ஒரு புதிய பயனரைச் சேர்க்கவும்")}
                </DialogDescription>
              </DialogHeader>
              
              <form onSubmit={handleCreateUser} className="space-y-4 mt-4">
                <div>
                  <Label htmlFor="username">{t("Username", "பயனர் பெயர்")}</Label>
                  <Input
                    id="username"
                    value={createForm.username}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, username: e.target.value }))}
                    placeholder={t("Enter username", "பயனர் பெயரை உள்ளிடவும்")}
                    required
                  />
                </div>
                
                <div>
                  <Label htmlFor="password">{t("Password", "கடவுச்சொல்")}</Label>
                  <Input
                    id="password"
                    type="password"
                    value={createForm.password}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, password: e.target.value }))}
                    placeholder={t("Enter password", "கடவுச்சொல்லை உள்ளிடவும்")}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="shop">{t("Shop", "கடை")}</Label>
                  <Select 
                    value={createForm.shopId?.toString() || ""} 
                    onValueChange={(value) => setCreateForm(prev => ({ ...prev, shopId: parseInt(value) }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("Select a shop", "கடை தேர்ந்தெடு")} />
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
                
                <div>
                  <Label htmlFor="role">{t("Role", "பதவி")}</Label>
                  <Select 
                    value={createForm.role} 
                    onValueChange={(value: UserRole) => setCreateForm(prev => ({ ...prev, role: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="superadmin">{t("Super Admin", "சூப்பர் ஆட்மின்")}</SelectItem>
                      <SelectItem value="super_admin">{t("Super Administrator", "சூப்பர் நிர்வாகி")}</SelectItem>
                      <SelectItem value="admin">{t("Administrator", "நிர்வாகி")}</SelectItem>
                      <SelectItem value="manager">{t("Manager", "மேலாளர்")}</SelectItem>
                      <SelectItem value="accountant">{t("Accountant", "கணக்காளர்")}</SelectItem>
                      <SelectItem value="cashier">{t("Cashier", "காசாளர்")}</SelectItem>
                      <SelectItem value="salesman">{t("Salesman", "விற்பனையாளர்")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="flex gap-2 pt-4">
                  <Button type="submit" disabled={createUserMutation.isPending}>
                    {createUserMutation.isPending 
                      ? t("Creating...", "உருவாக்குகிறது...") 
                      : t("Create User", "பயனர் உருவாக்கு")
                    }
                  </Button>
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setIsCreateDialogOpen(false)}
                  >
                    {t("Cancel", "ரத்து")}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              {t("System Users", "கணினி பயனர்கள்")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="text-center py-8">
                <div className="text-gray-500">{t("Loading users...", "பயனர்களை ஏற்றுகிறது...")}</div>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Username", "பயனர் பெயர்")}</TableHead>
                    <TableHead>{t("Shop", "கடை")}</TableHead>
                    <TableHead>{t("Role", "பதவி")}</TableHead>
                    <TableHead>{t("Status", "நிலை")}</TableHead>
                    <TableHead>{t("Last Login", "கடைசி உள்நுழைவு")}</TableHead>
                    <TableHead>{t("Created", "உருவாக்கப்பட்டது")}</TableHead>
                    <TableHead className="text-right">{t("Actions", "செயல்கள்")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-medium">{user.username}</TableCell>
                      <TableCell className="text-sm">{getShopName(user.shopId)}</TableCell>
                      <TableCell>
                        <Badge className={getRoleBadgeColor(user.role)}>
                          {t(ROLE_INFO[user.role]?.label, ROLE_INFO[user.role]?.labelTamil)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={user.isActive ? "default" : "secondary"}>
                          {user.isActive ? t("Active", "செயலில்") : t("Inactive", "செயலில் இல்லை")}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {user.lastLoginAt 
                          ? new Date(user.lastLoginAt).toLocaleDateString()
                          : t("Never", "ஒருபோதும் இல்லை")
                        }
                      </TableCell>
                      <TableCell>
                        {new Date(user.createdAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => handleEditUser(user)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button 
                                variant="destructive" 
                                size="sm"
                                disabled={deleteUserMutation.isPending}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>
                                  {t("Delete User", "பயனர் நீக்கு")}
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                  {t("Are you sure you want to delete this user? This action cannot be undone.", 
                                     "இந்த பயனரை நீக்க விரும்புகிறீர்களா? இந்த செயலை மாற்ற முடியாது.")}
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>{t("Cancel", "ரத்து")}</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => deleteUserMutation.mutate(user.id)}
                                  className="bg-red-600 hover:bg-red-700"
                                >
                                  {t("Delete", "நீக்கு")}
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Edit User Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                {t("Edit User", "பயனர் திருத்து")}: {editingUser?.username}
              </DialogTitle>
              <DialogDescription>
                {t("Modify user role, status, and permissions", "பயனர் பதவி, நிலை மற்றும் அனுமதிகளை மாற்றவும்")}
              </DialogDescription>
            </DialogHeader>
            
            <form onSubmit={handleUpdateUser} className="space-y-6">
              <Tabs defaultValue="basic" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="basic">{t("Basic Settings", "அடிப்படை அமைப்புகள்")}</TabsTrigger>
                  <TabsTrigger value="permissions">{t("Permissions", "அனுமதிகள்")}</TabsTrigger>
                </TabsList>
                
                <TabsContent value="basic" className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="edit-role">{t("Role", "பதவி")}</Label>
                      <Select 
                        value={editForm.role} 
                        onValueChange={(value: UserRole) => setEditForm(prev => ({ ...prev, role: value }))}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="superadmin">{t("Super Admin", "சூப்பர் ஆட்மின்")}</SelectItem>
                          <SelectItem value="super_admin">{t("Super Administrator", "சூப்பர் நிர்வாகி")}</SelectItem>
                          <SelectItem value="admin">{t("Administrator", "நிர்வாகி")}</SelectItem>
                          <SelectItem value="manager">{t("Manager", "மேலாளர்")}</SelectItem>
                          <SelectItem value="accountant">{t("Accountant", "கணக்காளர்")}</SelectItem>
                          <SelectItem value="cashier">{t("Cashier", "காசாளர்")}</SelectItem>
                          <SelectItem value="salesman">{t("Salesman", "விற்பனையாளர்")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div className="flex items-center space-x-3">
                      <Switch
                        id="edit-active"
                        checked={editForm.isActive}
                        onCheckedChange={(checked) => setEditForm(prev => ({ ...prev, isActive: checked }))}
                      />
                      <Label htmlFor="edit-active" className="flex items-center gap-2">
                        {editForm.isActive ? (
                          <>
                            <UserCheck className="h-4 w-4 text-green-600" />
                            {t("Active", "செயலில்")}
                          </>
                        ) : (
                          <>
                            <UserX className="h-4 w-4 text-gray-400" />
                            {t("Inactive", "செயலில் இல்லை")}
                          </>
                        )}
                      </Label>
                    </div>
                  </div>
                  
                  <div className="bg-blue-50 p-4 rounded-lg">
                    <h4 className="font-medium text-blue-900 mb-2">{t("Role Information", "பதவி தகவல்")}</h4>
                    <p className="text-blue-700 text-sm">
                      {editForm.role && t(ROLE_INFO[editForm.role]?.description, ROLE_INFO[editForm.role]?.descriptionTamil)}
                    </p>
                  </div>
                </TabsContent>
                
                <TabsContent value="permissions" className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-medium">{t("Permission Management", "அனுமதி மேலாண்மை")}</h4>
                    <div className="flex gap-2">
                      <Button 
                        type="button" 
                        variant="outline" 
                        size="sm"
                        onClick={selectAllPermissions}
                      >
                        <Key className="h-4 w-4 mr-1" />
                        {t("Select Role Defaults", "பதவி இயல்புநிலைகளை தேர்ந்தெடு")}
                      </Button>
                      <Button 
                        type="button" 
                        variant="outline" 
                        size="sm"
                        onClick={clearAllPermissions}
                      >
                        {t("Clear All", "எல்லாம் அழிக்க")}
                      </Button>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {Object.entries(getPermissionCategories()).map(([category, permissions]) => (
                      <Card key={category}>
                        <CardHeader className="pb-3">
                          <CardTitle className="text-sm">{t(category, category)}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                          {permissions.map((permission) => (
                            <div key={permission} className="flex items-center space-x-2">
                              <Checkbox
                                id={permission}
                                checked={editForm.permissions.includes(permission)}
                                onCheckedChange={() => togglePermission(permission)}
                              />
                              <Label 
                                htmlFor={permission}
                                className="text-xs cursor-pointer flex-1"
                              >
                                {permission.split('.').pop()?.replace('_', ' ')}
                              </Label>
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                  
                  <div className="bg-amber-50 p-4 rounded-lg">
                    <div className="flex items-center gap-2 mb-2">
                      <Shield className="h-4 w-4 text-amber-600" />
                      <span className="font-medium text-amber-900">
                        {t("Permission Summary", "அனுமதி சுருக்கம்")}
                      </span>
                    </div>
                    <p className="text-amber-700 text-sm">
                      {t(`Selected ${editForm.permissions.length} permissions for this user`, 
                         `இந்த பயனருக்கு ${editForm.permissions.length} அனுமதிகள் தேர்ந்தெடுக்கப்பட்டுள்ளன`)}
                    </p>
                  </div>
                </TabsContent>
              </Tabs>
              
              <div className="flex gap-2 pt-4 border-t">
                <Button type="submit" disabled={editUserMutation.isPending}>
                  {editUserMutation.isPending 
                    ? t("Updating...", "புதுப்பிக்கிறது...") 
                    : t("Update User", "பயனர் புதுப்பி")
                  }
                </Button>
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => setIsEditDialogOpen(false)}
                >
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