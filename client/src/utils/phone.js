export const PHONE_ERROR = "Enter an 11-digit mobile number that starts with 01";
export const PHONE_MAX_LENGTH = 15;

export function normalizePhone(value) {
  return String(value ?? "").replace(/[\s-]/g, "");
}

export function isValidPhone(value) {
  return /^01\d{9}$/.test(normalizePhone(value));
}
