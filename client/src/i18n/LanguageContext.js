import { createContext } from "react";

export const LanguageContext = createContext({
  lang: "en",
  setLang: () => {},
  t: (text, vars) => interpolate(text, vars),
});

/** Replaces {name} placeholders with values from vars. */
export function interpolate(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}
