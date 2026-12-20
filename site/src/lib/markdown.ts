import { Marked } from "marked";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeUrl = (u: string) => (/^(https?:|\/|#|mailto:)/i.test(u.trim()) ? u : "#");

const md = new Marked({
  gfm: true,
  breaks: true,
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

export function renderMarkdown(src: string): string {
  return md.parse(src ?? "", { async: false }) as string;
}

export function plain(src: string): string {
  return esc(src ?? "");
}
