import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import CalorieCalculator from "@/components/CalorieCalculator";
import { getTariffs } from "@/app/actions/menu-impl";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Калькулятор калорій - Food Balance",
  description:
    "Розрахуйте індивідуальну норму калорій та КБЖВ за формулою Міффліна-Сан Жеора і підберіть готовий раціон Food Balance у Запоріжжі.",
};

export default async function CalculatorPage() {
  const tariffs = await getTariffs();

  return (
    <section className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      <div className="mb-5">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Повернутися до вибору раціонів</span>
        </Link>
      </div>

      <CalorieCalculator
        mode="full"
        availableTariffNames={tariffs.map((t) => t.name)}
      />
    </section>
  );
}
