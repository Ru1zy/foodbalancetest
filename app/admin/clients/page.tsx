import Link from "next/link";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import ClientsPageClient from "./ClientsPageClient";

export const dynamic = "force-dynamic";

export default async function AdminClientsPage() {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return (
      <main className="min-h-[100dvh] bg-gray-100 dark:bg-slate-800 px-4 py-8 text-gray-800 dark:text-slate-200 sm:px-6">
        <section className="mx-auto max-w-2xl rounded-xl bg-white dark:bg-slate-900 p-8 shadow-sm ring-1 ring-gray-200">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Доступ заборонено</h1>
          <p className="mt-3 text-sm text-gray-600 dark:text-slate-400">
            Увійдіть як адміністратор, щоб переглянути клієнтів.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex rounded-xl bg-gray-900 dark:bg-slate-800 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-600"
          >
            Повернутися на головну
          </Link>
        </section>
      </main>
    );
  }

  const clients = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      googleId: true,
      avatarUrl: true,
      chatId: true,
      address: true,
      notes: true,
      defaultPackage: true,
      defaultCutlery: true,
      trialUsed: true,
      _count: {
        select: {
          orders: true,
          subscriptionPurchases: true,
          reviews: true,
          supportTickets: true,
          promoCodes: true,
        },
      },
      balances: {
        select: {
          packageId: true,
          totalDays: true,
          usedDays: true,
        },
      },
    },
    orderBy: {
      name: "asc",
    },
  });

  return (
    <main className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 px-4 py-8 text-gray-800 dark:text-slate-200 sm:px-6">
      <section className="mx-auto w-full px-6">
        <div className="mb-8 flex flex-col gap-4 rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-sm sm:flex-row sm:items-end sm:justify-between sm:p-8">
          <div>
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 transition hover:text-blue-700"
            >
              <span>←</span> До замовлень
            </Link>
            <h1 className="mt-4 text-4xl font-bold bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
              Клієнти (CRM)
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              База клієнтів з історією замовлень та контактною інформацією.
            </p>
          </div>
          <div className="rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 px-5 py-3 text-sm text-white shadow-lg">
            <div className="flex items-center gap-2">
              <span className="text-blue-100">👤</span>
              <span className="font-semibold">{adminUser.name}</span>
            </div>
          </div>
        </div>

        <ClientsPageClient clients={clients} />
      </section>
    </main>
  );
}
