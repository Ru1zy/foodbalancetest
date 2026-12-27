import { notFound } from "next/navigation";
import { canAccessFinanceAdmin, getAuthenticatedAdminUser } from "@/lib/admin-auth";
import AdminLayoutClient from "./AdminLayoutClient";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    notFound();
  }

  return (
    <AdminLayoutClient canAccessFinance={canAccessFinanceAdmin(adminUser)}>
      {children}
    </AdminLayoutClient>
  );
}
