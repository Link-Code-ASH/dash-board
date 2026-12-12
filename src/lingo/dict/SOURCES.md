# Built-in Japanese dictionary sources

`words.json` rows 1–5,000 are 애쉬's own word pool (imported 2026-10, moved here 2026-12-12).

Rows after that (added 2026-12-12) were selected and filled like this:
- Word list, readings and part-of-speech hints: JMdict (EDRDG, CC BY-SA 4.0) and frequency ranks from
  FrequencyWords / OpenSubtitles 2018, Leipzig Corpora, Tatoeba and Wiktionary, via the `@langle/ja`
  npm package (CC BY-SA 4.0). Words were ordered by how often they appear in film/TV subtitles.
- JLPT levels: "egg rolls JLPT 10k v3" list via `@polyglot-bundles/ja-jlpt-syllabi` (MIT); N5/N4 split
  by frequency. Words outside that list are labelled `N0` (HUB's own label for beyond-N1 vocabulary).
- Korean meanings, example sentences, translations, 특성 groups and Korean 한자 훈음: written by Claude.
- Example readings: kuromoji (IPADIC) with the headword's dictionary reading.

The added data is shared under CC BY-SA 4.0, like its JMdict-derived parts.

`level` (1–10): every row ranked by the best of three signals (subtitle frequency rank, the word's JLPT
level mapped to an approximate rank, JMdict frequency band), unranked words last, by JMdict
and cut into ten equal parts. The app shows it instead of JLPT.
