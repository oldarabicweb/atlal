# English for أطلال

## Intent

أطلال is Arabic first, and Arabic stays the source text of every entry. English opens the archive to two groups at once: readers outside the Arab world who want to study or remember the old Arabic web, and English speakers who want to contribute. So English covers both the interface and the entries.

## Goals

1. An English reader can browse, read, search and follow the timeline entirely in English.
2. An English speaker can sign in and contribute: suggest a site, add a memory, a screenshot or a correction, and translate an entry.
3. English entry text grows through reviewed community translations, and a translation shows when it has fallen behind the Arabic.
4. English pages are found by search engines and shared links open in the language they were shared in.

## Non goals (for now)

1. Languages other than English. Nothing in the design may make a third language hard to add later.
2. Translating the review dashboard (`/admin`). Reviewers read Arabic.
3. Translating announcements, blog posts, team role titles and memories. They show as written.

## Anti goals

1. Hiding an entry from English pages because nobody has translated it yet.
2. English ever replacing Arabic as the source: an English text is always a translation of a specific Arabic revision.
3. Machine translation shown as if a person wrote it. No automatic translation at all.
4. Breaking any existing Arabic address.

## Approaches

1. **Own addresses under `/en` (chosen).** `atlal.saeed.cool/en/e/eglug` is English, `atlal.saeed.cool/e/eglug` stays Arabic. Links keep their language, search engines index both, and each page is cached separately.
2. Same addresses with the language remembered on the device. Simpler, but shared links open in the reader's last language, search engines only see Arabic, and cached pages could mix languages. Rejected for the long term.
3. A subdomain `en.atlal.saeed.cool`. Same benefits as 1, but sign in would not carry across. Dropped.

Within approach 1 (builder's call, made here): one set of page files. The middleware sees a leading `/en`, records the language for the request, and renders the same page without the prefix. Duplicating every page under `src/pages/en` was rejected because every change would have to be made twice.

## Design

### Addresses and switching

1. Every public and member page exists at its Arabic address and under `/en`. `/en` alone is the English home page.
2. `/en/admin...` redirects to `/admin...`.
3. The header has a language link that opens the same page in the other language, keeping the query string.
4. No automatic redirect by browser language: Arabic stays the front door (my call).
5. Every page carries `hreflang` alternate links to both versions and `html lang` and `dir` set for its language.
6. Sign in, sign out, the password gate and OAuth callbacks keep working from either language and return to the page the person came from, in its language. `safeNext` treats `/en/login`, `/en/logout`, `/en/gate` and `/en/auth` like their Arabic forms.
7. Every internal link goes through one helper that adds the prefix for the current language.
8. Files, the API, `open-data.json` and other machine addresses have no `/en` form.

### Interface text

1. Every interface string of the public and member pages moves into `src/i18n/ar.json` (about 2,000 words across about 30 files today; only 49 strings are there now).
2. `src/i18n/en.json` holds the English. Both files live on GitHub, where translators improve them.
3. A missing English key falls back to Arabic. A check in `pnpm test` lists keys present in `ar.json` but missing from `en.json`, and fails on keys in `en.json` that no longer exist in `ar.json`.
4. Formatting follows the language: Western digits in English (the numerals switch stays for Arabic), English relative times and dates, English labels for statuses, relations and languages.
5. The about page and the privacy page get full English versions (written as part of this work; the privacy page's current English summary becomes the full text).
6. The logo stays the Arabic wordmark. In English the site name is "Atlal" and the tagline "Memory of the old Arabic web" (my call).

### Layout

1. English pages are left to right. The stylesheet moves from physical sides (left, right) to logical ones (start, end) so one stylesheet serves both directions.
2. Arabic text shown inside an English page (an untranslated entry, a memory, a post) is marked `lang="ar" dir="rtl"` and uses the Arabic reading font, and the reverse for English text inside Arabic pages.

### Taxonomy

1. Sections, subsections and tags already have English names in the database and use them on English pages.
2. Subsections get a `description_en` column (new migration), filled in English for the existing ones.

### Entries in English

1. If an entry has an English text, the English page shows its English name, summary and story.
2. If not, the English page shows the Latin name as the title when there is one (else the Arabic name), then the Arabic summary and story marked as Arabic, with a notice "Not translated yet" and a link to translate it.
3. Lists, search results and the timeline on English pages use the same rule for names and summaries.
4. An English text whose `source_rev` is behind the entry's current revision shows a notice that the Arabic has changed since it was translated, on both the entry page and in the translate form.
5. Search already indexes every language's text, so English words find entries in both languages.

### Translating an entry

1. Each entry page (in both languages) has a "Translate into English" form among the contribution forms, for signed in members who are not blocked. It is prefilled with the current English text if one exists, and shows the Arabic beside it for reference.
2. Fields: name, summary, story. The same length limits and pending cap as other contributions apply.
3. Submitting creates a `translation` submission (the type already exists) carrying the text and the Arabic revision it was made from.
4. The review dashboard shows translations in the queue with the Arabic and the proposed English side by side. Accepting writes `entry_texts` for `en` with that `source_rev`, reindexes search and clears the cache for the entry. Rejecting works like other rejections, with the reason shown to the member.
5. The contributor is credited on their page and counts toward the contributors list like other accepted work.
6. The translate form is built for any language code, but only English is offered for now.
7. A site suggested in English keeps today's rule (accepted with the "needs an Arabic version" mark). On acceptance its text is also saved as the entry's English text, so English pages show it as English right away (my call).

### Caching

Both language versions of a page use the same cache tags, so existing invalidation clears both. Cached pages are keyed by address, so languages never mix.

## Left to the builder

1. The exact key names in the dictionaries, as long as they are grouped by page or area.
2. The wording of the English interface, keeping the forum tone of the Arabic.
3. The order of work, as long as Arabic pages keep working at every commit.
