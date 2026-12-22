import { toEasternDigits } from "@atlal/shared";
import { t, hasKey, numIn, type Key } from "../i18n";
import type { Lang } from "./lang";

export type NumStyle = "eastern" | "western";

export function num(n: number | string | null | undefined, style: NumStyle = "eastern"): string {
  if (n === null || n === undefined || n === "") return "";
  return style === "eastern" ? toEasternDigits(String(n)) : String(n);
}

export function years(
  e: { start_year: number | null; start_approx: number; end_year: number | null; end_approx: number; still_active: number },
  lang: Lang = "ar"
): string {
  const n = (v: number) => numIn(lang, v);
  const y = (v: number, approx: number) => (approx ? t("years.about", { year: n(v) }, lang) : n(v));
  if (!e.start_year && !e.end_year && !e.still_active) return t("years.unknown", {}, lang);
  const a = e.start_year ? y(e.start_year, e.start_approx) : t("years.unknown_end", {}, lang);
  const b = e.still_active ? t("years.today", {}, lang) : e.end_year ? y(e.end_year, e.end_approx) : t("years.unknown_end", {}, lang);
  if (e.start_year && e.end_year && e.start_year === e.end_year && !e.still_active) return a;
  return t("years.range", { a, b }, lang);
}

export const STATUSES = ["alive", "dead", "archived", "unknown"] as const;
export const RELATIONS = ["made_by", "part_of", "successor_of", "translation_of", "event_of", "mentioned_in", "related"] as const;

export function statusLabel(status: string, lang: Lang = "ar"): string {
  const key = `status.${status}`;
  return hasKey(key, lang) ? t(key as Key, {}, lang) : t("status.unknown", {}, lang);
}

export function relationLabel(kind: string, direction: "out" | "in", lang: Lang = "ar"): string {
  const key = `relation.${kind}.${direction}`;
  return hasKey(key, lang) ? t(key as Key, {}, lang) : t(`relation.related.${direction}`, {}, lang);
}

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

export function langName(code: string): string {
  return LANG_NAMES[code] ?? code;
}

export function relTime(iso: string | null, lang: Lang = "ar"): string {
  if (!iso) return "";
  const at = new Date(iso.replace(" ", "T") + (iso.endsWith("Z") ? "" : "Z")).getTime();
  const diff = Math.max(0, Date.now() - at) / 1000;
  const ago = (unit: "minutes" | "hours" | "days", v: number) =>
    t((v === 1 ? `time.${unit}.one` : `time.${unit}`) as Key, { n: numIn(lang, v) }, lang);
  if (diff < 60) return t("time.now", {}, lang);
  if (diff < 3600) return ago("minutes", Math.floor(diff / 60));
  if (diff < 86400) return ago("hours", Math.floor(diff / 3600));
  if (diff < 86400 * 30) return ago("days", Math.floor(diff / 86400));
  return numIn(lang, iso.slice(0, 10));
}

export function fileUrl(key: string): string {
  return `/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export function safeLink(url: string | null | undefined): string {
  const u = (url ?? "").trim();
  return /^https?:\/\/[^\s]+$/i.test(u) ? u : "";
}

export function textDir(text: string): "rtl" | "ltr" {
  return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text) ? "rtl" : "ltr";
}

export function playbackUrl(url: string | null | undefined): string {
  const m = (url ?? "").trim().match(/^https?:\/\/web\.archive\.org\/web\/(\d{4,14})(?:[a-z]{2}_)?\/(https?:\/\/\S+)$/i);
  return m ? `https://web.archive.org/web/${m[1]}if_/${m[2]}` : "";
}

export function pick(lang: Lang, ar: string, en: string | null | undefined): string {
  return lang === "en" && en && en.trim() ? en : ar;
}

export function pickList(lang: Lang, json: string | null | undefined): string {
  if (!json) return "";
  const pairs = JSON.parse(json) as [string, string | null][];
  return pairs.map(([ar, en]) => pick(lang, ar, en)).join(lang === "ar" ? "، " : ", ");
}

export function initialOf(name: string): string {
  const bare = name.trim().replace(/^ال(?=\S)/, "");
  const first = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(bare)[Symbol.iterator]().next().value?.segment;
  return first ? first.toUpperCase() : "?";
}
