export class RateLimiter {
  private cache: Map<string, { count: number; expiresAt: number }>;
  private maxRequests: number;
  private windowMs: number;

  constructor(maxRequests: number, windowMs: number) {
    this.cache = new Map();
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  public check(identifier: string): boolean {
    const now = Date.now();
    if (this.cache.size > 1000) {
      this.cleanup();
      if (this.cache.size > 2000) {
        const iter = this.cache.keys();
        for (let i = 0; i < 200; i++) {
          const next = iter.next();
          if (next.done) break;
          this.cache.delete(next.value);
        }
      }
    }
    const record = this.cache.get(identifier);

    if (!record) {
      this.cache.set(identifier, {
        count: 1,
        expiresAt: now + this.windowMs,
      });
      return true;
    }

    if (now > record.expiresAt) {
      // Window expired, reset
      this.cache.set(identifier, {
        count: 1,
        expiresAt: now + this.windowMs,
      });
      return true;
    }

    if (record.count >= this.maxRequests) {
      return false; // Rate limit exceeded
    }

    // Increment count
    record.count += 1;
    this.cache.set(identifier, record);
    return true;
  }

  public isBlocked(identifier: string): boolean {
    const now = Date.now();
    const record = this.cache.get(identifier);
    if (!record) return false;
    if (now > record.expiresAt) return false;
    return record.count >= this.maxRequests;
  }

  public getRemainingCooldownSeconds(identifier: string): number {
    const now = Date.now();
    const record = this.cache.get(identifier);
    if (!record) return 0;
    if (now > record.expiresAt) return 0;
    if (record.count >= this.maxRequests) {
      return Math.ceil((record.expiresAt - now) / 1000);
    }
    return 0;
  }

  public reset(identifier: string) {
    this.cache.delete(identifier);
  }

  // Optional: cleanup expired entries periodically if memory becomes an issue
  public cleanup() {
    const now = Date.now();
    for (const [key, value] of this.cache.entries()) {
      if (now > value.expiresAt) {
        this.cache.delete(key);
      }
    }
  }
}

// Global singleton instances to persist across hot reloads in development
// and across invocations in production (per isolated Node instance)
const globalForRateLimiter = globalThis as unknown as {
  checkoutLimiter: RateLimiter | undefined;
  otpRequestLimiter: RateLimiter | undefined;
  otpGuessLimiter: RateLimiter | undefined;
  receiptUploadLimiter: RateLimiter | undefined;
  trialCheckLimiter: RateLimiter | undefined;
  subscriptionLimiter: RateLimiter | undefined;
  supportTicketLimiter: RateLimiter | undefined;
  reviewLimiter: RateLimiter | undefined;
  profileUpdateLimiter: RateLimiter | undefined;
  paymentRetryLimiter: RateLimiter | undefined;
  telegramAuthLimiter: RateLimiter | undefined;
  addressLimiter: RateLimiter | undefined;
};

// Checkout: max 3 requests per 1 minute
export const checkoutLimiter =
  globalForRateLimiter.checkoutLimiter ?? new RateLimiter(3, 60 * 1000);

// OTP Request (onboarding): max 2 requests per 60 seconds per phone/IP
export const otpRequestLimiter =
  globalForRateLimiter.otpRequestLimiter ?? new RateLimiter(2, 60 * 1000);

// OTP Verification (merge): max 5 attempts per 5 minutes
export const otpGuessLimiter =
  globalForRateLimiter.otpGuessLimiter ?? new RateLimiter(5, 5 * 60 * 1000);

// Receipt upload: max 5 uploads per 10 minutes
export const receiptUploadLimiter =
  globalForRateLimiter.receiptUploadLimiter ?? new RateLimiter(5, 10 * 60 * 1000);

// Trial eligibility lookup on checkout phone typing: max 30 checks per minute
export const trialCheckLimiter =
  globalForRateLimiter.trialCheckLimiter ?? new RateLimiter(30, 60 * 1000);

// Subscription creation: max 4 requests per 10 minutes per user
export const subscriptionLimiter =
  globalForRateLimiter.subscriptionLimiter ?? new RateLimiter(4, 10 * 60 * 1000);

// Support tickets: max 3 requests per 10 minutes
export const supportTicketLimiter =
  globalForRateLimiter.supportTicketLimiter ?? new RateLimiter(3, 10 * 60 * 1000);

// Reviews: max 3 submissions per 10 minutes per user
export const reviewLimiter =
  globalForRateLimiter.reviewLimiter ?? new RateLimiter(3, 10 * 60 * 1000);

// Profile update & onboarding lookups: max 10 per 5 minutes
export const profileUpdateLimiter =
  globalForRateLimiter.profileUpdateLimiter ?? new RateLimiter(10, 5 * 60 * 1000);

// Monobank payment retry link generation: max 10 per 5 minutes
export const paymentRetryLimiter =
  globalForRateLimiter.paymentRetryLimiter ?? new RateLimiter(10, 5 * 60 * 1000);

// Telegram deeplink generate/check: max 40 requests per minute per IP
export const telegramAuthLimiter =
  globalForRateLimiter.telegramAuthLimiter ?? new RateLimiter(40, 60 * 1000);

// Address search & reverse geocoding: max 30 requests per minute per IP
export const addressLimiter =
  globalForRateLimiter.addressLimiter ?? new RateLimiter(30, 60 * 1000);

if (process.env.NODE_ENV !== "production") {
  globalForRateLimiter.checkoutLimiter = checkoutLimiter;
  globalForRateLimiter.otpRequestLimiter = otpRequestLimiter;
  globalForRateLimiter.otpGuessLimiter = otpGuessLimiter;
  globalForRateLimiter.receiptUploadLimiter = receiptUploadLimiter;
  globalForRateLimiter.trialCheckLimiter = trialCheckLimiter;
  globalForRateLimiter.subscriptionLimiter = subscriptionLimiter;
  globalForRateLimiter.supportTicketLimiter = supportTicketLimiter;
  globalForRateLimiter.reviewLimiter = reviewLimiter;
  globalForRateLimiter.profileUpdateLimiter = profileUpdateLimiter;
  globalForRateLimiter.paymentRetryLimiter = paymentRetryLimiter;
  globalForRateLimiter.telegramAuthLimiter = telegramAuthLimiter;
  globalForRateLimiter.addressLimiter = addressLimiter;
}

