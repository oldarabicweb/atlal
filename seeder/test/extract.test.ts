import { describe, expect, it } from "vitest";
import iconv from "iconv-lite";
import { decodeHtml, extract, cleanTitle, guessPlacement, hasArabic } from "../src/extract.ts";
import { pickSnapshots, parseCdx, shotPlan, upTo } from "../src/wayback.ts";

describe("decodeHtml", () => {
  it("decodes windows-1256 pages declared in a meta tag", () => {
    const html = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1256"><title>منتديات المصريين</title></head></html>';
    const buf = iconv.encode(html, "windows-1256");
    const out = decodeHtml(buf, "text/html");
    expect(out.charset).toBe("windows-1256");
    expect(out.html).toContain("منتديات المصريين");
  });

  it("decodes iso-8859-6 pages", () => {
    const html = '<meta charset="ISO-8859-6"><title>دليل المواقع</title>';
    const out = decodeHtml(iconv.encode(html, "iso-8859-6"), null);
    expect(out.html).toContain("دليل المواقع");
  });

  it("falls back to windows-1256 for undeclared non utf-8 bytes", () => {
    const out = decodeHtml(iconv.encode("<title>مدونة</title>", "windows-1256"), null);
    expect(out.html).toContain("مدونة");
  });

  it("reads Arabic pages that wrongly declare a Western charset as windows-1256", () => {
    const html = '<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"><title>شبكة سوالف</title><p>منتديات عامة للنقاش والتقنية</p>';
    const out = decodeHtml(iconv.encode(html, "windows-1256"), "text/html; charset=iso-8859-1");
    expect(out.charset).toBe("windows-1256");
    expect(out.html).toContain("شبكة سوالف");
  });

  it("reads a tiny Arabic redirect page that declares windows-1252 as windows-1256", () => {
    const html = '<meta http-equiv="Content-Type" content="text/html; charset=windows-1252"><meta http-equiv="Refresh" content=".1; URL=http://www.swalif.com/go/search/"><title>شبكة سوالف</title>';
    const out = decodeHtml(iconv.encode(html, "windows-1256"), "text/html; charset=ISO-8859-1");
    expect(out.html).toContain("شبكة سوالف");
  });

  it("reads utf-8 pages that wrongly declare windows-1256 as utf-8", () => {
    const html = '<meta http-equiv="Content-Type" content="text/html; charset=windows-1256"><title>إيلاف</title><p>في مراجعة سريعة لأحداث عام 2004</p>';
    const out = decodeHtml(Buffer.from(html, "utf-8"), "text/html; charset=windows-1256");
    expect(out.charset).toBe("utf-8");
    expect(out.html).toContain("في مراجعة سريعة لأحداث عام 2004");
  });

  it("keeps real windows-1256 pages that declare windows-1256", () => {
    const html = '<meta charset="windows-1256"><title>منتديات المصريين</title><p>أهلا بكم في المنتدى</p>';
    const out = decodeHtml(iconv.encode(html, "windows-1256"), null);
    expect(out.charset).toBe("windows-1256");
    expect(out.html).toContain("أهلا بكم في المنتدى");
  });

  it("keeps real Western pages that declare a Western charset", () => {
    const html = '<meta charset="iso-8859-1"><title>Société générale</title><p>Le café était fermé à côté de l\'église, déjà très âgée.</p>';
    const out = decodeHtml(iconv.encode(html, "windows-1252"), null);
    expect(out.charset).toBe("windows-1252");
    expect(out.html).toContain("Société générale");
  });

  it("keeps utf-8 pages", () => {
    const out = decodeHtml(Buffer.from("<title>أطلال</title>", "utf-8"), "text/html; charset=utf-8");
    expect(out.html).toContain("أطلال");
  });
});

describe("extract", () => {
  const page = `<html><head><title>منتدى الشباب - Powered by vBulletin</title>
    <meta name="description" content="أكبر منتدى عربي"></head>
    <body><a href="showthread.php?t=1">موضوع</a>
    <a href="http://www.arabeyes.org/">عرب آيز</a>
    <a href="http://web.archive.org/web/2005/http://www.maktoob.com/">مكتوب</a>
    <a href="http://forum.shabab.net/x">داخلي</a></body></html>`;

  it("pulls title, description, platform and outbound domains", () => {
    const e = extract(page, "shabab.net");
    expect(e.title).toBe("منتدى الشباب - Powered by vBulletin");
    expect(e.description).toBe("أكبر منتدى عربي");
    expect(e.platforms).toContain("vbulletin");
    expect(e.outbound.sort()).toEqual(["arabeyes.org", "maktoob.com"]);
    expect(e.arabicRatio).toBeGreaterThan(0.5);
  });

  it("cleans forum software suffixes from titles", () => {
    expect(cleanTitle("منتدى الشباب - Powered by vBulletin")).toBe("منتدى الشباب");
  });

  it("guesses placement from platform", () => {
    expect(guessPlacement(["vbulletin"])).toEqual({ subsection: "forums", type: "forum" });
    expect(guessPlacement(["drupal"])).toBeNull();
  });

  it("detects arabic text", () => {
    expect(hasArabic("EGLUG")).toBe(false);
    expect(hasArabic("جنو")).toBe(true);
  });
});

describe("wayback helpers", () => {
  const cdx = [
    ["timestamp", "original"],
    ["20010305000000", "http://eglug.org/"],
    ["20040601000000", "http://eglug.org/"],
    ["20050601000000", "http://eglug.org/"],
    ["20080424001815", "http://eglug.org/"],
    ["20150101000000", "http://eglug.org/"],
  ];

  it("parses rows into captures", () => {
    const caps = parseCdx(cdx);
    expect(caps).toHaveLength(5);
    expect(caps[0]).toEqual({ timestamp: "20010305000000", original: "http://eglug.org/", year: 2001 });
  });

  it("labels first, last and yearly snapshots", () => {
    const snaps = pickSnapshots(parseCdx(cdx), 10);
    expect(snaps[0].label).toBe("first");
    expect(snaps.at(-1)!.label).toBe("last");
    expect(snaps.at(-1)!.captured_at).toBe("2015-01-01");
    expect(snaps.every((s) => s.url.startsWith("https://web.archive.org/web/"))).toBe(true);
  });

  it("caps the number of snapshots but keeps first and last", () => {
    const many = [["timestamp", "original"], ...Array.from({ length: 30 }, (_, i) => [`${1990 + i}0101000000`, "http://x.com/"])];
    const snaps = pickSnapshots(parseCdx(many), 6);
    expect(snaps).toHaveLength(6);
    expect(snaps[0].captured_at.startsWith("1990")).toBe(true);
    expect(snaps.at(-1)!.captured_at.startsWith("2019")).toBe(true);
  });
});

describe("upTo", () => {
  const caps = [1999, 2005, 2011, 2012, 2020].map((year) => ({ timestamp: `${year}0101000000`, original: "http://a.com/", year }));

  it("keeps only copies up to the given year", () => {
    expect(upTo(caps, 2011).map((c) => c.year)).toEqual([1999, 2005, 2011]);
    expect(upTo(caps, 9999)).toEqual(caps);
  });

  it("keeps later owners out of the links and screenshots", () => {
    const links = pickSnapshots(upTo(caps, 2005), 10);
    expect(links.map((s) => s.captured_at.slice(0, 4))).toEqual(["1999", "2005"]);
    expect(links.at(-1)?.label).toBe("last");
    expect(shotPlan(upTo(caps, 2005), 3)).toHaveLength(2);
  });
});
