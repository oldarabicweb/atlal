import { describe, expect, it } from "vitest";
import { arabicDoor, checkSite, forward, frames, linksOf, linkPages, outside, isNoise, judge, scoreOf, listLine, crawl, type Page } from "../src/discover.ts";

const base = "http://www.sakhr.com:80/index.htm";

describe("linksOf", () => {
  it("resolves relative links and keeps their text", () => {
    expect(linksOf('<a href="arbsites.htm"><b>مواقع</b> عربية</a>', base)).toEqual([{ url: "http://www.sakhr.com/arbsites.htm", text: "مواقع عربية" }]);
  });
  it("uses the picture text when a link has no words", () => {
    expect(linksOf('<a href="http://eyoon.com/"><img src="a.gif" alt="عيون المواقع"></a>', base)[0].text).toBe("عيون المواقع");
  });
  it("unwraps archive addresses and click counters", () => {
    const urls = linksOf(
      '<a href="/web/20050101/http://eyoon.com/">a</a><a href="https://web.archive.org/web/2005id_/http://raddadi.com/x">b</a><a href="go.php?id=3&amp;url=http%3A%2F%2Fnesma.net.sa%2F">c</a>',
      base
    ).map((l) => l.url);
    expect(urls).toEqual(["http://eyoon.com/", "http://raddadi.com/x", "http://nesma.net.sa/"]);
  });
  it("ignores scripts, mail and broken addresses", () => {
    expect(linksOf('<a href="javascript:x()">a</a><a href="mailto:a@b.c">b</a><a href="http://">c</a><a href="#top">d</a>', base)).toEqual([]);
  });
});

describe("linkPages", () => {
  const at = (url: string, text = "") => ({ url, text });
  it("finds links pages by address or by text, on the site or its subdomains", () => {
    const got = linkPages([at("http://saaid.net/link/index.htm"), at("http://dir.khayma.com/", "دليل المواقع"), at("http://saaid.net/a.htm", "مواقع صديقة"), at("http://saaid.net/b.htm", "مقالات")], "saaid.net");
    expect(got).toEqual(["http://saaid.net/link/index.htm", "http://saaid.net/a.htm"]);
    expect(linkPages([at("http://dir.khayma.com/", "دليل المواقع")], "khayma.com")).toEqual(["http://dir.khayma.com/"]);
  });
  it("skips pages about linking to the site, telling a friend, and buying guides", () => {
    expect(linkPages([at("http://a.com/linktous.html"), at("http://a.com/tell_friend.htm", "أخبر صديق"), at("http://a.com/g.html", "دليل الشراء"), at("http://a.com/links.gif")], "a.com")).toEqual([]);
  });
  it("follows the categories of a directory page", () => {
    const got = linkPages([at("http://dir.khayma.com/links.asp?cat=2", "أخبار"), at("http://dir.khayma.com/add.asp", "أضف")], "khayma.com", "http://dir.khayma.com/links.asp?cat=1");
    expect(got).toEqual(["http://dir.khayma.com/links.asp?cat=2"]);
  });
});

describe("outside", () => {
  it("keeps other sites with the best name for each, and drops the noise", () => {
    const got = outside(
      [
        { url: "http://www.linuxac.org/", text: "" },
        { url: "http://linuxac.org/forum", text: "مجتمع لينكس العربي" },
        { url: "http://news.a.com/", text: "x" },
        { url: "http://google.com/", text: "بحث" },
      ],
      "a.com"
    );
    expect([...got]).toEqual([["linuxac.org", "مجتمع لينكس العربي"]]);
  });
});

describe("isNoise", () => {
  it("knows global services, ad servers, counters and bare addresses", () => {
    for (const d of ["google.com", "groups.google.com", "ads.lakii.net", "jigsaw.w3.org", "my.statcounter.com", "65.17.227.80", "twitter.com", "blogspot.com", "localhost"]) expect(isNoise(d), d).toBe(true);
  });
  it("keeps Arabic sites and personal blogs on shared hosts", () => {
    for (const d of ["linuxac.org", "6april08.blogspot.com", "hmlc.katib.org", "adsl4arab.com", "linux.org.sa"]) expect(isNoise(d), d).toBe(false);
  });
});

