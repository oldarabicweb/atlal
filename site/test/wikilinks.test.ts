import { describe, it, expect } from "vitest";
import { linkKey, linkKeys, findMentions, linkMentions, parseOtherNames, entryNames } from "../src/lib/wikilinks";
import { renderMarkdown } from "../src/lib/markdown";

const targets: Record<string, { slug: string; name: string; years: string; summary: string }> = {
  eglug: { slug: "eglug", name: "جنو/لينكس مصر", years: "٢٠٠٤ إلى ؟", summary: "مجموعة مستخدمي جنو/لينكس في مصر" },
  maktoob: { slug: "maktoob", name: "مكتوب", years: "١٩٩٨ إلى ٢٠١٢", summary: "أول بريد عربي" },
};
const byKey = new Map<string, (typeof targets)[string]>();
for (const t of Object.values(targets)) {
  byKey.set(linkKey(t.slug), t);
  byKey.set(linkKey(t.name), t);
}
const wiki = (self = "") => ({
  resolve: (key: string) => byKey.get(key) ?? null,
  href: (slug: string) => `/e/${slug}`,
  missing: (title: string) => `/submit?name=${encodeURIComponent(title)}`,
  missingTitle: "ليس في الأرشيف بعد",
  self,
});

describe("linkKey", () => {
  it("matches a name however it is spelled", () => {
    expect(linkKey("جنو/لينكس  مصر")).toBe(linkKey("جنو لينكس مصر"));
    expect(linkKey("أطلال")).toBe(linkKey("اطلال"));
    expect(linkKey("arabteam2000-forum")).toBe(linkKey("Arabteam2000 Forum"));
  });
});

describe("linkKeys", () => {
  it("lists each linked target once, ignoring code", () => {
    const md = "قرأت عن [[مكتوب]] و[[eglug|المجموعة]] ثم [[مكتوب|مكتوب]] و`[[code]]`\n\n```\n[[block]]\n```";
    expect(linkKeys(md)).toEqual([linkKey("مكتوب"), "eglug"]);
  });
  it("ignores empty and broken links", () => {
    expect(linkKeys("[[ ]] [[|x]] [[a")).toEqual([]);
  });
});

describe("renderMarkdown with links", () => {
  it("links a known entry by name or slug and carries its preview", () => {
    const html = renderMarkdown("بدأ [[مكتوب]] ثم [[eglug|المجموعة]].", wiki());
    expect(html).toContain('<a class="wl" href="/e/maktoob"');
    expect(html).toContain(">مكتوب</a>");
    expect(html).toContain('href="/e/eglug"');
    expect(html).toContain(">المجموعة</a>");
    expect(html).toContain('data-pv-years="١٩٩٨ إلى ٢٠١٢"');
    expect(html).toContain('data-pv-sum="أول بريد عربي"');
  });
  it("shows a missing entry as a red link to suggest it", () => {
    const html = renderMarkdown("ثم ظهر [[جيران]].", wiki());
    expect(html).toContain('class="wl new"');
    expect(html).toContain(`href="/submit?name=${encodeURIComponent("جيران")}"`);
    expect(html).toContain('title="ليس في الأرشيف بعد"');
    expect(html).toContain(">جيران</a>");
  });
  it("shows a link to the page itself as bold text", () => {
    expect(renderMarkdown("هذا [[eglug]].", wiki("eglug"))).toContain("<strong>جنو/لينكس مصر</strong>");
  });
  it("escapes what the writer typed", () => {
    const html = renderMarkdown('[[<b>x</b>|"<i>"]]', wiki());
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>");
  });
  it("prints the plain text when no links are resolved", () => {
    expect(renderMarkdown("عن [[eglug|المجموعة]] و[[مكتوب]]")).toBe("<p>عن المجموعة ومكتوب</p>\n");
  });
  it("leaves links inside code alone", () => {
    expect(renderMarkdown("`[[eglug]]`", wiki())).toContain("<code>[[eglug]]</code>");
  });
});

