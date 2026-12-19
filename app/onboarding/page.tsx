"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

type Step = "phone" | "otp";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [botNotStartedUrl, setBotNotStartedUrl] = useState<string | null>(null);
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string>("");

  // Check if user needs onboarding
  useEffect(() => {
    async function checkUser() {
      try {
        const response = await fetch("/api/user/profile");
        if (response.ok) {
          const data = await response.json();
          if (data.user && !data.user.phone.startsWith("google_")) {
            window.location.replace("/profile");
          }
        }
      } catch (error) {
        console.error("Failed to check user:", error);
      }
    }
    checkUser();
  }, [router]);

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setBotNotStartedUrl(null);

    try {
      const response = await fetch("/api/user/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message || "Помилка при обробці запиту");
        if (data.botNotStarted) {
          const username =
            data.botUsername || process.env.NEXT_PUBLIC_BOT_USERNAME || "fooddevtestbot";
          setBotNotStartedUrl(`https://t.me/${username}?start=start`);
        }
        return;
      }

      if (data.requireOtp) {
        setStep("otp");
        setOtpMessage(data.message || "Код надіслано в Telegram");
      } else if (data.success) {
        window.location.href = "/profile";
      }
    } catch (error) {
      console.error("Onboarding error:", error);
      setError("Помилка з'єднання. Спробуйте ще раз.");
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchToTelegramLogin = async () => {
    setIsSwitchingAccount(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (logoutErr) {
      console.error("Failed to logout before switching account:", logoutErr);
    } finally {
      window.location.href = "/checkout?auth=required&returnTo=%2Fcheckout";
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/user/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code: otp }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message || "Неправильний код підтвердження");
        return;
      }

      if (data.success) {
        window.location.href = "/profile";
      }
    } catch (error) {
      console.error("Merge error:", error);
      setError("Помилка з'єднання. Спробуйте ще раз.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl p-8">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Завершення реєстрації</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-slate-400">
            {step === "phone"
              ? "Введіть ваш номер телефону для завершення налаштування акаунта"
              : "Введіть код підтвердження з Telegram"}
          </p>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center justify-center mb-8">
          <div className={`flex items-center ${step === "phone" ? "text-emerald-600" : "text-gray-400"}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${step === "phone" ? "bg-emerald-600 text-white" : "bg-gray-200 dark:bg-slate-700"}`}>
              1
            </div>
            <span className="ml-2 text-sm font-medium">Телефон</span>
          </div>
          <div className="w-12 h-0.5 bg-gray-200 dark:bg-slate-700 mx-4"></div>
          <div className={`flex items-center ${step === "otp" ? "text-emerald-600" : "text-gray-400"}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${step === "otp" ? "bg-emerald-600 text-white" : "bg-gray-200 dark:bg-slate-700"}`}>
              2
            </div>
            <span className="ml-2 text-sm font-medium">Код</span>
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-sm text-red-800 dark:text-red-300 space-y-3">
            <p>⚠️ {error}</p>
            {botNotStartedUrl && (
              <div className="flex flex-col gap-2 pt-1">
                <a
                  href={botNotStartedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition active:scale-95"
                >
                  <span>✈️</span>
                  <span>Відкрити Telegram-бота (натисніть Start)</span>
                </a>
                <button
                  type="button"
                  onClick={handleSwitchToTelegramLogin}
                  disabled={isSwitchingAccount}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition active:scale-95 cursor-pointer"
                >
                  <span>🔄</span>
                  <span>
                    {isSwitchingAccount
                      ? "Переходимо..."
                      : "Вийти та увійти одразу через Telegram"}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* OTP Message */}
        {otpMessage && step === "otp" && (
          <div className="mb-6 p-4 bg-blue-50 border border-blue-200 dark:border-blue-800 rounded-xl text-sm text-blue-800">
            ✉️ {otpMessage}
          </div>
        )}

        {/* Step 1: Phone Input */}
        {step === "phone" && (
          <form onSubmit={handlePhoneSubmit} className="space-y-6">
            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-2">
                Номер телефону
              </label>
              <input
                type="tel"
                id="phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+380501234567"
                className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 caret-emerald-600 placeholder:text-gray-400 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 dark:border-emerald-400 outline-none transition-all"
                required
                disabled={loading}
              />
              <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
                Формат: +380501234567 або 0501234567
              </p>
            </div>

            <button
              type="submit"
              disabled={loading || !phone}
              className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold py-3 px-6 rounded-xl transition-all active:scale-95"
            >
              {loading ? "Обробка..." : "Продовжити"}
            </button>
          </form>
        )}

        {/* Step 2: OTP Input */}
        {step === "otp" && (
          <form onSubmit={handleOtpSubmit} className="space-y-6">
            <div>
              <label htmlFor="otp" className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-2">
                Код підтвердження
              </label>
              <input
                type="text"
                id="otp"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                maxLength={6}
                className="w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-xl text-center text-2xl font-bold tracking-widest text-gray-900 dark:text-slate-100 bg-white dark:bg-slate-900 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 dark:border-emerald-400 outline-none transition-all"
                required
                disabled={loading}
                autoFocus
              />
              <p className="mt-2 text-xs text-gray-500 dark:text-slate-400 text-center">
                Введіть 6-значний код з Telegram
              </p>
            </div>

            <div className="space-y-3">
              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold py-3 px-6 rounded-xl transition-all active:scale-95"
              >
                {loading ? "Перевірка..." : "Підтвердити"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep("phone");
                  setOtp("");
                  setError(null);
                  setOtpMessage("");
                }}
                className="w-full bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 font-medium py-3 px-6 rounded-xl transition-all"
                disabled={loading}
              >
                Використати інший номер
              </button>
            </div>
          </form>
        )}

        {/* Footer */}
        <div className="mt-8 pt-6 border-t border-gray-200 dark:border-slate-700">
          <p className="text-xs text-gray-500 dark:text-slate-400 text-center">
            🔒 Ваші дані захищені та використовуються тільки для оформлення замовлень
          </p>
        </div>
      </div>
    </div>
  );
}
