# Interface translations

Every piece of interface text (menus, buttons, labels) lives in one JSON file per language. `ar.json` is the source and `en.json` is the English version.

## Fixing a translation

1. Find the key in `en.json` (search for the English text you saw on the site).
2. Change the value only. Keep the key as it is.
3. Keep placeholders in braces such as `{name}` or `{count}` exactly as they appear in `ar.json`.
4. Open a pull request. The tests check that every placeholder survived and that no key exists in `en.json` without one in `ar.json`.

If you are not comfortable editing files, open an issue with the "Interface translation" form instead.

## Adding a language

Copy `ar.json` to `<code>.json` (for example `fr.json`), translate the values and keep the keys unchanged, then open a pull request. A new language also needs a small change in `site/src/lib/lang.ts` to add its address prefix; a maintainer can do that part.

## Entry content

The stories of sites and programs are not translated here. That happens on the site itself, where each translation is reviewed before it is published.
