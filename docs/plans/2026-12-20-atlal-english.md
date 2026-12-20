# English for أطلال: Implementation Plan

**Goal:** Serve every public and member page in English under `/en`, show entries in English when translated, and let members submit reviewed English translations.

**Architecture:** The middleware strips a leading `/en`, stores the language in `locals`, and renders the same page file. Pages read text from `ar.json` or `en.json` through one helper that also builds language aware links. Entry queries take a language and fall back to Arabic with a flag the page uses to mark Arabic text and invite translation.

**Tech Stack:** Astro 7 server output on Cloudflare Workers, D1, vitest 5 (already a site dev dependency), playwright-core with `/usr/bin/chromium` for visual checks.

**Spec:** `docs/design/2026-12-20-atlal-english-design.md`

## Global Constraints

1. No code comments. No em dash, en dash or hyphen as punctuation in any text, including English copy in `en.json`.
2. Every existing Arabic address keeps working and renders the same as before.
3. Arabic is the source: an English text always records the Arabic `rev` it was made from (`entry_texts.source_rev`).
4. `/admin` stays Arabic; `/en/admin...` redirects to the same path without `/en`.
5. Unprefixed only: `/files/`, `/api/`, `/auth/`, `/admin`, `/logout`, `/open-data.json`, `/favicon.svg`, `/favicon.ico`, `/apple-touch-icon.png`, `/icon-512.png`, `/logo.svg`.
6. English site name "Atlal", tagline "Memory of the old Arabic web". The logo stays the Arabic wordmark.
7. English uses Western digits always. The Arabic numerals switch is unchanged.
8. No automatic language redirect. No machine translation.
9. Commit only when Saeed says to. Each task ends at a checkpoint where everything is verified and ready to commit.
10. Local checks run against `pnpm dev` at `http://localhost:4321`; admin and member cookie jars come from a `POST /login` with `DEV_LOGIN=1` (field `as=member` for a member).

## Review Focus

1. A cached English page served for the Arabic address or the reverse. Expected: cache keys follow the request address, so each language is cached separately. Test in Task 1.
2. Signing in from an English page. Expected: the login page is English and the person returns to the English page they came from. Test in Task 1.
3. Forms posted from `/en` pages (contribution forms, rename, delete account, gate). Expected: the origin check passes and the redirect after posting keeps `/en`. Test in Task 6.
4. Arabic text inside an English page and English text inside an Arabic page. Expected: each block has the right `lang` and `dir`, so punctuation and numbers sit correctly. Test in Task 8.
5. Arabic pages after the stylesheet change to logical sides. Expected: pixel identical screenshots before and after. Test in Task 3.

---

### Task 1: Language routing

**Files:**
1. Create: `site/src/lib/lang.ts`
2. Create: `site/test/lang.test.ts`, `site/vitest.config.ts`
3. Modify: `site/src/middleware.ts`, `site/src/env.d.ts`, `site/src/lib/auth.ts` (`safeNext`), `site/package.json` (`test` becomes `astro check && vitest run`)

**Interfaces:**
1. Produces: `type Lang = "ar" | "en"`; `LANGS: Lang[]`; `splitLang(pathname: string): { lang: Lang; path: string }`; `localize(path: string, lang: Lang): string`; `alternates(path: string): Record<Lang, string>`.
2. Produces: `App.Locals.lang: Lang` and `App.Locals.path: string` (the address without the prefix, plus nothing else).

1. [ ] **Write the failing tests** in `site/test/lang.test.ts`:

