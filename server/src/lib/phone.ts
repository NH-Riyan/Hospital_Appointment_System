import { z } from "zod";

export const PHONE_ERROR = "Enter an 11-digit mobile number that starts with 01";

/** Bangla digits (০-৯) become English digits, so a number typed on a Bangla keyboard is stored the same way. */
const toEnglishDigits = (v: string) => v.replace(/[\u09E6-\u09EF]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

/** Bangladesh mobile number: spaces and dashes are dropped, then exactly 11 digits starting with 01. */
export const bdPhone = z
  .string()
  .transform((v) => toEnglishDigits(v).replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^01\d{9}$/, PHONE_ERROR));

const blankTo = (empty: null | undefined) => (v: unknown) => (typeof v === "string" && v.trim() === "" ? empty : v);

/** Optional phone in a create body: blank or missing means no phone. */
export const optionalBdPhone = z.preprocess(blankTo(undefined), bdPhone.optional());

/** Nullable phone in an update body: blank or null clears it. */
export const nullableBdPhone = z.preprocess(blankTo(null), bdPhone.nullable());
