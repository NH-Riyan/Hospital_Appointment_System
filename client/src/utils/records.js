// Shared record rules (kept in step with the server: 4 MB, pdf/jpeg/png).
export const MAX_BYTES = 4 * 1024 * 1024;
export const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
export const ACCEPT_ATTR = "application/pdf,image/jpeg,image/png";
export const LAB_REPORT_MAX_TITLE = 120;
export const CATEGORIES = [
  ["blood_test", "Blood test"],
  ["xray", "X-ray"],
  ["mri", "MRI"],
  ["ct_scan", "CT scan"],
  ["prescription", "Prescription"],
  ["other", "Other"],
];

export const categoryLabel = (value) => CATEGORIES.find(([v]) => v === value)?.[1] || "Other";

export function deriveLabReportCategory(tests, catalog = []) {
  if (!Array.isArray(tests) || tests.length === 0) return "other";
  // Code first, so a renamed test keeps its category; older order rows may lack a code.
  const byCode = new Map(catalog.map((item) => [item.code, item.category]));
  const byName = new Map(catalog.map((item) => [item.name, item.category]));
  const categories = new Set();
  for (const t of tests) {
    const cat = (t?.code ? byCode.get(t.code) : undefined) ?? (t?.name ? byName.get(t.name) : undefined);
    if (!cat) return "other";
    categories.add(cat);
  }
  return categories.size === 1 ? [...categories][0] : "other";
}

export function deriveLabReportTitle(tests) {
  const names = (Array.isArray(tests) ? tests : [])
    .map((t) => (typeof t?.name === "string" ? t.name.trim() : ""))
    .filter(Boolean);
  const base = names.length > 0 ? `${names.join(" + ")} report` : "Lab report";
  return base.slice(0, LAB_REPORT_MAX_TITLE).trimEnd();
}

// Returns an error message, or "" when the file is acceptable.
export function validateRecordFile(file) {
  if (!file) return "Choose a file to upload.";
  if (!ALLOWED_TYPES.includes(file.type)) return "Only PDF, JPEG and PNG files are allowed.";
  if (file.size > MAX_BYTES) return "File is larger than 4 MB.";
  return "";
}

export const formatSize = (bytes) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const POPUP_BLOCKED_MESSAGE =
  "Your browser blocked the new tab. Allow pop-ups for this site, then try again.";

// Fetches a fresh 300 s signed URL on click and opens it. The URL is never cached or stored.
// A blank tab is opened synchronously (inside the click) so popup blockers allow it.
export async function openRecordFile(axiosSecure, recordId) {
  const win = window.open("about:blank", "_blank");
  if (!win) {
    throw new Error(POPUP_BLOCKED_MESSAGE);
  }
  win.opener = null;
  try {
    const { data } = await axiosSecure.get(`/records/${recordId}/url`);
    if (typeof data?.url !== "string" || !/^https:\/\//.test(data.url)) {
      throw new Error("Invalid file URL.");
    }
    win.location.href = data.url;
  } catch (err) {
    win.close();
    throw err;
  }
}