```ts
expect(splitLang("/en")).toEqual({ lang: "en", path: "/" });
expect(splitLang("/en/e/eglug")).toEqual({ lang: "en", path: "/e/eglug" });
expect(splitLang("/english")).toEqual({ lang: "ar", path: "/english" });
expect(splitLang("/e/eglug")).toEqual({ lang: "ar", path: "/e/eglug" });
expect(localize("/e/eglug?x=1", "en")).toBe("/en/e/eglug?x=1");
expect(localize("/", "en")).toBe("/en");
expect(localize("/files/shots/1/a.png", "en")).toBe("/files/shots/1/a.png");
expect(localize("/admin/e/1", "en")).toBe("/admin/e/1");
expect(localize("/auth/github?next=/en", "en")).toBe("/auth/github?next=/en");
expect(localize("https://x.org", "en")).toBe("https://x.org");
expect(localize("/e/eglug", "ar")).toBe("/e/eglug");
expect(alternates("/search?q=x")).toEqual({ ar: "/search?q=x", en: "/en/search?q=x" });
expect(safeNext("/en/login")).toBe("/");
expect(safeNext("/en/e/eglug")).toBe("/en/e/eglug");
```

`safeNext` lives in `auth.ts`, which imports `cloudflare:workers`; move `safeLocal` and `safeNext` into `lib/lang.ts` and re export them from `auth.ts` so the test imports a pure module.

2. [ ] **Run** `cd site && pnpm exec vitest run test/lang.test.ts`. Expected: FAIL, module not found.
3. [ ] **Implement** `lib/lang.ts` with the unprefixed list from Global Constraints 5. `safeNext` blocks `/(en/)?(login|logout|gate|auth)` followed by `/`, `?`, `#` or the end.
4. [ ] **Wire the middleware:** call `splitLang` first; set `locals.lang` and `locals.path` (path plus search); redirect `/en/admin...` to the unprefixed path; for `lang === "en"` render with `next(path + search)`. The gate redirect, the `/admin` redirect and `OPEN_PATHS` use the unprefixed path, and the `next` value they pass keeps the original address. Confirm the middleware body is not run a second time for the rewritten request (log once, then remove the log).
5. [ ] **Run** `pnpm exec vitest run` and `pnpm exec astro check`. Expected: PASS, 0 errors.
6. [ ] **Verify routing** with curl against dev: `/en` and `/en/e/eglug` return 200; `/en/admin` redirects to `/admin`; `/en/nothing` returns 404; `/en/login?next=/en/e/eglug` then a dev `POST /en/login` redirects to `/en/e/eglug`.
7. [ ] **Checkpoint.**

### Task 2: Dictionaries, layout and formatting

**Files:**
1. Create: `site/src/i18n/en.json`, `site/test/i18n.test.ts`, `site/test/format.test.ts`
2. Modify: `site/src/i18n/index.ts`, `site/src/i18n/README.md`, `site/src/lib/format.ts`, `site/src/layouts/Base.astro`, `site/src/components/ThemeScript.astro` (nothing but its toggle label key), `site/src/pages/gate.astro`

**Interfaces:**
1. Consumes: `Lang`, `localize`, `alternates` (Task 1).
2. Produces: `useI18n(locals: App.Locals): { lang: Lang; dir: "rtl" | "ltr"; t: (key: Key, vars?: Record<string, string | number>) => string; link: (path: string) => string; num: (n: number | string | null | undefined) => string }`.
3. Produces in `format.ts`, each with a trailing `lang: Lang = "ar"`: `years(e, lang)`, `relTime(iso, lang)`, `statusLabel(status, lang)`, `relationLabel(kind, direction, lang)`, `langName(code)`. `STATUS_AR` and `RELATION_AR` move into the dictionaries as `status.<status>` and `relation.<kind>.out` / `.in`.