describe("findMentions", () => {
  const entries = [
    { slug: "maktoob", names: ["مكتوب", "Maktoob"] },
    { slug: "eglug", names: ["جنو/لينكس مصر", "EGLUG"] },
    { slug: "bab", names: ["باب", "Bab"] },
    { slug: "jeeran", names: ["جيران", "Jeeran"] },
  ];
  it("finds names that are not linked yet, once each, in order", () => {
    const md = "أطلقت مكتوب بريدها، ثم انضم أعضاء EGLUG إلى ومكتوب.";
    expect(findMentions(md, entries).map(({ slug, text }) => ({ slug, text }))).toEqual([
      { slug: "maktoob", text: "مكتوب" },
      { slug: "eglug", text: "EGLUG" },
    ]);
  });
  it("skips names already linked, the page itself, and words inside longer words", () => {
    const md = "عن [[maktoob|مكتوب]] و[[جيران]] ومكتوبات وجيرانهم وجنو/لينكس مصر";
    expect(findMentions(md, entries, "eglug")).toEqual([]);
  });
  it("marks a single Arabic word as unsure, since it may be an ordinary word", () => {
    const found = findMentions("زار الجيران موقع جيران ثم Jeeran ومكتوب", entries);
    expect(found).toEqual([
      { slug: "jeeran", text: "جيران", sure: false },
      { slug: "maktoob", text: "مكتوب", sure: false },
    ]);
    expect(findMentions("انضم إلى Jeeran", entries)).toEqual([{ slug: "jeeran", text: "Jeeran", sure: true }]);
  });
  it("skips names shorter than four letters", () => {
    expect(findMentions("فتح الباب وباب جديد", entries)).toEqual([]);
  });
  it("matches across spelling variants", () => {
    expect(findMentions("أعضاء جنو/لينكس مِصر", entries)).toEqual([{ slug: "eglug", text: "جنو/لينكس مِصر", sure: true }]);
  });
  it("ignores links, addresses and code", () => {
    expect(findMentions("[مقال عن مكتوب](https://x.org/maktoob) و`Maktoob` وhttp://maktoob.com", entries)).toEqual([]);
  });
});

describe("linkMentions", () => {
  it("links only the first mention of each and keeps the prefix letter outside", () => {
    const md = "ومكتوب كان كبيرا. مكتوب مرة أخرى.";
    expect(linkMentions(md, [{ slug: "maktoob", text: "مكتوب" }])).toBe("و[[maktoob|مكتوب]] كان كبيرا. مكتوب مرة أخرى.");
  });
});

describe("parseOtherNames", () => {
  it("reads one name a line or names split by commas", () => {
    expect(parseOtherNames("مكتوب\nMaktoob.com، عربي\n, Araby", [])).toEqual(["مكتوب", "Maktoob.com", "عربي", "Araby"]);
  });

  it("drops repeats, spelling variants and the entry's own names", () => {
    expect(parseOtherNames("أطلال\nاطلال\nAtlal\n  مكتوب  \nمكتوب", ["أطلال", "atlal"])).toEqual(["مكتوب"]);
  });

  it("tidies spaces and drops names too short or too long", () => {
    expect(parseOtherNames("بريد   مكتوب\nا\n" + "ب".repeat(121), [])).toEqual(["بريد مكتوب"]);
  });

  it("keeps at most twelve names", () => {
    const many = Array.from({ length: 20 }, (_, i) => `name ${i}`).join("\n");
    expect(parseOtherNames(many, [])).toHaveLength(12);
  });
});

describe("entryNames", () => {
  it("lists every name an entry answers to, other names included", () => {
    expect(entryNames({ slug: "maktoob", name_ar: "مكتوب", name_latin: "Maktoob", name_en: null, other_names: "بريد مكتوب\nMaktoob Mail" })).toEqual([
      "maktoob", "مكتوب", "Maktoob", "بريد مكتوب", "Maktoob Mail",
    ]);
  });
});
