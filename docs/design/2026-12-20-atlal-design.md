# أطلال (Atlal): design

Date: 2026-12-20
Status: ready for approval

## 1. Intent

أطلال is a library and museum of the old Arabic web: forums (منتديات), blogs, portals, chat sites, directories, software, Arabization projects (the push to make Arabic first software), early machine translation programs, Linux user groups, Arabic Linux distributions, and the events and communities around them. Everything is ordered historically and categorized so that anyone can find anything with ease.

The name comes from the classical Arabic poetic tradition of stopping at the ruins (الأطلال) of the beloved's old campsite to remember who lived there. Old sites are those ruins.

### Why it exists

The owner found an archived EGLUG page (Egyptian GNU/Linux User Group, 2004), went looking for more like it, ran into the Arabization projects, and realized that much of what they remembered could no longer be found. Most of it survives only in scattered Wayback Machine captures that nobody has organized or told as a story. أطلال rescues that memory before it disappears and makes it findable.

### What success looks like

1. A visitor can find any entry in a few clicks, by browsing categories, by year, or by search, without knowing its exact name.
2. People who lived through that era add entries, screenshots and memories, and translate entries into their languages.
3. The archive grows continuously, seeded by the owner and the seeding tool, then by the public.
4. The site costs nothing to run until the owner chooses to pay for a domain.

## 2. Goals, non goals, anti goals

### Goals

1. Arabic first in every respect: RTL, Arabic interface written natively (not translated from English), Arabic aware search, Arabic typography.
2. Highly categorized, along several independent dimensions that can be combined.
3. Public contributions of every kind (entries, edits, screenshots, memories, translations), all reviewed before they appear.
4. Multilingual content: Arabic is the source, community translations in any language.
5. Old web atmosphere in the visual design, executed cleanly.
6. A seeding tool that turns a list of domains into draft entries with dates, snapshots and screenshots.
7. Open, portable data: the whole archive is exported regularly as open data.

### Non goals (for now)

1. Hosting downloadable copies of old software or full mirrored websites. Planned for a late phase, after a legal review per item.
2. A real domain. The site runs on a free subdomain until the owner buys one.
3. Mobile apps.
4. Being a general Wayback Machine replacement. أطلال links to the Wayback Machine for full pages; it does not crawl and store entire sites.

### Anti goals (failure even if it technically works)

1. Content that is hard to find. If people get lost, the project failed.
2. An Arabic site that feels like an English site flipped to RTL.
3. A cluttered, noisy page. The old web atmosphere must never mean ads, blinking, or visual mess.
4. Wrong or spam content going live unreviewed.
5. Data locked inside one provider with no way out.
6. Exposing private people: emails, phone numbers or personal details from old forums must not be published.

## 3. Constraints

1. Budget is zero. Everything must run on free tiers.
2. No domain yet. A free subdomain (for example `atlal.pages.dev`) is used. Changing the domain later must be a configuration change, not a rewrite.
3. One owner, who is also the first and main reviewer, with the ability to promote trusted reviewers later.
4. Starting from zero content. The archive must be seeded before it opens to the public, because an empty archive attracts no contributions.
5. Old Arabic pages often use the `windows-1256` or `ISO-8859-6` encodings rather than UTF-8. Anything that reads old pages must handle this.

### Scope (decided by the owner)

An entry belongs in أطلال if it started before about 2012, roughly when social networks took over and the forum and blog era faded. Entries that started earlier and are still active today qualify. Entries that started in 2012 or later are rejected. This rule appears in the contribution guidelines, guides reviewers, and is applied by the seeding tool: domains whose first capture is in 2012 or later are skipped, both as input and as discovered links. The timeline runs from the earliest entry to 2012.

## 4. Approaches considered

1. **Files in a repository.** Entries as text files, a static site built from them, submissions arrive as pull requests. Fully free and versioned, but submission and review are awkward for ordinary visitors, memories and translations appear slowly, and screenshots bloat the repository.
2. **Full dynamic app** (for example Vercel plus Supabase). Instant everything and natural accounts, but free databases get paused or limited at low traffic, there are more moving parts, and the data is less portable.
3. **Hybrid on Cloudflare (chosen by the owner).** The public site is prebuilt static pages, fast and free. A small backend handles submissions, memories, translations and the review dashboard. Approval triggers a rebuild. Screenshots live in object storage. The whole archive is exported regularly as open data.

