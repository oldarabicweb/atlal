import ar from "./ar.json";

export type Lang = "ar";
export type Key = keyof typeof ar;

const dictionaries: Record<Lang, Record<string, string>> = { ar };

export function t(key: Key, vars: Record<string, string | number> = {}, lang: Lang = "ar"): string {
  const template = dictionaries[lang]?.[key] ?? ar[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
