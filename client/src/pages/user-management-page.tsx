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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Edit, Trash2, Users, Shield, UserPlus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { UserRole } from "@shared/rbac";
import { ROLE_INFO } from "@shared/rbac";

interface User {
  id: number;
  username: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface CreateUserData {
  username: string;
  password: string;
  role: UserRole;
}

export default function UserManagementPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateUserData>({
    username: "",
    password: "",
    role: "cashier"
  });

  // Fetch users
  const { data: users = [], isLoading } = useQuery<User[]>({
    queryKey: ['/api/users']
  });

  // Create user mutation
  const createUserMutation = useMutation({
    mutationFn: async (userData: CreateUserData) => {
      const response = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData),
        credentials: 'include'
      });
      if (!response.ok) throw new Error('Failed to create user');
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/users'] });
      setIsCreateDialogOpen(false);
      setCreateForm({ username: "", password: "", role: "cashier" });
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
        title: t("Success", "வெற்றி"),
        description: t("User deleted successfully", "பயனர் வெற்றிகரமாக நீக்கப்பட்டார்")
      });
    }
  });

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.username || !createForm.password) {
      toast({
        variant: "destructive",
        title: t("Error", "பிழை"),
        description: t("Please fill in all fields", "அனைத்து புலங்களையும் நிரப்பவும்")
      });
      return;
    }
    createUserMutation.mutate(createForm);
  };

  const getRoleBadgeColor = (role: UserRole) => {
    return ROLE_INFO[role]?.color || 'bg-gray-100 text-gray-800';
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
                  <Label htmlFor="role">{t("Role", "பதவி")}</Label>
                  <Select 
                    value={createForm.role} 
                    onValueChange={(value: UserRole) => setCreateForm(prev => ({ ...prev, role: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cashier">{t("Cashier", "காசாளர்")}</SelectItem>
                      <SelectItem value="salesman">{t("Salesman", "விற்பனையாளர்")}</SelectItem>
                      <SelectItem value="accountant">{t("Accountant", "கணக்காளர்")}</SelectItem>
                      <SelectItem value="admin">{t("Administrator", "நிர்வாகி")}</SelectItem>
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
                          <Button variant="outline" size="sm">
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button 
                            variant="destructive" 
                            size="sm"
                            onClick={() => deleteUserMutation.mutate(user.id)}
                            disabled={deleteUserMutation.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </ProtectedRoute>
  );
}