import type { Msg } from "../i18n";

export const TRANSLATION_LANGS = ["en"] as const;
export type TranslationLang = (typeof TRANSLATION_LANGS)[number];
export type TranslationText = { name: string; summary: string; story_md: string };

const ARABIC_LETTER = /[\u0621-\u064A\u0671-\u06D3\u06FA-\u06FC]/;

export function isTranslationLang(lang: string): lang is TranslationLang {
  return (TRANSLATION_LANGS as readonly string[]).includes(lang);
}

export function isLatinName(name: string): boolean {
  return name.trim() !== "" && !ARABIC_LETTER.test(name);
}

export function checkTranslation(lang: string, t: TranslationText): Msg[] {
  if (!isTranslationLang(lang)) return [{ key: "translate.lang_bad" }];
  const errors: Msg[] = [];
  const name = t.name.trim();
  const summary = t.summary.trim();
  if (name.length < 2 || name.length > 200) errors.push({ key: "translate.name_bad" });
  if (summary.length < 10 || summary.length > 1000) errors.push({ key: "translate.summary_bad" });
  if (t.story_md.trim().length > 20000) errors.push({ key: "translate.story_long" });
  return errors;
}
