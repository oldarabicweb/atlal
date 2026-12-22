import { Marked, type TokenizerAndRendererExtension } from "marked";
import { linkKey, type WikiContext } from "./wikilinks";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeUrl = (u: string) => (/^(https?:|\/|#|mailto:)/i.test(u.trim()) ? u : "#");

let wiki: WikiContext | null = null;

function renderWikiLink(target: string, text: string): string {
  if (!wiki) return esc(text || target);
  const t = wiki.resolve(linkKey(target));
  if (!t) return `<a class="wl new" href="${esc(wiki.missing(target))}" title="${esc(wiki.missingTitle)}">${esc(text || target)}</a>`;
  const label = esc(text || t.name);
  if (wiki.self && t.slug === wiki.self) return `<strong>${label}</strong>`;
  return `<a class="wl" href="${esc(wiki.href(t.slug))}" data-pv-name="${esc(t.name)}" data-pv-years="${esc(t.years)}" data-pv-sum="${esc(t.summary)}">${label}</a>`;
}

const wikiLinks: TokenizerAndRendererExtension = {
  name: "wikilink",
  level: "inline",
  start(src: string) {
    const i = src.indexOf("[[");
    return i < 0 ? undefined : i;
  },
  tokenizer(src: string) {
    const m = /^\[\[([^[\]\n|]*)(?:\|([^[\]\n]*))?\]\]/.exec(src);
    if (!m || !m[1].trim()) return undefined;
    return { type: "wikilink", raw: m[0], target: m[1].trim(), text: (m[2] ?? "").trim() };
  },
  renderer(token) {
    return renderWikiLink(token.target as string, token.text as string);
  },
};

const md = new Marked({
  gfm: true,
  breaks: true,
  extensions: [wikiLinks],
  renderer: {
    html({ text }) {
      return esc(text);
    },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      const ext = /^https?:/i.test(href);
      return `<a href="${esc(safeUrl(href))}"${title ? ` title="${esc(title)}"` : ""}${ext ? ' rel="nofollow noopener" target="_blank"' : ""}>${inner}</a>`;
    },
    image({ href, text }) {
      return `<a href="${esc(safeUrl(href))}">${esc(text || href)}</a>`;
    },
  },
});

export function renderMarkdown(src: string, links?: WikiContext): string {
  wiki = links ?? null;
  try {
    return md.parse(src ?? "", { async: false }) as string;
  } finally {
    wiki = null;
  }
}

export function plain(src: string): string {
  return esc(src ?? "");
}
