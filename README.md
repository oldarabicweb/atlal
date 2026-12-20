# أطلال (Atlal)

ذاكرة الويب العربي القديم. A library and museum of the old Arabic web: forums, blogs, portals, chat sites, directories, software, Arabization projects and early machine translation, ordered historically and heavily categorized.

The design lives in `docs/design/2026-12-20-atlal-design.md`.

## Layout

1. `site/`: the whole website on one Cloudflare Worker (Astro with the Cloudflare adapter). Public pages, the review dashboard, the seeding API and the nightly open data export.
2. `seeder/`: a command line tool you run on your own machine. It turns a list of domains into draft entries with Wayback Machine dates, snapshots and screenshots.
3. `shared/`: code used by both, mainly Arabic search normalization.

## Running locally

Requirements: Node 22.19 or newer (26 recommended), pnpm, and Chromium for screenshots.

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

Point it at the deployed site with `--api https://your-site --token YOUR_ADMIN_TOKEN` (or `ATLAL_API` and `ATLAL_TOKEN`).

## Deploying to Cloudflare (free plan)

```sh
cd site
pnpm exec cf auth login
pnpm exec cf deploy
pnpm exec cf d1 migrations apply <DATABASE_ID>
```

The first deploy creates the D1 database, the R2 bucket and the KV namespace automatically. Then set the secrets in the Cloudflare dashboard (or with the `cf` CLI): `SESSION_SECRET`, `ADMIN_TOKEN`, `SITE_PASSWORD` (keeps the site private until launch), `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `ADMIN_GITHUB_LOGINS` (your GitHub username). Create the GitHub OAuth app with the callback URL `https://<your-site>/auth/callback`.

The site runs at `atlal.<your-account>.workers.dev` until a real domain is bought. Set `SITE_URL` when building to change the canonical address.

## Tests

```sh
pnpm -r test
cd site && pnpm exec astro check
```

## License

Archive content is published under CC BY-SA 4.0. Screenshots of third party sites are shown for historical documentation and are not covered by that license.
