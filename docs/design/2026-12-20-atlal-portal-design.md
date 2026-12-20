# أطلال: portal home, announcements, blog, team, community links

Date: 2026-12-20
Status: approved by the owner

## Intent

Make the home page a portal in the style of mid 2000s vBulletin portal pages: the forum index stays in the middle, and the side columns carry announcements, the project blog, community links and credits. Give the people behind أطلال a credits page. Prepare for a Discord server and a GitHub organization.

## Decisions

1. **Home layout:** three columns on wide screens. Start side (right in Arabic): announcements, latest blog posts. Middle: the forum index and latest entries, unchanged. End side (left): join us (Discord, GitHub), stats, team, latest additions. On narrow screens the side columns stack under the middle one.
2. **Posts:** one content type with two kinds. Announcements are short, can be pinned, and a pinned announcement can show as a thin banner on every page. Blog posts are longer and listed at `/blog`. Both have their own page at `/posts/<slug>`, are written by admins in Markdown from the dashboard, and can be drafts.
3. **Community links:** Discord and GitHub links are site settings edited from the dashboard. Each icon appears only when its link is set, in the header, the footer and the join us box. No redeploy needed.
4. **Team page `/team` (فريق أطلال):** grouped by level. Admins and reviewers come from site roles automatically. Developers, translators, designers and others are added by hand from the dashboard with a role title and an optional link, because many will contribute through GitHub and never sign in. Contributors are listed automatically by accepted contributions. A short version shows in the sidebar.
5. **Translations (decided by the owner):** interface strings live as files in the repository (`site/src/i18n/<lang>.json`) and are translated through pull requests to the GitHub organization. Entry content is translated on the site and reviewed in the normal queue (phase 3).
6. **Caching:** any change to posts, team or settings clears the cached list pages, so it shows at once.

## Calls I made

1. Posts and announcements share one table and one page template.
2. Settings are a small key and value table, so new links (for example a Telegram or X account later) need no schema change.
3. The interface string mechanism is set up now and used by the layout and the new features. Moving every existing page's text into the string files is part of phase 3, before English is added.
