import ar from "./ar.json";
import en from "./en.json";
import { localize, type Lang } from "../lib/lang";
import { toEasternDigits } from "@atlal/shared";

export type { Lang };
export type Key = keyof typeof ar;
type Vars = Record<string, string | number>;
export type Msg = { key: Key; vars?: Vars };

const dictionaries: Record<Lang, Record<string, string>> = { ar, en };

export function createTranslator(dict: Record<string, string>, fallback: Record<string, string>) {
  return (key: string, vars: Vars = {}): string => {
    const template = dict[key] ?? fallback[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
  };
}

const translators: Record<Lang, ReturnType<typeof createTranslator>> = {
  ar: createTranslator(ar, ar),
  en: createTranslator(en, ar),
};

export function t(key: Key, vars: Vars = {}, lang: Lang = "ar"): string {
  return translators[lang](key, vars);
}

export function hasKey(key: string, lang: Lang = "ar"): boolean {
  return key in dictionaries[lang] || key in ar;
}

export function numIn(lang: Lang, n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "";
  return lang === "ar" ? toEasternDigits(String(n)) : String(n);
}

export function useI18n(locals: { lang?: Lang }) {
  const lang: Lang = locals.lang ?? "ar";
  return {
    lang,
    dir: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr",
    t: (key: Key, vars: Vars = {}) => t(key, vars, lang),
    link: (path: string) => localize(path, lang),
    num: (n: number | string | null | undefined) => numIn(lang, n),
    tm: (m: Msg) => t(m.key, m.vars?.path ? { ...m.vars, path: localize(String(m.vars.path), lang) } : m.vars ?? {}, lang),
    tn: (key: Key, count: number, vars: Vars = {}) =>
      t((count === 1 && hasKey(`${key}.one`, lang) ? `${key}.one` : key) as Key, { ...vars, n: numIn(lang, count) }, lang),
  };
}
