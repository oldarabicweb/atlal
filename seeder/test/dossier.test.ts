import { describe, it, expect } from "vitest";
import { findClaims, pageText, aboutCandidates, aboutQuote, sitelinksOf, cleanReferences, westernDigits, draftYears } from "../src/dossier.ts";

describe("westernDigits", () => {
  it("turns Eastern Arabic and Persian digits into Western ones", () => {
    expect(westernDigits("عام ١٩٩٩ و۲۰۰۱")).toBe("عام 1999 و2001");
  });
});

describe("pageText", () => {
  it("keeps visible text one block per line and drops scripts and styles", () => {
    const html = `<html><head><style>p{}</style><script>var a = "تأسس 1990";</script></head><body><p>أهلا &amp; سهلا</p><div>سطر <b>ثان</b></div><!-- تعليق 1995 --></body></html>`;
    expect(pageText(html)).toEqual(["أهلا & سهلا", "سطر ثان"]);
  });
});

describe("findClaims", () => {
  it("finds Arabic founding phrases with their year", () => {
    const c = findClaims(["مرحبا بكم. تأسس منتدى الفريق العربي عام ١٩٩٨ على يد مجموعة من المبرمجين."], 2003);
    expect(c).toEqual([{ kind: "founding", year: 1998, quote: "تأسس منتدى الفريق العربي عام 1998 على يد مجموعة من المبرمجين" }]);
  });
  it("finds English founding phrases", () => {
    const c = findClaims(["Arabeyes was founded in 2001 by volunteers. Join us!"], 2004);
    expect(c).toEqual([{ kind: "founding", year: 2001, quote: "Arabeyes was founded in 2001 by volunteers" }]);
  });
  it("takes the first year of a copyright range", () => {
    expect(findClaims(["جميع الحقوق محفوظة © 1999 - 2004 مكتوب"], 2004)).toEqual([{ kind: "copyright", year: 1999, quote: "جميع الحقوق محفوظة © 1999 - 2004 مكتوب" }]);
    expect(findClaims(["Copyright (c) 2000-2005 Al Bawaba"], 2005)).toEqual([{ kind: "copyright", year: 2000, quote: "Copyright (c) 2000-2005 Al Bawaba" }]);
  });
  it("ignores years after the capture and outside the plausible range", () => {
    expect(findClaims(["© 2009 كل الحقوق"], 2004)).toEqual([]);
    expect(findClaims(["تأسست الشركة عام 1890"], 2004)).toEqual([]);
    expect(findClaims(["منذ 3 أيام"], 2004)).toEqual([]);
  });
  it("needs the year close to the founding word", () => {
    expect(findClaims(["بدأت القصة حين قرر عدد كبير جدا من الأعضاء المتحمسين الكتابة عن كل شيء في عام 1999"], 2004)).toEqual([]);
  });
  it("reports each claim once", () => {
    expect(findClaims(["© 2001 موقعنا", "© 2001 موقعنا"], 2004)).toHaveLength(1);
  });
  it("caps very long quotes", () => {
    const [c] = findClaims([`تأسس الموقع عام 1999 ${"وكان ".repeat(200)}`], 2004);
    expect(c.quote.length).toBeLessThanOrEqual(300);
  });
});

describe("aboutCandidates", () => {
  const cap = (timestamp: string, original: string) => ({ timestamp, original, year: Number(timestamp.slice(0, 4)) });
  it("keeps about pages before 2012, earliest capture of each, at most three", () => {
    const out = aboutCandidates([
      cap("20030101000000", "http://www.a.com/about.html"),
      cap("20010101000000", "http://a.com/about.html"),
      cap("20020101000000", "http://a.com/index.php?page=aboutus"),
      cap("20040101000000", "http://a.com/news.html"),
      cap("20140101000000", "http://a.com/about-us"),
      cap("20050101000000", "http://a.com/who-we-are/"),
      cap("20060101000000", "http://a.com/history.htm"),
      cap("20020101000000", "http://a.com/images/about.gif"),
    ]);
    expect(out.map((c) => c.original)).toEqual(["http://a.com/about.html", "http://a.com/index.php?page=aboutus", "http://a.com/who-we-are/"]);
  });
  it("uses weak names like history or intro only when there is no real about page", () => {
    const weak = [cap("20050101000000", "http://a.com/history.htm"), cap("20050101000000", "http://a.com/intro.html")];
    expect(aboutCandidates([...weak, cap("20060101000000", "http://a.com/about")]).map((c) => c.original)).toEqual(["http://a.com/about"]);
    expect(aboutCandidates(weak).map((c) => c.original)).toEqual(["http://a.com/history.htm", "http://a.com/intro.html"]);
  });
  it("looks only at the last part of the address", () => {
    expect(aboutCandidates([cap("20050101000000", "http://a.com/profile/gender/male"), cap("20050101000000", "http://a.com/about/team/x.html")])).toEqual([]);
  });
  it("skips search pages and searches that merely contain the word about", () => {
    const out = aboutCandidates([
      cap("20070101000000", "http://a.com/search/node/about+nix"),
      cap("20070101000000", "http://a.com/forum/search.php?keywords=about"),
      cap("20070101000000", "http://a.com/aboutface.html"),
    ]);
    expect(out).toEqual([]);
  });
  it("recognizes Arabic about addresses", () => {
    const out = aboutCandidates([cap("20050101000000", "http://a.com/%D9%85%D9%86-%D9%86%D8%AD%D9%86")]);
    expect(out).toHaveLength(1);
  });
});