Chosen: approach 3, on Cloudflare's free tier.

## 5. People and roles

1. **Visitor:** browses, searches, reads in any available language.
2. **Contributor:** submits entries, edits, screenshots, memories and translations. Can be anonymous (protected by a bot check) or signed in. Signed in contributors can track their submissions, have a profile page listing their accepted contributions, and earn a rank.
3. **Reviewer:** approves, edits or rejects pending items. Appointed by the admin.
4. **Admin:** the owner. Everything a reviewer can do, plus managing reviewers, categories and site settings, and running the seeding tool.

Contributor ranks, as a nod to forum culture, are based on the number of accepted contributions: عضو جديد، عضو، عضو نشط، عضو مميز. Reviewers show as مشرف. Exact thresholds are the builder's call.

## 6. Content model

Every piece of user facing text knows its language from day one. Arabic is the source language for entries.

### Entry

The central object. One entry is one site, forum, blog, program, project, group, event or person.

1. Name (Arabic, plus original Latin name if it had one, for example "EGLUG")
2. Slug (stable URL identifier, Latin)
3. Type (one, from the type list)
4. Fields (one or more, from the field list)
5. Section and subsection (where it appears in the forum style index)
6. Countries (zero or more)
7. Years active: start year and end year, each of which may be unknown or approximate ("حوالي ٢٠٠٤"), and end may be "still active"
8. Platform (zero or more, for example vBulletin, phpBB, Drupal, Blogger, مكتوب, IRC)
9. Status: still alive, dead, archived only, unknown
10. Original URLs (one or more domains or addresses it lived at)
11. Story: the main text, in Markdown
12. Screenshots (see below)
13. Archive links: Wayback Machine snapshots, chosen as first capture, last capture, and a few representative ones
14. Related entries, each with a relation kind (made by, part of, successor of, translation of, event of, mentioned in, related)
15. Sources: where the information came from
16. Revision history: every accepted change is kept

### Types (initial list)

منتدى، مدونة، بوابة، موقع شخصي، دليل مواقع، محرك بحث، دردشة وغرف محادثة، بريد وخدمات، برنامج، برنامج ترجمة، مشروع تعريب، توزيعة لينكس، خط عربي، مجموعة مستخدمين أو مجتمع، فعالية (مهرجان، مؤتمر، ورشة)، شخص، مجلة أو نشرة، قناة IRC.

The list is editable by the admin.

### Fields (initial list)

تقنية وبرمجة، برمجيات حرة ولينكس، تعريب وترجمة، دين، رياضة، أدب وشعر، ألعاب، تعليم وطلاب، أسرة ومرأة، أخبار وسياسة، فن وتصميم، موسيقى، أفلام ومسلسلات، كرتون وأنمي، صحة، سفر، تجارة، فكاهة، عام.

Editable by the admin.

### Sections (the forum style index)

Sections group subsections and are what the home page shows. Initial structure:

1. **المجتمعات والنقاش:** منتديات (with subsections per field), دردشة، مجموعات المستخدمين، قوائم بريدية
2. **النشر والمحتوى:** مدونات، مواقع شخصية، مجلات ونشرات
3. **البوابات والخدمات:** بوابات، أدلة مواقع، محركات بحث، بريد وخدمات
4. **البرمجيات والتعريب:** مشاريع التعريب، برامج الترجمة، توزيعات لينكس العربية، برامج، خطوط عربية
5. **الناس والأحداث:** أشخاص، فعاليات

Editable by the admin. An entry appears in exactly one subsection but can be found through all its types, fields, countries, platforms and years.

### Screenshot

Image file, caption, year it shows, source (Wayback snapshot URL, contributor upload, or other), contributor, review state.

### Memory (ذكرى)

A short personal text attached to an entry, shown as a reply under it like a forum thread. Author (name or anonymous), language, date, review state.