describe("judge", () => {
  const good = { first: 2003, years: 9, arabic: 0.8, title: "منتديات لينكس", parked: false };
  it("keeps Arabic sites from before 2012", () => {
    expect(judge(good)).toBe("keep");
  });
  it("says why it drops the others", () => {
    expect(judge({ ...good, first: null })).toBe("no captures");
    expect(judge({ ...good, first: 2012 })).toBe("too new");
    expect(judge({ ...good, parked: true })).toBe("parked");
    expect(judge({ ...good, arabic: 0.05, title: "Bitdefender" })).toBe("not Arabic");
  });
  it("trusts an Arabic title when the page is mostly pictures", () => {
    expect(judge({ ...good, arabic: 0 })).toBe("keep");
  });
});

describe("arabicDoor", () => {
  const at = "http://www.al-islam.com:80/";
  it("finds the Arabic side of a site by its link, picture or address", () => {
    expect(arabicDoor(`<a href="/eng/">English</a><a href=/arb/><img src=a.gif alt='Arabic'></a>`, at, "al-islam.com")).toBe("http://www.al-islam.com/arb/");
    expect(arabicDoor('<a href="http://63.175.194.25/index.php?ln=ara"><img src="b.jpg"></a>', at, "al-islam.com")).toBe("http://63.175.194.25/index.php?ln=ara");
    expect(arabicDoor('<a href="/index2.htm">عربي</a>', at, "al-islam.com")).toBe("http://www.al-islam.com/index2.htm");
    expect(arabicDoor("<script>window.navigate('http://www.al-islam.com/php/php_arabic/index.php')</script>", at, "al-islam.com")).toBe("http://www.al-islam.com/php/php_arabic/index.php");
  });
  it("ignores other sites, pictures and words that only look close", () => {
    expect(arabicDoor('<a href="http://other.com/arabic/">Arabic</a><img src="/images/arabic.jpg"><a href="/arbor.htm">Arbor</a>', at, "al-islam.com")).toBe(null);
  });
});

describe("frames", () => {
  it("leaves out frames from other sites and empty ones", () => {
    expect(frames('<iframe src="http://ads.com/x"></iframe><frame src="about:blank"><FRAME SRC=top.htm>', "http://a.com/", "a.com")).toEqual(["http://a.com/top.htm"]);
  });
});

describe("forward", () => {
  const at = "http://a.com/";
  it("reads where a page sends its visitors", () => {
    expect(forward('<meta http-equiv="refresh" content="0; url=http://www.a.com/index.shtml" target=_top>', at)).toBe("http://www.a.com/index.shtml");
    expect(forward("<META CONTENT='3;URL=ar/main.htm' HTTP-EQUIV=Refresh>", at)).toBe("http://a.com/ar/main.htm");
    expect(forward('<script>window.location.href = "home.asp"</script>', at)).toBe("http://a.com/home.asp");
    expect(forward("<script>location.replace('/forum/')</script>", at)).toBe("http://a.com/forum/");
  });
  it("says nothing for a page that only reloads itself or stays", () => {
    expect(forward('<meta http-equiv="refresh" content="300">', at)).toBe(null);
    expect(forward('<meta http-equiv="refresh" content="60; url=http://a.com/">', at)).toBe(null);
    expect(forward("<p>hello</p>", at)).toBe(null);
  });
});

