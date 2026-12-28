import type { Metadata, Viewport } from "next";
import { Comfortaa } from "next/font/google";
import TelegramProvider from "@/components/TelegramProvider";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AnimatedBackground from "@/components/AnimatedBackground";
import CursorSpotlight from "@/components/CursorSpotlight";
import GradientOrbs from "@/components/GradientOrbs";
import ConditionalWrapper from "@/components/ConditionalWrapper";
import SupportWidget from "@/components/SupportWidget";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Toaster } from "react-hot-toast";
import GlobalAuthModal from "@/components/GlobalAuthModal";
import { getPublicSettings } from "@/app/actions/settings";
import {
  getAnnouncementTickerConfig,
  getSeasonalThemeConfig,
} from "@/app/actions/appearance";
import AnnouncementTicker from "@/components/AnnouncementTicker";
import { SeasonalThemeProvider } from "@/components/seasonal/SeasonalThemeContext";
import SeasonalParticlesCanvas from "@/components/seasonal/SeasonalParticlesCanvas";
import SeasonalBanner from "@/components/seasonal/SeasonalBanner";
import { CityProvider } from "@/components/CityContext";
import CityPreviewBanner from "@/components/CityPreviewBanner";
import { getActiveCityContext } from "@/lib/city-server";
import { LEGACY_BOOTSTRAP_SCRIPT } from "@/lib/legacyCompat";
import { ACCESSIBILITY_BOOTSTRAP_SCRIPT } from "@/lib/accessibility";
import { AccessibilityProvider } from "@/components/AccessibilityContext";
import "./globals.css";

const comfortaa = Comfortaa({
  subsets: ["latin", "cyrillic"],
  variable: "--font-comfortaa",
  display: "swap",
  fallback: ["Segoe UI", "Trebuchet MS", "Arial", "sans-serif"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || process.env.APP_BASE_URL || "https://foodbalance.com.ua"),
  title: "Food Balance — Доставка здорового харчування та раціонів у Запоріжжі",
  description: "Сервіс доставки збалансованого здорового харчування та готових раціонів по м. Запоріжжя на кожен день. Свіжі страви з підрахунком калорій для схуднення, підтримки та спорту. Замовляйте онлайн!",
  keywords: [
    "доставка здорового харчування запоріжжя",
    "доставка їжі запоріжжя",
    "правильне харчування запоріжжя",
    "готові раціони запоріжжя",
    "доставка здорового харчування",
    "правильне харчування",
    "раціони їжі",
    "меню для схуднення",
    "спортивне харчування",
    "Food Balance",
    "збалансоване харчування",
    "готові раціони на кожен день",
    "підрахунок калорій",
    "дієтичне харчування",
  ],
  alternates: {
    canonical: "https://foodbalance.com.ua",
  },
  icons: {
    icon: "/icon.png",
    apple: "/icon.png",
  },
  openGraph: {
    type: "website",
    locale: "uk_UA",
    url: "https://foodbalance.com.ua",
    siteName: "Food Balance",
    title: "Food Balance — Доставка здорового харчування та раціонів у Запоріжжі",
    description: "Сервіс доставки збалансованого здорового харчування та готових раціонів по м. Запоріжжя на кожен день. Свіжі страви з підрахунком калорій для схуднення, підтримки та спорту.",
    images: [
      {
        url: "/icon.png",
        width: 500,
        height: 500,
        alt: "Food Balance — Доставка здорового харчування у Запоріжжі",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "Food Balance — Доставка здорового харчування та раціонів у Запоріжжі",
    description: "Сервіс доставки збалансованого здорового харчування та готових раціонів по м. Запоріжжя на кожен день. Свіжі страви з підрахунком калорій для схуднення, підтримки та спорту.",
    images: ["/icon.png"],
  },
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "FoodEstablishment",
  name: "Food Balance",
  image: "https://foodbalance.com.ua/icon.png",
  url: "https://foodbalance.com.ua",
  description:
    "Сервіс доставки збалансованого здорового харчування та готових раціонів по м. Запоріжжя на кожен день. Свіжі страви з підрахунком калорій для схуднення, підтримки та спорту.",
  servesCuisine: "Здорове харчування, Дієтичне харчування, Фітнес-раціони",
  priceRange: "₴₴",
  currenciesAccepted: "UAH",
  paymentAccepted: "Готівка, Оплата карткою онлайн, Monobank",
  address: {
    "@type": "PostalAddress",
    addressLocality: "Запоріжжя",
    addressRegion: "Запорізька область",
    addressCountry: "UA",
  },
  areaServed: {
    "@type": "City",
    name: "Запоріжжя",
  },
  hasMenu: "https://foodbalance.com.ua/#menu",
  potentialAction: {
    "@type": "OrderAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: "https://foodbalance.com.ua/",
      inLanguage: "uk-UA",
      actionPlatform: [
        "http://schema.org/DesktopWebPlatform",
        "http://schema.org/MobileWebPlatform",
      ],
    },
    deliveryMethod: "http://purl.org/goodrelations/v1#DeliveryModeOwnFleet",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [publicSettings, seasonalConfig, tickerConfig, cityCtx] = await Promise.all([
    getPublicSettings(),
    getSeasonalThemeConfig(),
    getAnnouncementTickerConfig(),
    getActiveCityContext(),
  ]);

  return (
    <html
      lang="uk"
      className={`${comfortaa.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: LEGACY_BOOTSTRAP_SCRIPT }}
        />
        <script
          dangerouslySetInnerHTML={{ __html: ACCESSIBILITY_BOOTSTRAP_SCRIPT }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
      </head>
      <body className="flex min-h-[100dvh] flex-col text-slate-900 dark:text-slate-100 transition-colors duration-300">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[1000] focus:rounded-xl focus:bg-emerald-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-black focus:text-white focus:shadow-xl"
        >
          Перейти до основного вмісту
        </a>
        <AccessibilityProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem={false}
            disableTransitionOnChange
          >
            <SeasonalThemeProvider config={seasonalConfig}>
              <CityProvider
                initialCityId={cityCtx.cityId}
                canPreviewCities={cityCtx.canPreviewCities}
              >
                <GradientOrbs />
                <CursorSpotlight />
                <AnimatedBackground />

                <ConditionalWrapper>
                  <SeasonalParticlesCanvas />
                  <Header />
                  <CityPreviewBanner />
                  <AnnouncementTicker config={tickerConfig} />
                  <SeasonalBanner />
                </ConditionalWrapper>

                <main id="main-content" tabIndex={-1} className="relative flex-grow flex flex-col focus:outline-none">
                  <TelegramProvider>{children}</TelegramProvider>
                </main>

                <ConditionalWrapper>
                  <Footer />
                  <SupportWidget
                    telegramUrl={publicSettings.telegramUrl}
                    contactPhone={publicSettings.contactPhone}
                  />
                </ConditionalWrapper>
                <Toaster 
                  position="bottom-center"
                  toastOptions={{
                    className: 'dark:bg-slate-800 dark:text-slate-100',
                    duration: 4000,
                  }}
                />
                <GlobalAuthModal />
              </CityProvider>
            </SeasonalThemeProvider>
          </ThemeProvider>
        </AccessibilityProvider>
      </body>
    </html>
  );
}