### Translation

A translation of one entry's translatable text (name if applicable, story, captions) into one language. It records which revision of the Arabic source it was made from. When the Arabic source changes after that, the translation is marked "needs updating" (بحاجة لتحديث) and still shown with that label. Translations are submitted and reviewed like everything else.

### Exhibit (معرض)

A curated story page (the museum part), for example "بدايات الترجمة الآلية العربية" or "العصر الذهبي للمنتديات". Rich text that embeds entries, screenshots and timelines. Written by the admin and reviewers at first. Translatable.

### Submission

Every public contribution (new entry, edit to an entry, screenshot, memory, translation) is stored as a pending submission with its content, contributor, date, and review state (pending, accepted, rejected, with an optional reviewer note). Accepting a submission applies it and records a revision. Nothing pending is ever shown publicly.

## 7. Languages

1. Arabic is the default language and the source language of every entry (decided by the owner). A new entry may be submitted in any language, but it waits in the review queue, marked "بحاجة لنسخة عربية", until someone (the submitter, a reviewer, or another contributor) writes the Arabic version. It is published with the Arabic as its source and the original submission kept as its first translation. Pending entries needing Arabic are listed on a public "help write Arabic versions" page, showing only the minimal facts needed to write them (name, URL, type), so contributors can pick them up.
2. The interface (menus, buttons, labels, static pages) ships in Arabic and English. The design must allow adding more interface languages later without code changes beyond adding a strings file.
3. Content can be translated into any language. A visitor choosing a language sees translated entries where available, and the Arabic original with a "ساعد في الترجمة" invitation where not.
4. Each entry page shows which languages it exists in, which translations need updating, and a link to translate it.
5. Direction is set per language (RTL for Arabic, Persian, Urdu; LTR for English, French, Turkish and so on), including mixed content inside pages.
6. Numerals: Eastern Arabic numerals (٠١٢٣) by default in the Arabic interface, with a setting to use Western numerals. (My call: Eastern numerals look right for the era; the setting covers readers who prefer Western ones, such as in the Maghreb.)

## 8. Visual design

Chosen direction: **forum index**, in the style of a mid 2000s vBulletin board, cleaned up.

1. **Palette:** steel blue headers with a soft gradient (around `#45678f` to `#2c4a6e`), lighter blue category bars, pale blue gray page background, white content boxes with thin blue gray borders.
2. **Type:** Tahoma for the interface, as the old Arabic web used it, with a free Arabic sans fallback such as IBM Plex Sans Arabic. A Naskh face such as Noto Naskh Arabic for titles and long story text.
3. **Era details, kept tasteful:** small colored section icons, breadcrumbs with `»`, "أضافه" lines, entry counts, a stats box, small 88x31 style badges in the footer, gradient buttons.
4. **Clean:** generous spacing inside tables, readable line lengths for story text, no ads, no animation, no clutter.
5. Responsive: tables collapse into stacked rows on phones.

### Pages

1. **Home:** the forum style index. Each section is a block with its subsections as rows: icon, name, description, child links, entry count, latest accepted addition. Below it a stats box (entries, translations and languages, memories, pending count for reviewers) and recently added entries.
2. **Subsection page:** like a thread list. One row per entry: name, type, years, country, platform, status, number of screenshots and memories. Filters on top for type, field, country, year range, platform, status, and language availability. Sort by name, start year, or recently added.
3. **Entry page:** like a thread. The first post holds the facts box (type, fields, country, years, platform, status, original URLs, archive links), the story, screenshots gallery, related entries, sources, and language availability. Memories follow as replies. Buttons: أضف ذكرى، اقترح تعديلا، أضف لقطة شاشة، ساعد في الترجمة.
4. **Timeline (الخط الزمني):** years from the earliest entry to about 2012, with entries per year, filterable by the same dimensions.
5. **Browse by dimension:** index pages for every type, field, country and platform.
6. **Search:** one box, results with the same filters as the subsection page.
7. **Exhibits:** list and individual exhibit pages.
8. **Submit forms:** new entry, edit suggestion, screenshot upload, memory, translation.
9. **Contributor profile:** rank and accepted contributions.
10. **Review dashboard** (reviewers and admin only): queue of pending submissions by kind, with a side by side view of edits, and accept, edit then accept, or reject with a note.
11. **About, contribution guidelines, takedown requests.**