1. [ ] **Write the failing tests.** `i18n.test.ts`: every key in `en.json` exists in `ar.json` (fail listing extras); log keys missing from `en.json` with `console.warn` without failing; `t("site.name", {}, "en")` is `"Atlal"`; a key absent from `en.json` returns the Arabic. `format.test.ts`: `years({start_year:2004,start_approx:0,end_year:null,end_approx:0,still_active:0}, "en")` is `"2004 to ?"`; with `start_approx:1` it is `"about 2004 to ?"`; `statusLabel("archived","en")` is `"Archived only"`; `relTime` of 2 hours ago in `"en"` is `"2 hours ago"` and of 1 hour ago is `"1 hour ago"`; the Arabic forms are unchanged from today.
2. [ ] **Run** `pnpm exec vitest run`. Expected: FAIL.
3. [ ] **Implement** `useI18n`, `en.json` for every key `ar.json` has today, and the format functions.
4. [ ] **Layout:** `Base.astro` uses `useI18n`; `html lang` and `dir` from it; `<link rel="alternate" hreflang="ar|en|x-default">` from `alternates(locals.path)` as absolute URLs (`x-default` is Arabic); a header link to the other language's version of the current page labeled `English` or `العربية`; nav, search form, footer and login links go through `link`. Gate page does the same from the language of its `next`.
5. [ ] **Run** tests and `astro check`. Expected: PASS, 0 errors.
6. [ ] **Verify:** `/en` has `lang="en" dir="ltr"`, the English header and the switch link points to `/`; `/` is byte identical to before apart from the new alternate links and switch.
7. [ ] **Verify cache separation:** with `SITE_PASSWORD` set to `pending` in `.dev.vars` temporarily (so pages are cacheable), request `/`, `/en`, `/`, `/en` anonymously in that order and confirm each response carries its own `lang` attribute. Restore `.dev.vars`.
8. [ ] **Checkpoint.**

### Task 3: Logical sides in the stylesheet

**Files:**
1. Modify: `site/src/styles/site.css`, inline `style` attributes in `site/src/pages/**/*.astro` that use `left` or `right`

1. [ ] **Capture baseline screenshots** of `/`, `/e/eglug`, `/search`, `/submit`, `/me`, `/admin` in light and dark at 1280 and 400 wide with playwright (reuse the script pattern from the dark mode work).
2. [ ] **Convert** `margin-left/right`, `padding-left/right`, `border-left/right`, `text-align: left/right`, `left/right` offsets and `border-radius` corners to logical equivalents. `.ltr` and `textarea.code` stay physical left to right.
3. [ ] **Verify** new screenshots of the same pages are pixel identical to the baseline (compare with a short Python script using the PNG bytes through Pillow if present, else `cmp`). Then screenshot `/en` and `/en/e/eglug` and look at them: the layout mirrors.
4. [ ] **Checkpoint.**

### Task 4: Interface text of the shared components and browsing pages

**Files:**
1. Modify: `site/src/components/EntryTable.astro`, `Filters.astro`, `Pager.astro`, and pages `index.astro`, `browse/index.astro`, `browse/[kind]/[slug].astro`, `s/[slug].astro`, `search.astro`, `timeline.astro`, `blog.astro`, `posts/[slug].astro`, `team.astro`, `open-data.astro`, `login.astro`
2. Modify: `ar.json`, `en.json`; `lib/portal.ts` (`LEVELS` and `rankFor` labels become keys `team.level.<level>` and `rank.<n>`)

**Interfaces:** Consumes `useI18n` (Task 2). Key names are grouped by page or component prefix (`entries.*`, `filters.*`, `browse.*`, `timeline.*`, `team.*`, `login.*`).

1. [ ] **Extend `i18n.test.ts`** with a check that fails when any of the files in this task contains an Arabic letter outside `{t(...)}` calls: scan the file text for `[\u0600-\u06FF]` after removing `t("...")` arguments and `ar.json` imports. Expected: FAIL.
2. [ ] **Move every Arabic interface string** in these files into `ar.json` and write the English. Internal links use `link`. Numbers use `num`. Term and section names wait for Task 7; entry names and summaries wait for Task 8.
3. [ ] **Run** tests and `astro check`. Expected: PASS, 0 errors, and no extra keys.
4. [ ] **Verify** each page under `/en` reads fully in English and its Arabic version is unchanged.
5. [ ] **Checkpoint.**

### Task 5: About and privacy in English

**Files:**
1. Create: `site/src/components/prose/AboutAr.astro`, `AboutEn.astro`, `PrivacyAr.astro`, `PrivacyEn.astro`
2. Modify: `site/src/pages/about.astro`, `site/src/pages/privacy.astro`; middleware `OPEN_PATHS` keeps `/privacy` open in both languages

