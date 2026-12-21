# أطلال (Atlal)

ذاكرة الويب العربي القديم. A library and museum of the old Arabic web: forums, blogs, portals, chat sites, directories, software, Arabization projects and early machine translation, ordered historically and heavily categorized.

The design lives in `docs/design/2026-12-20-atlal-design.md`.

## Layout

1. `site/`: the whole website on one Cloudflare Worker (Astro with the Cloudflare adapter). Public pages, the review dashboard, the seeding API and the nightly open data export.
2. `seeder/`: a command line tool you run on your own machine. It turns a list of domains into draft entries with Wayback Machine dates, snapshots and screenshots.
3. `shared/`: code used by both, mainly Arabic search normalization.

## Running locally

Requirements: Node 22.23.4 or newer (26 recommended), pnpm, and Chromium for screenshots.

```sh
pnpm install
cd site
pnpm db:migrate:local
pnpm dev
```

Then open http://localhost:4321. Sign in at `/login` with the local admin button (only shown on localhost when `DEV_LOGIN=1` in `site/.dev.vars`).

`site/.dev.vars` holds local secrets:

```
SESSION_SECRET=long random string
ADMIN_TOKEN=long random string, used by the seeder
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
SITE_PASSWORD=
ADMIN_GITHUB_LOGINS=
DEV_LOGIN=1
```

## Seeding

```sh
cd seeder
pnpm seed run lists/01-eglug-and-arabization.txt
pnpm seed run lists/01-eglug-and-arabization.txt --dry-run
pnpm seed candidates --min 2
pnpm seed export-candidates lists/02-candidates.txt --min 2
```

Each list line is `domain | subsection | type | fields | countries | الاسم العربي | Latin name`. Only the domain is required. The seeder:

1. asks the site whether the domain already exists,
2. reads the Wayback Machine capture index (one capture per year),
3. skips domains first captured in 2012 or later (out of scope),
4. reads one representative snapshot, decoding `windows-1256` and `ISO-8859-6` pages, to get the title, description and platform (vBulletin, phpBB, Drupal, Blogger and so on),
5. creates a draft entry with first, last and yearly archive links,
6. takes up to three screenshots without the Wayback toolbar, converts them to WebP and uploads them,
7. saves every outbound link it saw as a candidate for the next list.

Progress is saved in `seeder/out/state.json`, so a run can be stopped and resumed. Archive responses are cached in `seeder/.cache/`. Requests are spaced out and retried with backoff to be gentle with the Wayback Machine.

By default it talks to the live site at https://atlal.saeed.cool and reads the admin token from `site/.prod.vars` (never committed). Use `--api http://localhost:4321` to seed your local copy instead.

## Deploying to Cloudflare (free plan)

The live site is https://atlal.saeed.cool, one Worker named `atlal` on the `saeed.cool` zone.

```sh
cd site
pnpm exec cf auth login
pnpm run deploy
pnpm db:migrate:remote
```

Storage, all on the free plan with no card needed:

1. `DB`: D1 database `atlal`, the archive itself.
2. `FILES`: D1 database `atlal-files`, screenshots and the open data export, stored in chunks (see `site/src/lib/files.ts`). Swapping this for R2 later only touches that file.
3. `SESSION`: a KV namespace Astro creates.

Secrets live on Cloudflare. The local copy is `site/.prod.vars`, which is never committed: `SESSION_SECRET`, `ADMIN_TOKEN`, `SITE_PASSWORD` (keeps the site private until launch), `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ADMIN_GITHUB_LOGINS` (your GitHub username) and `DEV_LOGIN` (always `0` in production). A value of `pending` means not configured. Change one with `pnpm exec cf workers secrets update`.

The GitHub OAuth app uses the callback URL `https://atlal.saeed.cool/auth/callback`.

## Translating the interface

Interface text lives in `site/src/i18n/`, one JSON file per language, with `ar.json` as the source. To translate, copy it to a new file named after the language code, translate the values, and open a pull request. Details are in `site/src/i18n/README.md`. Entry content is translated on the site itself and reviewed there.

## Running the site

Admins manage announcements, blog posts, the team page (فريق أطلال) and the Discord and GitHub links from the review dashboard at `/admin`. Links show on the site as soon as they are saved.

## Tests

```sh
pnpm -r test
cd site && pnpm exec astro check
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Interface translations happen in this repository; entries and their translations are added and reviewed on the site.

Questions, ideas and memories of the old Arabic web are welcome on [Discord](https://discord.gg/uEmWUKrMrQ).

## Automation

1. **Tests** run on every pull request and on every push to `master`.
2. **Deploy** publishes the site after the tests pass on `master`. It only runs once the repository has the secrets `CLOUDFLARE_API_TOKEN` (a token allowed to edit Workers and D1) and `CLOUDFLARE_ACCOUNT_ID`; until then it skips without failing.
3. **Open data release** publishes a monthly copy of the open data export as a GitHub release. It skips while the site is still private.

## License

The code is released under the GNU Affero General Public License, version 3 or later (see [LICENSE](LICENSE)). If you run a modified copy as a public service, you must share your changes under the same license.

Archive content is published under CC BY-SA 4.0. Screenshots of third party sites are shown for historical documentation and are not covered by that license. The fonts in `site/public/fonts/` are under the SIL Open Font License; their license files sit next to them.
