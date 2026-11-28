"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { Lang, UI_TEXT } from "./i18n";

interface I18nContextValue {
  lang: Lang;
  dir: "ltr" | "rtl";
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  t: (typeof UI_TEXT)["en"] | (typeof UI_TEXT)["ur"];
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const saved =
      typeof window !== "undefined" ? localStorage.getItem("dl_lang") : null;
    if (saved === "ur" || saved === "en") {
      setLangState(saved);
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === "ur" ? "rtl" : "ltr";
    }
    if (typeof window !== "undefined") {
      localStorage.setItem("dl_lang", lang);
    }
  }, [lang]);

  const setLang = (next: Lang) => setLangState(next);
  const toggleLang = () => setLangState((prev) => (prev === "en" ? "ur" : "en"));

  return (
    <I18nContext.Provider
      value={{
        lang,
        dir: lang === "ur" ? "rtl" : "ltr",
        setLang,
        toggleLang,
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
