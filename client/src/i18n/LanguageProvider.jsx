import { useCallback, useEffect, useMemo, useState } from "react";
import { LanguageContext, interpolate } from "./LanguageContext";
import bn from "./bn";

const STORAGE_KEY = "lang";

function readLang() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "bn" ? "bn" : "en";
  } catch {
    return "en";
  }
}

/**
 * English text is the key: t("Book appointment") returns the Bangla entry from src/i18n/bn/*
 * when Bangla is chosen, and the English text itself otherwise or when no entry exists.
 * Placeholders: t("{n} doctors", { n: 3 }).
 */
const LanguageProvider = ({ children }) => {
  const [lang, setLangState] = useState(readLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next) => {
    const value = next === "bn" ? "bn" : "en";
    setLangState(value);
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // private mode: the choice lasts for this visit only
    }
  }, []);

  const t = useCallback(
    (text, vars) => interpolate(lang === "bn" && bn[text] !== undefined ? bn[text] : text, vars),
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export default LanguageProvider;
