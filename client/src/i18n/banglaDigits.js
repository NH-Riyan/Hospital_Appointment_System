// While Bangla is chosen, numbers, times and dates shown on the page are drawn in Bangla:
// digits (0-9 → ০-৯), AM/PM after a time, and English month and weekday names in dates,
// including text that changes later.
// Form fields keep what the person typed, and emails and links keep English digits so they stay correct.

const BN = "০১২৩৪৫৬৭৮৯";
const SKIP = "script,style,textarea,input,select,option,code,pre,[contenteditable],[data-latin-digits]";

const DATE_WORDS = {
  January: "জানুয়ারি", February: "ফেব্রুয়ারি", March: "মার্চ", April: "এপ্রিল", May: "মে", June: "জুন",
  July: "জুলাই", August: "আগস্ট", September: "সেপ্টেম্বর", October: "অক্টোবর", November: "নভেম্বর",
  December: "ডিসেম্বর",
  Jan: "জানু", Feb: "ফেব্রু", Mar: "মার্চ", Apr: "এপ্রিল", Jun: "জুন", Jul: "জুলাই", Aug: "আগস্ট",
  Sep: "সেপ্টে", Sept: "সেপ্টে", Oct: "অক্টো", Nov: "নভে", Dec: "ডিসে",
  Saturday: "শনিবার", Sunday: "রবিবার", Monday: "সোমবার", Tuesday: "মঙ্গলবার", Wednesday: "বুধবার",
  Thursday: "বৃহস্পতিবার", Friday: "শুক্রবার",
  Sat: "শনি", Sun: "রবি", Mon: "সোম", Tue: "মঙ্গল", Wed: "বুধ", Thu: "বৃহস্পতি", Fri: "শুক্র",
};
const PERIOD = { AM: "এএম", PM: "পিএম" };

const WORD_LIST = Object.keys(DATE_WORDS).sort((a, b) => b.length - a.length).join("|");
// A month or weekday name only counts as part of a date when a number sits right before or after it
// ("Mon, 28 Dec", "December 2026"), so a name like "May" elsewhere in a sentence is left alone.
const WORD_NEAR_DIGIT = new RegExp(`\\b(${WORD_LIST})\\b(?=[\\s,.]*\\d)|(?<=\\d[\\s,.]*)\\b(${WORD_LIST})\\b`, "g");
const PERIOD_AFTER_TIME = /(\d\s?)(AM|PM)\b/g;

// Digits that are part of a code or name written in English letters (HbA1c, T3, Vitamin B12, IPv4)
// keep English digits, so medical and test names stay correct.
export const toBanglaDigits = (text) =>
  text.replace(/[A-Za-z0-9]+/g, (token) =>
    /[A-Za-z]/.test(token) ? token : token.replace(/[0-9]/g, (d) => BN[d]),
  );

// A text node that is only a date word or AM/PM, as when a date is split into separate spans.
const standaloneWord = (text) => {
  const t = text.trim();
  return DATE_WORDS[t] ?? PERIOD[t] ?? null;
};

export function toBanglaText(text) {
  const alone = standaloneWord(text);
  if (alone) return text.replace(text.trim(), alone);
  const words = text
    .replace(PERIOD_AFTER_TIME, (_, time, period) => time + PERIOD[period])
    .replace(WORD_NEAR_DIGIT, (w) => DATE_WORDS[w]);
  return toBanglaDigits(words);
}

// Original English text of each node we changed, so switching back to English restores it.
let originals = new WeakMap();
let observer = null;

function shouldSkip(node) {
  const text = node.data;
  if (!/[0-9]/.test(text) && !standaloneWord(text)) return true;
  if (text.includes("@") || text.includes("://")) return true;
  const parent = node.parentElement;
  return !parent || Boolean(parent.closest(SKIP));
}

function convertNode(node) {
  if (shouldSkip(node)) return;
  const converted = toBanglaText(node.data);
  if (converted === node.data) return;
  originals.set(node, node.data);
  node.data = converted;
}

function convertTree(root) {
  if (root.nodeType === Node.TEXT_NODE) {
    convertNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) convertNode(n);
}

export function startBanglaDigits() {
  if (observer || typeof document === "undefined") return;
  convertTree(document.body);
  observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === "characterData") convertNode(m.target);
      else m.addedNodes.forEach(convertTree);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

export function stopBanglaDigits() {
  if (!observer) return;
  observer.disconnect();
  observer = null;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const original = originals.get(n);
    // Only restore text the page has not changed since we converted it.
    if (original !== undefined && n.data === toBanglaText(original)) n.data = original;
  }
  originals = new WeakMap();
}
