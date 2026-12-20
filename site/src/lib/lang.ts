export type Lang = "ar" | "en";

export const LANGS: Lang[] = ["ar", "en"];

const UNPREFIXED = /^\/(files|api|auth)(\/|\?|#|$)|^\/(admin|logout)(\/|\?|#|$)|^\/(open-data\.json|favicon\.svg|favicon\.ico|apple-touch-icon\.png|icon-512\.png|logo\.svg)(\?|#|$)/;

export function splitLang(pathname: string): { lang: Lang; path: string } {
  if (pathname === "/en" || pathname === "/en/") return { lang: "en", path: "/" };
  if (pathname.startsWith("/en/")) return { lang: "en", path: pathname.slice(3) };
  return { lang: "ar", path: pathname };
}

export function localize(path: string, lang: Lang): string {
  if (lang === "ar" || !path.startsWith("/") || path.startsWith("//")) return path;
  if (UNPREFIXED.test(path) || splitLang(path.split(/[?#]/)[0]).lang === "en") return path;
  if (path === "/" || path.startsWith("/?") || path.startsWith("/#")) return "/en" + path.slice(1);
  return "/en" + path;
}

export function alternates(path: string): Record<Lang, string> {
  return { ar: path, en: localize(path, "en") };
}

export function safeLocal(next: string | null | undefined): string {
  const n = next ?? "";
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/";
}

export function safeNext(next: string | null | undefined): string {
  const n = safeLocal(next);
  return /^\/(en\/)?(login|logout|gate|auth)(\/|\?|#|$)/.test(n) ? "/" : n;
}

export function langOf(path: string | null | undefined): Lang {
  return splitLang((path ?? "/").split(/[?#]/)[0]).lang;
}
