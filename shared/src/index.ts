const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL = /\u0640/g;
const EASTERN = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";

const LETTER_MAP: Record<string, string> = {
  "أ": "ا",
  "إ": "ا",
  "آ": "ا",
  "ٱ": "ا",
  "ة": "ه",
  "ى": "ي",
  "ؤ": "و",
  "ئ": "ي",
  "ک": "ك",
  "ی": "ي",
};

export function normalizeArabic(input: string): string {
  let s = input.normalize("NFC").replace(DIACRITICS, "").replace(TATWEEL, "");
  let out = "";
  for (const ch of s) {
    const e = EASTERN.indexOf(ch);
    const p = PERSIAN.indexOf(ch);
    if (e >= 0) out += String(e);
    else if (p >= 0) out += String(p);
    else out += LETTER_MAP[ch] ?? ch;
  }
  return out
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function searchTokens(input: string): string[] {
  const seen = new Set<string>();
  for (const t of normalizeArabic(input).split(" ")) {
    if (t) seen.add(t);
  }
  return [...seen];
}

export function toEasternDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => EASTERN[Number(d)]);
}

const TRANSLIT: Record<string, string> = {
  "ا": "a", "أ": "a", "إ": "i", "آ": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "j",
  "ح": "h", "خ": "kh", "د": "d", "ذ": "dh", "ر": "r", "ز": "z", "س": "s", "ش": "sh",
  "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "q",
  "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "و": "w", "ي": "y", "ى": "a",
  "ة": "a", "ء": "", "ؤ": "u", "ئ": "i",
};

export function slugify(input: string): string {
  let s = input.normalize("NFC").replace(DIACRITICS, "").replace(TATWEEL, "");
  let out = "";
  for (const ch of s) out += TRANSLIT[ch] ?? ch;
  return out
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function domainOf(url: string): string {
  try {
    const u = new URL(url.includes("://") ? url : `http://${url}`);
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

export const SCOPE_END_YEAR = 2012;
