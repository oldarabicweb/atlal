import { toEasternDigits } from "@atlal/shared";

export type NumStyle = "eastern" | "western";

export function num(n: number | string | null | undefined, style: NumStyle = "eastern"): string {
  if (n === null || n === undefined || n === "") return "";
  return style === "eastern" ? toEasternDigits(String(n)) : String(n);
}

export function years(
  e: { start_year: number | null; start_approx: number; end_year: number | null; end_approx: number; still_active: number },
  style: NumStyle = "eastern"
): string {
  const a = e.start_year ? `${e.start_approx ? "حوالي " : ""}${num(e.start_year, style)}` : "؟";
  const b = e.still_active ? "اليوم" : e.end_year ? `${e.end_approx ? "حوالي " : ""}${num(e.end_year, style)}` : "؟";
  if (!e.start_year && !e.end_year && !e.still_active) return "غير معروف";
  if (e.start_year && e.end_year && e.start_year === e.end_year && !e.still_active) return a;
  return `${a} إلى ${b}`;
}

export const STATUS_AR: Record<string, string> = {
  alive: "ما زال حيا",
  dead: "توقف",
  archived: "مؤرشف فقط",
  unknown: "غير معروف",
};

export const RELATION_AR: Record<string, [string, string]> = {
  made_by: ["من صنع", "صنع"],
  part_of: ["جزء من", "يضم"],
  successor_of: ["خلف", "سبق"],
  translation_of: ["ترجمة لـ", "ترجم إلى"],
  event_of: ["فعالية لـ", "نظم"],
  mentioned_in: ["ذكر في", "يذكر"],
  related: ["مرتبط بـ", "مرتبط بـ"],
};

export const LANG_NAMES: Record<string, string> = {
  ar: "العربية",
  en: "English",
  fr: "Français",
  tr: "Türkçe",
  ur: "اردو",
  fa: "فارسی",
  es: "Español",
  de: "Deutsch",
};

export function relTime(iso: string | null, style: NumStyle = "eastern"): string {
  if (!iso) return "";
  const t = new Date(iso.replace(" ", "T") + (iso.endsWith("Z") ? "" : "Z")).getTime();
  const diff = Math.max(0, Date.now() - t) / 1000;
  if (diff < 60) return "الآن";
  if (diff < 3600) return `منذ ${num(Math.floor(diff / 60), style)} دقيقة`;
  if (diff < 86400) return `منذ ${num(Math.floor(diff / 3600), style)} ساعة`;
  if (diff < 86400 * 30) return `منذ ${num(Math.floor(diff / 86400), style)} يوم`;
  return num(iso.slice(0, 10), style);
}

export function fileUrl(key: string): string {
  return `/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export function safeLink(url: string | null | undefined): string {
  const u = (url ?? "").trim();
  return /^https?:\/\/[^\s]+$/i.test(u) ? u : "";
}