1. [ ] **Move** the current Arabic bodies into the `Ar` components unchanged; the pages pick by `lang`.
2. [ ] **Write** the English about page (same sections as the Arabic) and the full English privacy policy covering everything the Arabic says, replacing the short English summary on the Arabic page with a link to `/en/privacy`.
3. [ ] **Verify** `/en/privacy` returns 200 without the site password and both English pages read correctly; Arabic pages are unchanged apart from the summary link.
4. [ ] **Checkpoint.**

### Task 6: Member pages and contribution messages

**Files:**
1. Modify: `site/src/lib/contrib.ts`, `site/src/pages/submit.astro`, `me.astro`, `e/[slug].astro` (contribution forms and notices only), `site/src/components/WebpUpload.astro` if it shows text
2. Modify: `site/src/pages/admin/members.astro`, `admin/index.astro` where they print contrib errors

**Interfaces:**
1. Produces: contrib functions return `errors: Msg[]` with `type Msg = { key: Key; vars?: Record<string, string | number> }`; `setDisplayName` returns `Msg | null`. Admin pages render them with `t(m.key, m.vars, "ar")`.

1. [ ] **Extend the Arabic letter scan** to `contrib.ts` and these pages. Expected: FAIL.
2. [ ] **Convert** the 11 literal error arrays and every other message in `contrib.ts` to `Msg`, and move page strings into the dictionaries.
3. [ ] **Run** tests and `astro check`. Expected: PASS.
4. [ ] **Verify posts from English pages** with curl and the member jar, sending `Origin: http://localhost:4321`: memory, edit suggestion and a fake image screenshot on `/en/e/eglug` (expect English error text for the fake image and a redirect to `/en/e/eglug?sent=...`); rename on `/en/me` with a reserved name (English error) then a valid one (redirect to `/en/me?renamed=1`); a too short site name on `/en/submit` (English error); the gate posted at `/en/gate?next=/en/team` redirects to `/en/team`.
5. [ ] **Checkpoint.**

### Task 7: English taxonomy

**Files:**
1. Create: `site/migrations/0006_english.sql`
2. Modify: `site/src/lib/db.ts` (`Section`, `Subsection`, `getSections`, `getSubsections`, `getSubsection`, `LIST_SELECT` term names, `getEntry` subsection), pages showing sections, subsections and terms

**Interfaces:**
1. Produces: `ALTER TABLE subsections ADD COLUMN description_en TEXT NOT NULL DEFAULT ''` plus an `UPDATE` per existing subsection with its English description; sections and subsections queries also return `name_en` and `description_en`; `pick(lang: Lang, ar: string, en: string | null | undefined): string` in `format.ts` returns `en` when `lang` is `en` and `en` is not empty, else `ar`.

1. [ ] **Add a `pick` test** to `format.test.ts` (English present, English empty, Arabic language). Run: FAIL.
2. [ ] **Write the migration** with descriptions for every row in `0002_taxonomy.sql` subsections; apply with `pnpm db:migrate:local`.
3. [ ] **Use `pick`** for section, subsection, type, field, country and platform names and subsection descriptions on all public pages, including `GROUP_CONCAT` country and platform lists (select both languages and pick in code).
4. [ ] **Run** tests and `astro check`; **verify** `/en` section index and `/en/browse` show English names and `/` is unchanged.
5. [ ] **Checkpoint.** Remote migration runs only at deploy in Task 10.

### Task 8: Entries in English

**Files:**
1. Modify: `site/src/lib/db.ts` (`ListFilters`, `ListItem`, `LIST_SELECT`, `listEntries`, `latestEntries`, `getEntry`, `EntryFull`), `site/src/pages/e/[slug].astro`, `components/EntryTable.astro`, `timeline.astro`, `search.astro`

**Interfaces:**
1. Produces: `ListFilters.lang?: Lang`; `ListItem` gains `display_name: string`, `display_summary: string`, `summary_lang: string`.
2. Produces: `getEntry(by, { includeDraft?, lang? })`; `EntryFull` gains `display: { lang: string; name: string; summary: string; story_md: string; translated: boolean; stale: boolean }`. For `en`: the English text when it exists (`translated: true`, `stale` when `source_rev < rev`), else name `name_latin` or `name_ar`, Arabic summary and story, `lang: "ar"`, `translated: false`. For `ar`: the Arabic text, `translated: true`. Relation names follow the same name rule.