## 9. Search and findability

1. Arabic normalization applied identically to indexed text and to queries: أ إ آ ٱ become ا، ة becomes ه، ى becomes ي، ؤ and ئ handled consistently, diacritics (تشكيل) and tatweel (ـ) removed. So "منتديات" matches "مُنتدَيات" and "منتـديات".
2. Latin names and domains are searchable too (searching "eglug" or "maktoob" works).
3. Search covers names, alternate names, domains, stories, and translations in the visitor's language.
4. Every filter dimension (type, field, country, years, platform, status) is available on search results.
5. Search works on the static site without a server round trip for the basic case.

## 10. Architecture

All on Cloudflare's free tier.

1. **Public site:** Astro on Cloudflare Pages at a `pages.dev` subdomain. Cloudflare Pages' free plan limits a deployment to about 20,000 files and builds to 20 minutes, which tens of thousands of entries times several languages would exceed. So the site is split (my call):
   1. Prebuilt static pages: home, section and subsection indexes, browse pages for each dimension, timeline, exhibits, static pages.
   2. Rendered on demand and cached at the edge: entry pages and their translations, contributor profiles, and any long tail page. The cache for an entry is purged when a change to it is accepted.
   3. Memories are part of the entry page and appear once its cache is purged.
   4. Each language gets its own URL (for example `/en/entry/eglug`), so translations can be linked and found by search engines. Arabic lives at the root.
   5. Accepted changes should appear within minutes. A forum style instant reply is not required.
2. **Backend API:** a Cloudflare Worker handling submissions, sign in, uploads, the review dashboard, and data export.
3. **Database:** Cloudflare D1, the source of truth for entries, revisions, submissions, translations, users and taxonomy.
4. **Files:** Cloudflare R2 for screenshots and exports.
5. **Bot protection:** Cloudflare Turnstile on all public forms.
6. **Rebuilds:** accepting a submission purges the cache of the affected on demand pages immediately. Changes that affect prebuilt pages (counts, latest additions, new entries in indexes) trigger a site rebuild through a deploy hook, batched so that accepting many items in a row produces one rebuild, and staying well under the free plan's 500 builds a month.
7. **Open data export:** a regular job writes the full public archive (entries, translations, taxonomy, memories, screenshot metadata) as JSON to R2 and offers it for download on the site. Pending and private data is never exported.
8. **Domain portability:** the site's base URL is one configuration value.
9. **Free tier limits:** the design must stay inside free limits for a site with tens of thousands of entries. Screenshots are compressed (for example WebP at a sensible maximum width) to stay within the free storage, which is about 10 GB.

## 11. Seeding tool

A command line tool the admin runs on their own machine. Its output goes into the same review queue as public submissions, marked as seeded.

1. **Input:** a list of domains or URLs, optionally with a suggested type, field and country per line.
2. **For each item:** query the Wayback Machine's capture index for the first and last capture and the number of captures per year.
3. **Pick snapshots:** first, last, and one per active year (capped).
4. **Extract basics** from a representative snapshot: page title, meta description, detected language, platform hints (for example "Powered by vBulletin" footers), with correct handling of `windows-1256` and `ISO-8859-6` pages.
5. **Screenshots:** render chosen snapshots in a headless browser without the Wayback toolbar, compress, and upload.
6. **Create a draft entry** with name, years, original URL, archive links, screenshots and extracted text, ready for the admin to complete and accept.
7. **Discover more:** collect outbound links from the snapshots and add new domains to a candidates list for the admin to review, so the archive grows by following links outward.
8. **Politeness:** rate limiting, retries with backoff, and caching of responses so that runs can be resumed and the Wayback Machine is not hammered.

## 12. Gathering the first content

The owner and I gather together before public launch. Target: a few hundred good entries across all sections.

First sources to mine:

