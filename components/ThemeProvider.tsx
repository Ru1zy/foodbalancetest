"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import * as React from "react";
import { applyLegacyCompatClient } from "@/lib/legacyCompat";

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  React.useEffect(() => {
    applyLegacyCompatClient();
  }, []);

  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}
