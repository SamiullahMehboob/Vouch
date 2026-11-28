"use client";

import React, { createContext, useContext } from "react";
import { UI_TEXT } from "./i18n";

interface I18nContextValue {
  lang: "en";
  dir: "ltr";
  setLang: (lang: "en") => void;
  toggleLang: () => void;
  t: typeof UI_TEXT.en;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const lang = "en";

  return (
    <I18nContext.Provider
      value={{
        lang,
        dir: "ltr",
        setLang: () => {},
        toggleLang: () => {},
        t: UI_TEXT[lang],
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