describe("aboutQuote", () => {
  it("joins the substantial lines and skips menus", () => {
    const lines = ["الرئيسية | من نحن | اتصل بنا", "من نحن", "موقع عربي يهتم بالبرمجيات الحرة وتعريبها، أسسه متطوعون من عدة دول عربية.", "اتصل بنا"];
    expect(aboutQuote(lines)).toBe("موقع عربي يهتم بالبرمجيات الحرة وتعريبها، أسسه متطوعون من عدة دول عربية.");
  });
  it("stays under the limit", () => {
    expect(aboutQuote(Array.from({ length: 40 }, () => "هذا سطر طويل بما يكفي ليعد جزءا من نص التعريف بالموقع وما يقدمه لزواره.")).length).toBeLessThanOrEqual(900);
  });
  it("returns nothing for a page with no prose", () => {
    expect(aboutQuote(["الرئيسية", "اتصل بنا"])).toBe("");
  });
});

describe("Wikipedia helpers", () => {
  it("reads Arabic and English titles, following a redirect", () => {
    const json = { entities: { Q2: { sitelinks: { arwiki: { title: "مكتوب" }, enwiki: { title: "Maktoob" }, frwiki: { title: "Maktoob" } } } } };
    expect(sitelinksOf(json, "Q1")).toEqual({ ar: "مكتوب", en: "Maktoob" });
    expect(sitelinksOf({}, "Q1")).toEqual({});
  });
  it("keeps outside references and drops wiki and listing links", () => {
    const out = cleanReferences([
      "https://www.bbc.co.uk/news/1",
      "//www.wikidata.org/wiki/Q1",
      "https://en.wikipedia.org/wiki/X",
      "https://web.archive.org/web/*/maktoob.com",
      "https://web.archive.org/web/20050101000000/http://news.example/a",
      "https://www.bbc.co.uk/news/1",
      "mailto:a@b.c",
    ]);
    expect(out).toEqual(["https://www.bbc.co.uk/news/1", "https://web.archive.org/web/20050101000000/http://news.example/a"]);
  });
});

describe("draftYears", () => {
  it("takes the start from the first capture and never guesses an end", () => {
    const caps = [2001, 2004, 2008].map((y) => ({ timestamp: `${y}0101000000`, original: "http://a.com/", year: y }));
    expect(draftYears(caps)).toEqual({ start_year: 2001, end_year: null, status: "unknown" });
  });
});

describe("findClaims with loose alef spelling", () => {
  it("reads a founding claim written with a hamza where none belongs", () => {
    const line = 'ويعد منتدى عالم حواء شبكة إجتماعية نسائية، أنطلق عام 1998 تحت مسمى "لها فقط" ثم أعيد أطلاقه عام 2000';
    const c = findClaims([line], 2009).filter((x) => x.kind === "founding");
    expect(c.map((x) => x.year)).toEqual([1998]);
    expect(c[0].quote).toContain("أنطلق عام 1998");
  });
  it("reads تاسس written without its hamza", () => {
    expect(findClaims(["تاسس الموقع في عام 2003"], 2008).map((x) => x.year)).toEqual([2003]);
  });
  it("still ignores بدا meaning seemed", () => {
    expect(findClaims(["بدا الموقع أسرع في 2005"], 2008).filter((x) => x.kind === "founding")).toEqual([]);
  });
});

describe("aboutCandidates weak words", () => {
  const cap = (original: string) => ({ timestamp: "20070101000000", original, year: 2007 });
  it("ignores a weak word that only appears in the query string", () => {
    expect(
      aboutCandidates([
        cap("http://www.arabteam2000-forum.com:80/index.php?act=thanks&type=history&mid=129536"),
        cap("http://www.ayna.com:80/cgi-bin/addurl.cgi?encode=cp&category=/arts/humanities/history"),
      ])
    ).toEqual([]);
  });
  it("still takes a weak word in the page path", () => {
    expect(aboutCandidates([cap("http://a.com/history.htm")]).map((c) => c.original)).toEqual(["http://a.com/history.htm"]);
  });
  it("still takes a strong word in the query string", () => {
    expect(aboutCandidates([cap("http://a.com/index.php?page=about")]).map((c) => c.original)).toEqual(["http://a.com/index.php?page=about"]);
  });
});

describe("findClaims with a long gap between the verb and the year", () => {
  it("reads a launch date after a company name", () => {
    const line = "launched by Business Optimization Consultants (B.O.C.) in October 1998. B.O.C. is a";
    const c = findClaims([line], 1999).filter((x) => x.kind === "founding");
    expect(c.map((x) => x.year)).toEqual([1998]);
  });
  it("reads an Arabic launch year after a long description", () => {
    const line = "انطلق الموقع على يد مجموعة من المتطوعين من مختلف الدول العربية المهتمين بالبرمجة والتصميم عام 2002";
    expect(findClaims([line], 2006).filter((x) => x.kind === "founding").map((x) => x.year)).toEqual([2002]);
  });
  it("does not stretch a common verb like began that far", () => {
    const line = "the story began when a large group of excited members decided to write about everything, in 1999";
    expect(findClaims([line], 2004).filter((x) => x.kind === "founding")).toEqual([]);
  });
  it("does not stretch since that far", () => {
    const line = "since the forum moved to a new server with more memory and a faster disk, pages load quicker than in 2005";
    expect(findClaims([line], 2008).filter((x) => x.kind === "founding")).toEqual([]);
  });
  it("does not stretch to a bare year that is not introduced as a date", () => {
    const line = "launched a new design for members who asked for darker colors and bigger fonts, see the 2005 poll results";
    expect(findClaims([line], 2008).filter((x) => x.kind === "founding")).toEqual([]);
  });
});