1. The EGLUG pages and their links. Leads already found from its 2004 flyer: فرعونيكس (Egyptian Linux distribution built from scratch), EGLUG's Arabization of Drupal and extra Drupal modules, Arabization of GQView, Arabic translation of the OpenCD guide, the Linux festival at ساقية الصاوي in May 2004, the group's customized Mandrake setup, and its participation in the language engineering conference at Ain Shams University.
2. Arabeyes and other Arabization project pages and their link lists.
3. Archived Arabic directories: the Arabic section of the Open Directory (DMOZ), old Arabic portal directories and link pages.
4. Old "best Arabic sites" lists and rankings from the era.
5. Arabic Wikipedia articles about early Arabic internet services, software and communities.
6. Other Arab Linux user groups and their pages.
7. The seeding tool's discovered links, followed outward.

## 13. Moderation and legal

1. Contribution guidelines in Arabic and English: what belongs, how to cite sources, no personal data about private people.
2. Reviewers remove emails, phone numbers and similar personal details from memories, stories and screenshots before accepting. Screenshots that show such details are blurred or rejected.
3. A takedown request page and process: anyone who owned a site or appears in content can ask for removal; requests go to the review queue with priority.
4. Screenshots and short quotes of public pages are used for historical documentation, always with a link to the source snapshot.
5. No downloads of copyrighted software until the downloads phase, and then only for items whose licence or status allows it, decided per item.
6. **License (decided by the owner):** all text contributions (stories, memories, translations, captions) are published under CC BY-SA 4.0. Every submit form states this, and submitting means agreeing to it. Attribution credits the contributor's name, or "زائر" for anonymous contributions. The open data export carries the same license. Screenshots of third party sites are not covered by the license: the export includes only their metadata and source snapshot links, not the image files.
7. **Removal is real removal (my call).** When a reviewer redacts personal data or accepts a takedown, the content is purged from the current version, from every older revision, from the original submission, and from R2. Revisions keep a note that something was removed and why, without the content.
8. **History visibility (my call):** full revision history is visible to reviewers and the admin only. The public sees "last updated" dates and the list of contributors credited on an entry.
9. **Exports (my call):** only the latest export is kept, overwritten each time, so removed content disappears from it at the next export. Copies already downloaded by others cannot be recalled; the guidelines say so.

## 14. Phases

1. **Foundation and seeding:** data model, database, static site with home, subsection, entry, browse, timeline and search pages in Arabic; admin sign in and review dashboard; the seeding tool; gathering the first few hundred entries. Not public yet.
2. **Public contributions:** public submit forms for entries, edits, screenshots and memories; contributor sign in, profiles and ranks; Turnstile; guidelines and takedown pages. Public launch at the end of this phase.
3. **Languages:** English interface, translation submissions and review, "needs updating" tracking, language filters.
4. **Museum:** exhibits, richer timeline.
5. **Archive files:** downloads, where allowed.

The multilingual data model is built in phase 1 even though translation features arrive in phase 3.

## 15. Left to the builder

1. Exact database schema, API shape and code structure.
2. Choice of libraries for search indexing, Markdown, image processing and the headless browser, provided they meet the requirements above.
3. Sign in mechanism for contributors and reviewers, provided it costs nothing and supports anonymous contributions alongside it.
4. Rank thresholds.
5. Section icon designs and exact colors within the chosen direction.
6. How the static site reads data at build time (direct export from the database or through the API).
7. Rebuild batching interval.

## 16. Calls I made (for the owner to check)

1. Eastern Arabic numerals by default, with a setting for Western numerals.
2. Contributor ranks as described in section 5.
3. Entry appears in exactly one subsection but is findable through every dimension.
4. The initial type, field and section lists in section 6.
5. Phase order in section 14, with public launch at the end of phase 2.
6. Seeded entries go through the same review queue as public ones.
7. Entry pages rendered on demand and cached, indexes prebuilt, because of the free plan limits (section 10).
8. Each language gets its own URL, Arabic at the root.
9. Removal purges content from all revisions, submissions and files; full history visible to reviewers only; only the latest export is kept (section 13).
