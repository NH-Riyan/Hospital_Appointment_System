export const PHONE_ERROR = "Enter an 11-digit mobile number that starts with 01";
export const PHONE_MAX_LENGTH = 15;

// Bangla digits (০-৯) typed on a Bangla keyboard become English digits.
export function toEnglishDigits(value) {
  return String(value ?? "").replace(/[\u09E6-\u09EF]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
}

export function normalizePhone(value) {
  return toEnglishDigits(value).replace(/[\s-]/g, "");
}

export function isValidPhone(value) {
  return /^01\d{9}$/.test(normalizePhone(value));
}