describe("checkSite", () => {
  const caps = [2000, 2002, 2004, 2006, 2008].map((year) => ({ timestamp: `${year}0101000000`, original: "http://a.com/", year }));
  const page = (text: string, title = "") => `<title>${title}</title><body>${text}</body>`;
  const arabic = page("هذا موقع عربي قديم فيه مقالات", "موقع قديم");
  const run = async (pages: Record<string, string>) => {
    const asked: string[] = [];
    const read = async (p: Page) => {
      asked.push(`${p.timestamp.slice(0, 4)} ${p.url}`);
      return pages[`${p.timestamp.slice(0, 4)} ${p.url}`] ?? null;
    };
    return { check: await checkSite("a.com", caps, read), asked };
  };
  it("reads one page when it is Arabic", async () => {
    const { check, asked } = await run({ "2004 http://a.com/": arabic });
    expect(judge(check)).toBe("keep");
    expect(asked).toHaveLength(1);
  });
  it("opens the Arabic side of an English front page", async () => {
    const { check } = await run({ "2004 http://a.com/": page('Welcome <a href="/ar/">Arabic</a>', "Welcome"), "2004 http://a.com/ar/": arabic });
    expect(judge(check)).toBe("keep");
    expect(check.title).toBe("موقع قديم");
  });
  it("follows a front page that only forwards, and the frames behind it", async () => {
    const { check } = await run({
      "2004 http://a.com/": '<meta http-equiv="refresh" content="0; url=/index.shtml">',
      "2004 http://a.com/index.shtml": '<frameset><frame src="/body.htm"></frameset>',
      "2004 http://a.com/body.htm": arabic,
    });
    expect(judge(check)).toBe("keep");
  });
  it("looks inside frames, the main one first", async () => {
    const set = '<title>Home</title><frameset cols="20%,*"><frame name="menu" src="nav.htm"><frame name="main" src="/body.htm"></frameset>';
    const { check, asked } = await run({ "2004 http://a.com/": set, "2004 http://a.com/body.htm": arabic });
    expect(judge(check)).toBe("keep");
    expect(asked).toEqual(["2004 http://a.com/", "2004 http://a.com/body.htm"]);
  });
  it("tries other years before it gives up", async () => {
    const { check } = await run({ "2004 http://a.com/": page("under construction"), "2002 http://a.com/": arabic });
    expect(judge(check)).toBe("keep");
  });
  it("still drops a site that is never Arabic, after few pages", async () => {
    const english = page("only english words here", "English");
    const { check, asked } = await run({ "2004 http://a.com/": english, "2002 http://a.com/": english, "2006 http://a.com/": english });
    expect(judge(check)).toBe("not Arabic");
    expect(asked.length).toBeLessThanOrEqual(3);
  });
  it("does not judge a site by pages it could not read", async () => {
    await expect(run({})).rejects.toThrow("none of its archived pages could be read");
  });
});

describe("scoreOf", () => {
  it("puts sites many others link to, and older ones, first", () => {
    expect(scoreOf({ sources: 3, first: 2003, years: 8 })).toBeGreaterThan(scoreOf({ sources: 1, first: 2003, years: 8 }));
    expect(scoreOf({ sources: 1, first: 1998, years: 8 })).toBeGreaterThan(scoreOf({ sources: 1, first: 2008, years: 3 }));
  });
});

describe("listLine", () => {
  it("writes a line the collector can read, with no stray separators", () => {
    expect(listLine("linuxac.org", { title: "مجتمع لينكس | العربي", platforms: ["vbulletin"] })).toBe("linuxac.org | forums | forum | | | مجتمع لينكس العربي |");
  });
});

describe("crawl", () => {
  it("reads home pages, then links pages, each once and within the limit", async () => {
    const pages: Record<string, string> = {
      "http://a.com/": '<a href="links.htm">روابط</a><a href="http://b.com">باء</a>',
      "http://a.com/links.htm": '<a href="links.htm">روابط</a><a href="links2.htm">x</a><a href="http://c.com">جيم</a>',
      "http://a.com/links2.htm": '<a href="http://d.com">دال</a>',
    };
    const asked: string[] = [];
    const read = async (p: Page) => {
      asked.push(p.url);
      return pages[p.url] ?? null;
    };
    const start = [{ url: "http://a.com/", timestamp: "20040101000000" }];
    const all = await crawl("a.com", start, read, 10);
    expect([...all.found.keys()]).toEqual(["b.com", "c.com", "d.com"]);
    expect(asked).toEqual(["http://a.com/", "http://a.com/links.htm", "http://a.com/links2.htm"]);
    expect([...(await crawl("a.com", start, read, 2)).found.keys()]).toEqual(["b.com", "c.com"]);
  });
});
