# Contributing to أطلال

Thank you for helping preserve the old Arabic web. There are three ways to help, and only the last one needs this repository.

1. **Add a site or a memory.** Use "أضف موقعا" (Add a site) on the site. Every submission is reviewed before it is published.
2. **Translate an entry.** Entry stories are translated on the site, on each entry page, and reviewed there.
3. **Improve the interface or the code.** That happens here.

To ask a question or talk an idea through first, join us on [Discord](https://discord.gg/uEmWUKrMrQ).

## Interface translations

Interface text lives in `site/src/i18n/`. See [site/src/i18n/README.md](site/src/i18n/README.md). Small fixes can be made directly in the GitHub editor and sent as a pull request.

## Code

1. Install Node 22.23.4 or newer and pnpm, then run `pnpm install`.
2. Follow "Running locally" in the [README](README.md).
3. Run `pnpm -r test` before opening a pull request. The same tests run automatically on every pull request.

Keep changes focused, one topic per pull request. Interface text never goes directly in a page: add a key to both `ar.json` and `en.json` instead. A test enforces this.

## Content rules

1. Scope: sites, communities and software that started before 2012.
2. Arabic is the source text. A submission in another language is accepted and marked as needing an Arabic version.
3. Archive content is published under CC BY-SA 4.0. By submitting, you agree to that license.

## License

By contributing code you agree that it is released under the GNU Affero General Public License, version 3 or later, as described in [LICENSE](LICENSE).
