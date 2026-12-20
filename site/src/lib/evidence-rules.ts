import { num } from "./format";

export const EVIDENCE_KINDS = ["about", "founding", "copyright", "wikipedia", "reference"] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
export type EvidenceItem = { kind: EvidenceKind; quote: string; url: string; captured: string; year: number | null; lang: string };

const MAX_ITEMS = 100;
const MAX_QUOTE = 1500;

export function cleanEvidence(input: unknown): EvidenceItem[] {
  if (!Array.isArray(input)) return [];
  const out: EvidenceItem[] = [];
  for (const raw of input) {
    if (out.length >= MAX_ITEMS) break;
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const kind = String(r.kind ?? "") as EvidenceKind;
    if (!EVIDENCE_KINDS.includes(kind)) continue;
    const url = String(r.url ?? "").trim();
    if (!/^https?:\/\/[^\s]+$/i.test(url)) continue;
    const quote = String(r.quote ?? "").trim().slice(0, MAX_QUOTE);
    if (!quote && kind !== "reference") continue;
    const captured = /^\d{4}-\d{2}-\d{2}$/.test(String(r.captured ?? "")) ? String(r.captured) : "";
    const y = Number(r.year);
    const year = Number.isInteger(y) && y >= 1970 && y <= 2011 ? y : null;
    const lang = /^[a-z]{2}$/.test(String(r.lang ?? "")) ? String(r.lang) : "";
    out.push({ kind, quote, url, captured, year, lang });
  }
  return out;
}

const SOURCE_TEXT: Record<EvidenceKind, string> = {
  about: "صفحة التعريف بالموقع",
  founding: "الموقع نفسه",
  copyright: "الموقع نفسه",
  wikipedia: "ويكيبيديا",
  reference: "",
};

export function sourceText(e: { kind: string; captured: string; quote: string }): string {
  const base = SOURCE_TEXT[e.kind as EvidenceKind] ?? "";
  if (!base || e.kind === "wikipedia" || !e.captured) return base;
  return `${base}، نسخة أرشيف ${num(e.captured.slice(0, 4))}`;
}
