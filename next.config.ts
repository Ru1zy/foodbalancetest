import type { NextConfig } from "next";

type RemotePattern = NonNullable<
  NonNullable<NextConfig["images"]>["remotePatterns"]
>[number];

// Existing Vercel Blob images keep working while that store exists.
// Cloudflare R2 and Supabase hosts are allowed by default for uploaded assets.
const remotePatterns: RemotePattern[] = [
  {
    protocol: "https",
    hostname: "*.public.blob.vercel-storage.com",
  },
  {
    protocol: "https",
    hostname: "*.r2.dev",
  },
  {
    protocol: "https",
    hostname: "*.supabase.co",
  },
];

// Allow the S3-compatible public storage host (Supabase/R2/etc.) if configured,
// so next/image can render newly uploaded photos.
const publicBase = process.env.S3_PUBLIC_BASE_URL;
if (publicBase) {
  try {
    const { protocol, hostname } = new URL(publicBase);
    remotePatterns.push({
      protocol: protocol.replace(":", "") as "http" | "https",
      hostname,
    });
  } catch {
    // Ignore a malformed S3_PUBLIC_BASE_URL — image optimization for that host
    // just won't be enabled.
  }
}

const allowedOrigins = [
  "foodbalance.com.ua",
  "www.foodbalance.com.ua",
  "foodbalancetest-production-5092.up.railway.app",
  "foodbalance.zp.ua",
];

if (process.env.NODE_ENV !== "production") {
  allowedOrigins.push("localhost:3000");
}

const appBaseUrl = process.env.APP_BASE_URL;
if (appBaseUrl) {
  try {
    const { host } = new URL(appBaseUrl);
    if (host && !allowedOrigins.includes(host)) {
      allowedOrigins.push(host);
    }
  } catch {
    // Ignore invalid APP_BASE_URL
  }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
      allowedOrigins,
    },
  },
  images: {
    remotePatterns,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self)",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org telegram:; object-src 'none'; base-uri 'self';",
          },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self';",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
