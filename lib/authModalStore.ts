import { create } from "zustand";

export type AuthModalConfig = {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  badge?: string;
  promoNotice?: string;
  returnTo?: string;
  telegramRequired?: boolean;
};

interface AuthModalStore extends AuthModalConfig {
  openAuthModal: (config?: Partial<Omit<AuthModalConfig, "isOpen">>) => void;
  closeAuthModal: () => void;
}

export const useAuthModal = create<AuthModalStore>((set) => ({
  isOpen: false,
  title: undefined,
  subtitle: undefined,
  badge: undefined,
  promoNotice: undefined,
  returnTo: undefined,
  telegramRequired: undefined,
  openAuthModal: (config) =>
    set({
      isOpen: true,
      title: config?.title,
      subtitle: config?.subtitle,
      badge: config?.badge,
      promoNotice: config?.promoNotice,
      returnTo: config?.returnTo,
      telegramRequired: config?.telegramRequired,
    }),
  closeAuthModal: () =>
    set({
      isOpen: false,
      title: undefined,
      subtitle: undefined,
      badge: undefined,
      promoNotice: undefined,
      returnTo: undefined,
      telegramRequired: undefined,
    }),
}));
