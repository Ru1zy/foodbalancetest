"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Star, X, ChevronRight, CheckCircle2, Maximize2, PenLine } from "lucide-react";
import { getPublicReviewsAction } from "@/app/actions/feedback";
import FractionalRatingStars from "@/components/FractionalRatingStars";

type PublicReview = {
  id: string;
  userName: string;
  userAvatar: string | null;
  rating: number;
  comment: string;
  photoUrl: string | null;
  adminReply: string | null;
  adminReplyAt: Date | null;
  createdAt: Date;
};

type Props = {
  initialReviews?: PublicReview[];
  initialSummary?: { totalCount: number; avgRating: number };
};

export default function LandingReviewsSection({
  initialReviews = [],
  initialSummary = { totalCount: 0, avgRating: 5.0 },
}: Props) {
  const [reviews, setReviews] = useState<PublicReview[]>(initialReviews);
  const [summary, setSummary] = useState(initialSummary);
  const [isLoading, setIsLoading] = useState(initialReviews.length === 0);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeReviewDetail, setActiveReviewDetail] = useState<PublicReview | null>(null);
  const [selectedStarFilter, setSelectedStarFilter] = useState<number | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    if (initialReviews.length > 0) {
      return;
    }
    async function loadReviews() {
      const res = await getPublicReviewsAction();
      if (res.ok && res.reviews) {
        setReviews(res.reviews);
        setSummary(res.summary);
      }
      setIsLoading(false);
    }
    loadReviews();
  }, [initialReviews.length]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (previewPhotoUrl) {
          setPreviewPhotoUrl(null);
        } else if (activeReviewDetail) {
          setActiveReviewDetail(null);
        } else if (isModalOpen) {
          setIsModalOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewPhotoUrl, activeReviewDetail, isModalOpen]);

  if (isLoading || reviews.length === 0) {
    return null;
  }

  const filteredReviews = selectedStarFilter
    ? reviews.filter((r) => r.rating === selectedStarFilter)
    : reviews;

  // Show top 3-4 reviews directly on landing, rest accessible via modal
  const displayedReviews = reviews.slice(0, 4);

  return (
    <section className="w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-8 py-12">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold uppercase tracking-wider mb-2">
            <Star className="h-3.5 w-3.5 fill-current" /> Відгуки клієнтів
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            Що кажуть про Food Balance
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Чесні враження людей, які обрали здорове харчування щодня
          </p>
        </div>

        {/* Rating Score Summary Badge + Write Review Shortcut */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-sm">
            <div className="text-3xl font-black text-amber-500 dark:text-amber-400 leading-none">
              {summary.avgRating.toFixed(1)}
            </div>
            <div>
              <FractionalRatingStars
                rating={summary.avgRating}
                sizeClass="h-4 w-4"
                starSizePx={16}
              />
              <div className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                {summary.totalCount} {summary.totalCount === 1 ? "відгук" : summary.totalCount < 5 ? "відгуки" : "відгуків"}
              </div>
            </div>
          </div>

          <Link
            href="/profile?tab=review#profile-reviews"
            className="inline-flex items-center justify-center gap-2 min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-black text-white shadow-sm transition whitespace-nowrap"
          >
            <PenLine className="h-4 w-4 shrink-0" />
            <span>Написати відгук</span>
          </Link>
        </div>
      </div>

      {/* Grid of Reviews */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
        {displayedReviews.map((review) => {
          const isLong = review.comment.length > 200;
          return (
            <div
              key={review.id}
              className="flex flex-col justify-between rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm hover:shadow-md transition duration-200"
            >
              <div>
                {/* Header: User & Rating */}
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-bold text-base shadow-xs">
                      {review.userAvatar ? (
                        <img
                          src={review.userAvatar}
                          alt={review.userName}
                          className="h-full w-full object-cover rounded-2xl"
                        />
                      ) : (
                        review.userName.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 dark:text-white text-sm leading-snug">
                        {review.userName}
                      </h4>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        {new Date(review.createdAt).toLocaleDateString("uk-UA", {
                          day: "numeric",
                          month: "long",
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex text-amber-400">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-4 w-4 ${
                          s <= review.rating
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-300 dark:text-slate-700"
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Review Text with clamping to prevent towering cards */}
                <div className="relative">
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-4">
                    {review.comment}
                  </p>
                  {isLong && (
                    <button
                      type="button"
                      onClick={() => setActiveReviewDetail(review)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition cursor-pointer"
                    >
                      <span>Читати далі</span>
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* Attached Photo Thumbnail */}
                {review.photoUrl && (
                  <div className="mt-3.5">
                    <button
                      type="button"
                      onClick={() => setActiveReviewDetail(review)}
                      className="relative group block overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 focus:outline-hidden cursor-pointer w-full text-left"
                    >
                      <img
                        src={review.photoUrl}
                        alt="Фото до відгуку"
                        className="h-32 w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold">
                        🔍 Відкрити відгук з фото
                      </div>
                    </button>
                  </div>
                )}
              </div>

              {/* Admin Reply */}
              {review.adminReply && (
                <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 p-3.5 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Відповідь команди FoodBalance
                    </div>
                    <p className="text-xs text-emerald-900/90 dark:text-emerald-200/90 leading-relaxed line-clamp-2">
                      {review.adminReply}
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Button to view all reviews if more than 4 */}
      {reviews.length > 4 && (
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-sm shadow-xs transition cursor-pointer"
          >
            <span>Переглянути всі відгуки ({reviews.length})</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Dedicated Review Detail Modal (Side-by-side Photo + Text with smooth scroll) */}
      {activeReviewDetail && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setActiveReviewDetail(null)}
        >
          <div
            className={`w-full ${activeReviewDetail.photoUrl ? "max-w-3xl" : "max-w-xl"} max-h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-bold text-base shadow-xs">
                  {activeReviewDetail.userAvatar ? (
                    <img
                      src={activeReviewDetail.userAvatar}
                      alt={activeReviewDetail.userName}
                      className="h-full w-full object-cover rounded-2xl"
                    />
                  ) : (
                    activeReviewDetail.userName.charAt(0).toUpperCase()
                  )}
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-base leading-snug">
                    {activeReviewDetail.userName}
                  </h4>
                  <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                    <span>
                      {new Date(activeReviewDetail.createdAt).toLocaleDateString("uk-UA", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                    <span>•</span>
                    <div className="flex text-amber-400">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            s <= activeReviewDetail.rating
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-300 dark:text-slate-700"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveReviewDetail(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Content: 2 columns if photo exists, 1 column if no photo */}
            <div className="p-5 sm:p-6 overflow-y-auto">
              {activeReviewDetail.photoUrl ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                  {/* Left: Full photo with fullscreen zoom */}
                  <div className="relative group rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                    <button
                      type="button"
                      onClick={() => setPreviewPhotoUrl(activeReviewDetail.photoUrl)}
                      className="w-full block text-left cursor-zoom-in relative overflow-hidden focus:outline-hidden"
                      title="Натисніть, щоб відкрити фото на весь екран"
                    >
                      <img
                        src={activeReviewDetail.photoUrl}
                        alt="Фото до відгуку"
                        className="w-full max-h-[50vh] md:max-h-[60vh] object-cover group-hover:scale-[1.02] transition duration-300"
                      />

                      {/* Center hover badge */}
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors duration-200 flex items-center justify-center pointer-events-none">
                        <span className="opacity-0 group-hover:opacity-100 transition-all duration-200 scale-95 group-hover:scale-100 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-950/85 backdrop-blur-md text-white text-xs font-semibold shadow-xl border border-white/15">
                          <Maximize2 className="h-3.5 w-3.5 text-emerald-400" />
                          <span>На весь екран</span>
                        </span>
                      </div>

                      {/* Corner quick expand icon */}
                      <div className="absolute bottom-3 right-3 p-2 rounded-xl bg-slate-950/65 backdrop-blur-xs text-white/90 border border-white/10 group-hover:bg-slate-950/90 transition shadow-sm pointer-events-none">
                        <Maximize2 className="h-3.5 w-3.5" />
                      </div>
                    </button>
                  </div>

                  {/* Right: Full text with vertical scroll */}
                  <div className="flex flex-col max-h-[50vh] md:max-h-[60vh] overflow-y-auto pr-2 space-y-4">
                    <p className="text-sm sm:text-base text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {activeReviewDetail.comment}
                    </p>

                    {activeReviewDetail.adminReply && (
                      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <div className="rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/40 p-4 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" /> Відповідь команди FoodBalance
                          </div>
                          <p className="text-xs sm:text-sm text-emerald-950 dark:text-emerald-200 leading-relaxed">
                            {activeReviewDetail.adminReply}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="max-h-[60vh] overflow-y-auto pr-2 space-y-4">
                  <p className="text-sm sm:text-base text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                    {activeReviewDetail.comment}
                  </p>

                  {activeReviewDetail.adminReply && (
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <div className="rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/40 p-4 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-400">
                          <CheckCircle2 className="h-4 w-4" /> Відповідь команди FoodBalance
                        </div>
                        <p className="text-xs sm:text-sm text-emerald-950 dark:text-emerald-200 leading-relaxed">
                          {activeReviewDetail.adminReply}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 flex justify-end bg-slate-50/50 dark:bg-slate-900/50">
              <button
                type="button"
                onClick={() => setActiveReviewDetail(null)}
                className="px-5 py-2 rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                Закрити
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Reviews List Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                  Усі відгуки клієнтів ({reviews.length})
                </h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Середня оцінка {summary.avgRating.toFixed(1)} з 5.0
                  </p>
                  <FractionalRatingStars
                    rating={summary.avgRating}
                    sizeClass="h-3.5 w-3.5"
                    starSizePx={14}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Rating Filter Pills */}
            <div className="flex shrink-0 items-center gap-2 px-4 sm:px-6 py-3 border-b border-slate-100 dark:border-slate-800 overflow-x-auto no-scrollbar touch-pan-x bg-slate-50/50 dark:bg-slate-900/50">
              <button
                type="button"
                onClick={() => setSelectedStarFilter(null)}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  selectedStarFilter === null
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                Усі ({reviews.length})
              </button>
              {[5, 4, 3, 2, 1].map((star) => {
                const count = reviews.filter((r) => r.rating === star).length;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setSelectedStarFilter(star)}
                    className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                      selectedStarFilter === star
                        ? "bg-amber-500 text-white"
                        : "bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <span className="whitespace-nowrap">{star} ★</span>
                    <span className="text-[11px] opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              {filteredReviews.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-sm">
                  Немає відгуків з вибраною оцінкою.
                </div>
              ) : (
                filteredReviews.map((review) => {
                  const isLong = review.comment.length > 200;
                  return (
                    <div
                      key={review.id}
                      className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white font-bold text-sm">
                            {review.userName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white text-sm">
                              {review.userName}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {new Date(review.createdAt).toLocaleDateString("uk-UA", {
                                day: "numeric",
                                month: "long",
                                year: "numeric",
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="flex text-amber-400">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`h-4 w-4 ${
                                s <= review.rating
                                  ? "fill-amber-400 text-amber-400"
                                  : "text-slate-300 dark:text-slate-600"
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-4">
                          {review.comment}
                        </p>
                        {isLong && (
                          <button
                            type="button"
                            onClick={() => setActiveReviewDetail(review)}
                            className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            Читати далі →
                          </button>
                        )}
                      </div>

                      {review.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setActiveReviewDetail(review)}
                          className="block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          <img
                            src={review.photoUrl}
                            alt="Фото до відгуку"
                            className="h-32 object-cover rounded-xl hover:scale-105 transition"
                          />
                        </button>
                      )}

                      {review.adminReply && (
                        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/50 p-3 space-y-1">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Відповідь команди FoodBalance
                          </div>
                          <p className="text-xs text-emerald-900/90 dark:text-emerald-200/90 leading-relaxed line-clamp-2">
                            {review.adminReply}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Photo Zoom Lightbox */}
      {previewPhotoUrl && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6 bg-black/95 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setPreviewPhotoUrl(null)}
        >
          <button
            type="button"
            aria-label="Закрити"
            onClick={(e) => {
              e.stopPropagation();
              setPreviewPhotoUrl(null);
            }}
            className="absolute top-4 right-4 sm:top-6 sm:right-6 z-40 h-11 w-11 sm:h-12 sm:w-12 flex items-center justify-center rounded-full bg-white text-slate-900 hover:bg-slate-200 active:scale-95 transition-all border border-slate-200 shadow-2xl cursor-pointer"
            title="Закрити (Esc)"
          >
            <X className="h-5 w-5" strokeWidth={2.5} />
          </button>
          <div className="relative max-w-5xl max-h-[85vh] flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <img
              src={previewPhotoUrl}
              alt="Збільшене фото відгуку"
              className="max-h-[82vh] sm:max-h-[84vh] max-w-full w-auto object-contain rounded-2xl shadow-2xl"
            />
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