1. [ ] **Seed local data:** insert an `entry_texts` row `lang='en'` for one published entry with `source_rev` equal to its `rev`, and leave another entry untranslated.
2. [ ] **Implement** the query changes; existing callers that pass no `lang` get Arabic and the same output as before.
3. [ ] **Entry page:** title, summary and story from `display`; when `display.lang` differs from the page language, wrap them in `lang`/`dir` for that language with the Arabic reading font for Arabic, and show the "Not translated yet" notice with a link to the translate form (Task 9 anchor `#translate`); when `stale`, show the notice that the Arabic changed since translation. Memories, sources and captions get `dir="auto"`.
4. [ ] **Verify** with curl and screenshots: the translated entry shows English on `/en/e/<slug>`; the untranslated one shows its Latin name, Arabic text inside `lang="ar" dir="rtl"`, and the notice; bumping `rev` for the translated entry shows the stale notice; `/en/search?q=<English word>` finds it; Arabic entry pages are unchanged.
5. [ ] **Checkpoint.**

### Task 9: Translation submissions

**Files:**
1. Modify: `site/src/lib/contrib.ts`, `site/src/lib/db.ts` (`listQueue`), `site/src/pages/e/[slug].astro`, `site/src/pages/admin/index.astro`, `site/src/pages/me.astro`

**Interfaces:**
1. Produces: `TRANSLATION_LANGS = ["en"]` and `submitTranslation(user: SessionUser | null, entryId: number, lang: string, t: { name: string; summary: string; story_md: string }): Promise<Result>`, rejecting any `lang` not in `TRANSLATION_LANGS`. The submission has `origin = 'public'` and `user_id` set, so accepted translations count in `topContributors` and the contributor's rank. Limits: name 2 to 200 characters, summary 10 to 1000, story up to 20000; same `guard` (login, blocked, pending cap). Payload: `{ lang, name, summary, story_md, source_rev }` with `source_rev` the entry's `rev` at submit time.
2. Produces: `acceptSubmission` handles `translation`: upsert `entry_texts (entry_id, lang, name, summary, story_md, source_rev)` from the payload, `reindexEntry`, and the caller invalidates the entry's cache tag. Accepting an `entry` submission whose name has no Arabic letters also writes its text as `lang='en'` with `source_rev` equal to the new entry's `rev`.

1. [ ] **Form:** a `translate` action among the contribution forms with anchor `#translate`, shown on both language pages, prefilled with the current English text or empty, with the Arabic name, summary and story shown read only beside it, and the stale notice when it applies.
2. [ ] **Queue:** translation items show the Arabic and the proposed English side by side with accept and reject; `me.astro` lists them with the kind label from the dictionary.
3. [ ] **Verify end to end** as member then admin: submit a translation from `/en/e/<untranslated>`, see it pending on `/en/me`, accept it in `/admin`, and see the entry in English on `/en/e/<slug>`; reject a second one with a reason and see the reason on `/me`; a blocked member gets the blocked message; too short summary gives the length error; suggest a site with an English name, accept it, and see English text on its `/en` page with the "needs an Arabic version" mark still on the Arabic page.
4. [ ] **Checkpoint.**

### Task 10: Whole site verification and deploy

1. [ ] **Crawl** both languages as visitor, member and admin (adapt `crawl.py` from the audit to start at `/` and `/en`); expected: no 500s, no `/en` link to an unprefixed public page, no prefixed link to a machine address.
2. [ ] **Run** `pnpm -r test`. Expected: shared 12 and seeder 11 pass, site check 0 errors and vitest passing.
3. [ ] **Deploy:** `pnpm db:migrate:remote`, then `pnpm run deploy` from `site`.
4. [ ] **Live checks** with the gate cookie: `/en`, `/en/e/eglug`, `/en/privacy` without the password, hreflang links present, the switch link works both ways, `/en/admin` redirects.
5. [ ] **Report** results to Saeed and ask to commit.
