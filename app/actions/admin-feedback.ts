"use server";

import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { revalidatePath } from "next/cache";
import { normalizeReviewDisplayName } from "@/lib/review-name";

async function ensureAdmin() {
  const admin = await getAuthenticatedAdminUser();
  if (!admin) {
    throw new Error("Неавторизований доступ. Потрібні права адміністратора.");
  }
  return admin;
}

export async function updateTicketStatusAction(
  ticketId: string,
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED",
  adminNotes?: string
) {
  try {
    await ensureAdmin();

    await prisma.supportTicket.update({
      where: { id: ticketId },
      data: {
        status,
        ...(adminNotes !== undefined ? { adminNotes } : {}),
      },
    });

    revalidatePath("/admin/feedback");
    return { ok: true };
  } catch (error: unknown) {
    console.error("Error updating ticket status:", error);
    const message = error instanceof Error ? error.message : "Помилка оновлення статусу";
    return { ok: false, error: message };
  }
}

export async function deleteTicketAction(ticketId: string) {
  try {
    await ensureAdmin();

    await prisma.supportTicket.delete({
      where: { id: ticketId },
    });

    revalidatePath("/admin/feedback");
    return { ok: true };
  } catch (error: unknown) {
    console.error("Error deleting ticket:", error);
    const message = error instanceof Error ? error.message : "Помилка видалення звернення";
    return { ok: false, error: message };
  }
}

export async function moderateReviewAction(
  reviewId: string,
  status: "APPROVED" | "REJECTED" | "PENDING",
  adminReply?: string,
  displayName?: string,
  rejectionReason?: string
) {
  try {
    await ensureAdmin();

    const data: {
      status: string;
      rejectionReason?: string | null;
      adminReply?: string | null;
      adminReplyAt?: Date | null;
      displayName?: string | null;
    } = { status };

    if (status === "REJECTED") {
      if (rejectionReason !== undefined) {
        const trimmedReason = rejectionReason.trim().slice(0, 500);
        data.rejectionReason = trimmedReason.length > 0 ? trimmedReason : null;
      }
    } else {
      data.rejectionReason = null;
    }

    if (adminReply !== undefined) {
      const trimmed = adminReply.trim();
      data.adminReply = trimmed.length > 0 ? trimmed : null;
      data.adminReplyAt = trimmed.length > 0 ? new Date() : null;
    }

    if (displayName !== undefined) {
      data.displayName = normalizeReviewDisplayName(displayName);
    }

    await prisma.review.update({
      where: { id: reviewId },
      data,
    });

    revalidatePath("/admin/feedback");
    revalidatePath("/");
    revalidatePath("/profile");
    return { ok: true };
  } catch (error: unknown) {
    console.error("Error moderating review:", error);
    const message = error instanceof Error ? error.message : "Помилка модерації відгуку";
    return { ok: false, error: message };
  }
}

export async function updateReviewRejectionReasonAction(
  reviewId: string,
  rejectionReason: string
) {
  try {
    await ensureAdmin();

    const trimmed = rejectionReason.trim().slice(0, 500);
    const normalized = trimmed.length > 0 ? trimmed : null;

    await prisma.review.update({
      where: { id: reviewId },
      data: { rejectionReason: normalized },
    });

    revalidatePath("/admin/feedback");
    revalidatePath("/profile");
    return { ok: true, rejectionReason: normalized };
  } catch (error: unknown) {
    console.error("Error updating review rejectionReason:", error);
    const message = error instanceof Error ? error.message : "Помилка збереження причини";
    return { ok: false, error: message };
  }
}

export async function updateReviewDisplayNameAction(
  reviewId: string,
  displayName: string
) {
  try {
    await ensureAdmin();

    const normalized = normalizeReviewDisplayName(displayName);
    await prisma.review.update({
      where: { id: reviewId },
      data: { displayName: normalized },
    });

    revalidatePath("/admin/feedback");
    revalidatePath("/");
    return { ok: true, displayName: normalized };
  } catch (error: unknown) {
    console.error("Error updating review displayName:", error);
    const message = error instanceof Error ? error.message : "Помилка оновлення імені";
    return { ok: false, error: message };
  }
}

export async function replyToReviewAction(
  reviewId: string,
  adminReply: string
) {
  try {
    await ensureAdmin();

    const trimmed = adminReply.trim();

    await prisma.review.update({
      where: { id: reviewId },
      data: {
        adminReply: trimmed.length > 0 ? trimmed : null,
        adminReplyAt: trimmed.length > 0 ? new Date() : null,
      },
    });

    revalidatePath("/admin/feedback");
    revalidatePath("/");
    return { ok: true };
  } catch (error: unknown) {
    console.error("Error saving admin reply:", error);
    const message = error instanceof Error ? error.message : "Помилка збереження відповіді";
    return { ok: false, error: message };
  }
}

export async function deleteReviewAction(reviewId: string) {
  try {
    await ensureAdmin();

    await prisma.review.delete({
      where: { id: reviewId },
    });

    revalidatePath("/admin/feedback");
    revalidatePath("/");
    return { ok: true };
  } catch (error: unknown) {
    console.error("Error deleting review:", error);
    const message = error instanceof Error ? error.message : "Помилка видалення відгуку";
    return { ok: false, error: message };
  }
}
