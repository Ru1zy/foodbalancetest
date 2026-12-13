import { notFound, redirect } from "next/navigation";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";

export default async function AdminPage() {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    notFound();
  }
  redirect("/admin/orders");
}
