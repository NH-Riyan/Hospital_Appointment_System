import { useContext } from "react";
import { LanguageContext } from "./LanguageContext";

/** const { t, lang, setLang } = useT(); t("Book appointment"), t("{n} doctors", { n }) */
export default function useT() {
  return useContext(LanguageContext);
}
