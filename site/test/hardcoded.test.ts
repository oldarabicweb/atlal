import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));

export const TRANSLATED_FILES = [
  "layouts/Base.astro",
  "pages/gate.astro",
  "components/EntryTable.astro",
  "components/Filters.astro",
  "components/Pager.astro",
  "pages/index.astro",
  "pages/browse/index.astro",
  "pages/browse/[kind]/[slug].astro",
  "pages/s/[slug].astro",
  "pages/search.astro",
  "pages/timeline.astro",
  "pages/blog.astro",
  "pages/posts/[slug].astro",
  "pages/team.astro",
  "pages/open-data.astro",
  "pages/login.astro",
  "pages/about.astro",
  "pages/privacy.astro",
  "lib/contrib.ts",
  "pages/submit.astro",
  "pages/me.astro",
  "pages/e/[slug].astro",
  "components/WebpUpload.astro",
  "components/Wayback.astro",
  "components/FilePick.astro",
];

describe("interface text lives in the dictionaries", () => {
  for (const file of TRANSLATED_FILES) {
    it(file, () => {
      const text = readFileSync(root + file, "utf8").replace(/var E = "[٠-٩]+";/, "");
      const lines = text.split("\n").map((l, i) => [i + 1, l] as const).filter(([, l]) => /[\u0600-\u06FF]/.test(l));
      expect(lines.map(([n, l]) => `${n}: ${l.trim().slice(0, 80)}`)).toEqual([]);
    });
  }
});
