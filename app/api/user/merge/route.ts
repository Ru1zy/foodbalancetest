import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { verifyAuthToken, createAuthToken, AUTH_TOKEN_MAX_AGE } from "@/lib/auth-token";
import { normalizePhone } from "@/lib/phone-utils";
import { assertSameOriginRequest } from "@/lib/server-security";

export const runtime = "nodejs";

type MergeRequest = {
  phone: string;
  code: string;
};

export async function POST(request: Request) {
  if (!assertSameOriginRequest(request)) {
    return NextResponse.json({ message: "Forbidden", ok: false }, { status: 403 });
  }

  try {
    // Get current user from session
    const cookieStore = await cookies();
    const authToken = cookieStore.get("auth_token")?.value;

    if (!authToken) {
      return NextResponse.json(
        { message: "Unauthorized", ok: false },
        { status: 401 }
      );
    }

    let currentUserId: string | null = null;
    try {
      currentUserId = await verifyAuthToken(authToken);
    } catch {
      currentUserId = null;
    }

    if (!currentUserId) {
      return NextResponse.json(
        { message: "Invalid session", ok: false },
        { status: 401 }
      );
    }

    // Parse request body
    const body = (await request.json()) as MergeRequest;
    const normalizedPhone = normalizePhone(body.phone);
    const code = body.code?.trim();

    if (!normalizedPhone || !code) {
      return NextResponse.json(
        { message: "Неправильний формат даних", ok: false },
        { status: 400 }
      );
    }

    // Rate limit OTP verification attempts
    const { otpGuessLimiter } = await import("@/lib/rate-limit");
    if (!otpGuessLimiter.check(currentUserId) || !otpGuessLimiter.check(normalizedPhone)) {
      const remaining = Math.max(
        otpGuessLimiter.getRemainingCooldownSeconds(currentUserId),
        otpGuessLimiter.getRemainingCooldownSeconds(normalizedPhone)
      );
      const mins = Math.max(1, Math.ceil(remaining / 60));
      return NextResponse.json(
        { message: `Забагато спроб введення. Зачекайте ${mins} хв перед наступною спробою.`, ok: false },
        { status: 429 }
      );
    }

    // Validate OTP
    const mergeToken = await prisma.mergeToken.findUnique({
      where: { phone: normalizedPhone },
    });

    if (!mergeToken) {
      return NextResponse.json(
        { message: "Код підтвердження не знайдено або термін його дії закінчився", ok: false },
        { status: 400 }
      );
    }

    // Verify token belongs to the requesting user session
    if (mergeToken.targetUserId && mergeToken.targetUserId !== currentUserId) {
      return NextResponse.json(
        { message: "Недійсний запит об'єднання", ok: false },
        { status: 403 }
      );
    }

    // Check if expired
    if (mergeToken.expiresAt < new Date()) {
      await prisma.mergeToken.delete({
        where: { phone: normalizedPhone },
      }).catch(() => {});

      return NextResponse.json(
        { message: "Термін дії коду вичерпано. Спробуйте ще раз.", ok: false },
        { status: 400 }
      );
    }

    // Check if max attempts exceeded
    if (mergeToken.attempts >= 5) {
      await prisma.mergeToken.delete({
        where: { phone: normalizedPhone },
      }).catch(() => {});

      return NextResponse.json(
        { message: "Вичерпано ліміт спроб. Запитайте новий код.", ok: false },
        { status: 429 }
      );
    }

    // Check if code matches (constant-time comparison)
    const { timingSafeEqual } = await import("node:crypto");
    const expBuf = Buffer.from(mergeToken.code);
    const actBuf = Buffer.from(code);
    const isMatch = expBuf.length === actBuf.length && timingSafeEqual(expBuf, actBuf);

    if (!isMatch) {
      const nextAttempts = mergeToken.attempts + 1;
      if (nextAttempts >= 5) {
        await prisma.mergeToken.delete({
          where: { phone: normalizedPhone },
        }).catch(() => {});

        return NextResponse.json(
          { message: "Неправильний код. Ліміт спроб вичерпано, запитайте новий код.", ok: false },
          { status: 429 }
        );
      }

      await prisma.mergeToken.update({
        where: { phone: normalizedPhone },
        data: { attempts: nextAttempts },
      });

      return NextResponse.json(
        { message: `Неправильний код підтвердження. Залишилось спроб: ${5 - nextAttempts}`, ok: false },
        { status: 400 }
      );
    }

    // Reset rate limiter on correct code
    otpGuessLimiter.reset(currentUserId);
    otpGuessLimiter.reset(normalizedPhone);

    // Get current user (Google user with placeholder phone)
    const currentUser = await prisma.user.findUnique({
      where: { id: currentUserId },
      select: {
        id: true,
        email: true,
        googleId: true,
        avatarUrl: true,
        phone: true,
      },
    });

    if (!currentUser) {
      return NextResponse.json(
        { message: "User not found", ok: false },
        { status: 404 }
      );
    }

    // Get old user (Telegram user with real phone)
    const oldUser = await prisma.user.findUnique({
      where: { phone: normalizedPhone },
      select: { id: true, chatId: true, email: true, googleId: true, avatarUrl: true },
    });

    if (!oldUser) {
      return NextResponse.json(
        { message: "Користувача з цим номером не знайдено", ok: false },
        { status: 404 }
      );
    }

    // Perform account merge in transaction
    // CRITICAL: Delete temp user FIRST to free up unique constraints (email, googleId)
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Transfer orders from current user to old user (if any)
      await tx.order.updateMany({
        where: { userId: currentUser.id },
        data: { userId: oldUser.id },
      });

      // Transfer subscription purchases from current user to old user
      await tx.subscriptionPurchase.updateMany({
        where: { userId: currentUser.id },
        data: { userId: oldUser.id },
      });

      // Transfer reviews from current user to old user
      await tx.review.updateMany({
        where: { userId: currentUser.id },
        data: { userId: oldUser.id },
      });

      // Transfer support tickets from current user to old user
      await tx.supportTicket.updateMany({
        where: { userId: currentUser.id },
        data: { userId: oldUser.id },
      });

      // Transfer balances from current user to old user (if any)
      const currentBalances = await tx.userBalance.findMany({
        where: { userId: currentUser.id },
      });

      for (const balance of currentBalances) {
        const existingBalance = await tx.userBalance.findUnique({
          where: {
            userId_packageId: {
              userId: oldUser.id,
              packageId: balance.packageId,
            },
          },
        });

        if (existingBalance) {
          // Merge balances
          await tx.userBalance.update({
            where: {
              userId_packageId: {
                userId: oldUser.id,
                packageId: balance.packageId,
              },
            },
            data: {
              totalDays: existingBalance.totalDays + balance.totalDays,
              usedDays: existingBalance.usedDays + balance.usedDays,
            },
          });
        } else {
          // Transfer balance
          await tx.userBalance.update({
            where: { id: balance.id },
            data: { userId: oldUser.id },
          });
        }
      }

      // Step 1: DELETE current user (placeholder) to free unique constraints
      await tx.user.delete({
        where: { id: currentUser.id },
      });

      // Step 2: UPDATE old user with Google data (now constraints are free)
      await tx.user.update({
        where: { id: oldUser.id },
        data: {
          email: currentUser.email || oldUser.email,
          googleId: currentUser.googleId || oldUser.googleId,
          avatarUrl: currentUser.avatarUrl || oldUser.avatarUrl,
        },
      });

      // Step 3: Delete OTP token
      await tx.mergeToken.delete({
        where: { phone: normalizedPhone },
      });
    });

    // Create new session token for the merged user
    const newToken = await createAuthToken(oldUser.id);

    // Update cookie to point to old user
    cookieStore.set("auth_token", newToken, {
      httpOnly: true,
      maxAge: AUTH_TOKEN_MAX_AGE,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });

    return NextResponse.json({
      success: true,
      ok: true,
      message: "Акаунти успішно об'єднано",
    });
  } catch (error) {
    console.error("Merge error:", error);
    return NextResponse.json(
      { message: "Internal server error", ok: false },
      { status: 500 }
    );
  }
}
