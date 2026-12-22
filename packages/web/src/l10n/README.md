# Localization

The web UI's strings are react-intl messages (ICU message format). The UI language follows the device, as in the existing Bloom Reader, which has no language setting.

## Where the strings come from

This app is set up for Crowdin, but it pushes nothing to Crowdin yet.

- **The existing Bloom Reader's strings** are only read. `existing-bloom-reader/<language>.xml` holds that app's Android `strings.xml` for each language, exported from its Crowdin file (id 67 in the `sil-bloom` project, in the Crowdin branch `master`) by `scripts/exportExistingStrings.mts` (`vp run export-strings` in `packages/web`, with `BLOOM_CROWDIN_TOKEN` set). The script only requests exports and downloads them; it changes nothing on Crowdin. Nothing is added to the existing Bloom Reader or to its repository.
- At build time, `scripts/androidStringsToIcu.mts` converts each XML file into react-intl messages (the Vite plugin in `vite.config.ts` runs it). It undoes Android's escapes, maps `%1$s` to `{1}` and Android plurals to ICU plurals, drops markup, and skips strings marked `translatable="false"`. The message ids are the Android string names, such as `get_more_books`.
- **New strings**, the ones that only this app needs, live in this repo as ICU messages in `strings.en.json`, in Chrome JSON (`{ "id": { "message", "description" } }`), English only. Their ids start with `app.`; an Android resource name cannot contain a dot, so they can never clash with the existing Bloom Reader's ids.
- Nothing is uploaded to Crowdin until the app is close to publishing. Then the app gets a Crowdin file of its own (see "The cutover" below).

Both sets load into one react-intl message table (`messages.ts`). A language's missing strings show in English.

## Choosing the language

`matchLocale.ts` in `packages/shared/src/i18n` walks `navigator.languages` in order. It tries each tag as it is, then without its region (`fr-CA` → `fr`), and either form through the alias table in `languages.json` (`in` → `id`, `fa-AF` → `prs`, `ps` → `pbu`, `zh` → `zh-Hans`; the existing Bloom Reader copies its folders to `values-in`, `values-fa-rAF`, `values-ps-rAF` and `values-zh`, and this app takes Pashto for any `ps` tag, not only `ps-AF`). When nothing matches, the UI is English. `setUpUiLanguage` in `messages.ts` sets `<html lang dir>` from the result when the app starts; Dari (`prs`) and Pashto (`pbu`) are right to left.

bloom-player and Bloom Library choose their own UI language from `navigator.language`, so they follow the device too. Neither takes the language as a URL parameter, and the existing Bloom Reader passes them none. On iOS, `CFBundleLocalizations` in `packages/mobile/app.config.js` lists the shipped languages, which WKWebView needs before it reports the device's language.

## Which languages ship

`languages.json` lists them, with each one's Crowdin language id: the 15 languages that the existing Bloom Reader ships. Every language is bundled into the app, because the app has to work offline. The export takes all translations, approved or not, as the existing Bloom Reader's download script does.

To add a language, add it to `languages.json` and run the export.

## Tests

`messages.test.ts` checks that every id the code uses has an English message, and that every message in every language parses as ICU with the English message's placeholders. `matchLocale.test.ts` checks the language choice, and `scripts/androidStringsToIcu.test.ts` checks the converter on a small `strings.xml`.

## The cutover

When the app is close to publishing:

1. Ask a Crowdin manager to create the app's own file in the `sil-bloom` project, such as `BloomReader/strings.json` (Chrome JSON), and add a `crowdin.yml` with upload and download scripts, as bloom-player has.
2. Move the existing Bloom Reader's strings that the app uses into `strings.en.json`, keeping their ids, beside the `app.` strings. `strings.en.json` is then the one English source file that is uploaded to Crowdin. Seed its translations from file 67 by translation-memory pre-translation.
3. Make the download script write `strings.<language>.json` beside `strings.en.json`, load those in place of `existing-bloom-reader/*.xml`, and delete the XML files, the export script and the converter.
4. Decide, with the translators' progress in front of you, which languages ship and whether to ship only approved translations.
