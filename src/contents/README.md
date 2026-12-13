# Contents (기록 아카이브)

An archive of every title 애쉬 has finished (webtoon, drama, movie, anime, novel, game, etc.), one record card each, with a rating, a one-line review and a Q&A review. Rarity helpers in `model.js` are kept but no longer shown.

## Upcoming titles
- `status: "upcoming"` titles sit on a separate 출시 예정 shelf with a D-day badge, `releaseDate` and `hype` (기대도, not a rating; no rarity). "다 봤어요" turns one into a normal exhibit.
- Every title with a `releaseDate` shows in Flow's schedule through the `contents` Flow source (`flow.js`); its link opens `#/contents/item:<id>`.

## Data
- One row per title in Supabase `contents_items` (`supabase/contents.sql`), never inside `hub_user_data.payload`.
- Covers: resized to WebP in the browser, cached in IndexedDB (`hub-contents-v1` → `covers`), uploaded to the private `contents-covers` bucket at `<user id>/<cover id>` before the row that points at them.
- Local-first: IndexedDB `hub-contents-v1` → `accounts` holds every row with its last synced base and revision. Sync uses optimistic `revision` checks and the HUB three-way merge; conflicts keep recovery copies.
- Removing a title only sets `deletedAt`; the row stays (the table has no delete grant). Never hard-delete rows or change field meanings; add fields and let `validateItem` fill defaults.
- Backups: registered as the `contents` module backup provider (metadata only, covers stay in Storage).

## Cover search

`coverSearch.js` finds cover candidates in the browser from key-less sources. Wikidata comes first: it searches Korean and English titles, keeps only creative works (no people or places), ranks the chosen kind first, and gives the poster from the English (then Korean) Wikipedia article. The work's English name is then also sent to Apple iTunes Search, AniList and Google Books, and their results are kept only when the name matches the work. A failing source is skipped. A picked image is downloaded and saved like an uploaded cover when its host allows it (CORS), otherwise kept as `coverUrl`.

## Simplified records (2026-10-19)

The editor shows only title, type, rating and one-line review for watched titles, and title, type, release date and memo for 출시 예정 titles (added from their own section). Status, dates, creator, platform and hype are no longer edited but stay stored untouched. The detail view shows "마지막 수정" from `updatedAt`.

## Archive and Q&A reviews (2026-10-21)

The trophy room became a record archive: numbered record cards (No.001 = first recorded) with the upcoming list beside them.
Each record keeps a Q&A review in `item.dialogue`: `{ id, role: "claude" | "guide" | "me", text, at, skipped? }`.
The owner does the Q&A with Claude in the project chat, and Claude appends the entries to the row in `contents_items`
(payload `dialogue` plus `updatedAt`, revision + 1). Built-in questions (`interview.js`) let the owner do it alone in the app.
Stars are SVGs clipped at `24 * fill`, so half a star is exactly half.

## Naver image search and Google link (2026-10-22)

Signed-in users also get Naver image search results first, through the Supabase Edge Function `cover-search`
(`supabase/functions/cover-search/index.ts`, deployed with JWT check). It needs the secrets `NAVER_CLIENT_ID` and
`NAVER_CLIENT_SECRET` (Naver Developers, 검색 API); without them it answers 503 and the other sources still work.
The same function fetches a picked image server-side when its host blocks the browser, so the cover is saved in our
own storage. The "구글" button opens Google Images for the title in a new tab (Google's search API is closed to new
users); a copied image is pasted into the editor with Ctrl+V.

## Drop or paste a cover (2026-10-23)

The editor and an open record take an image dropped anywhere on the dialog or pasted while it is open (`intake.js`):
a file, a copied image, or a picture dragged straight out of Google Images (read from the dragged `<img>` address,
fetched directly, or through the `cover-search` function when the host blocks the browser). Every cover is cut to
3:4 from the centre and shrunk to WebP in `prepareCover`, so no manual resizing is needed.

## Three parts (2026-12-12)

The page is three lists: 출시 예정 (`status: "upcoming"`), 볼 것 · 해볼 것 (`status: "todo"`, new) and 리뷰 (`done`). Each list has a one-line quick add (type popover, title, Enter; 출시 예정 also takes a date, which shows in Flow through `flow.js`). Rows move forward with buttons; moving to 리뷰 sets today's date and opens the record, where stars, date and the one-line review are edited inline. Desktop shows the three lists side by side (two on top, 리뷰 full width below 1400px); phones use tabs. `todo` items never enter the archive numbering or stats. The stats block was removed.

## Cover picker in the record (2026-12-12)

Clicking the cover in an open record opens a picker under it: found candidates (searched as soon as a record without a cover opens), 구글에서 찾기, 붙여넣기 (reads the clipboard, works on phones) and 파일. A pick is applied at once, with 되돌리기. After 구글에서 찾기, coming back to the HUB tab reads the clipboard, so "이미지 복사" in Google is enough (no Ctrl+V); the editor's Google link does the same. The `cover-search` function now also returns Steam's portrait covers for games without any key; Naver stays optional.

## Wide covers (2026-12-13)

Covers are wide (16:9) everywhere. Saved images keep their whole picture (only shrunk to fit 1280x900, WebP 0.82), so wide stills are not cut. Tall or square pictures, including older 3:4 covers, show whole over a blurred copy of themselves. Cards show the cover on top on desktop and a wide thumbnail on the left on phones.

## Magazine edition (2026-12-13)

The page is styled as a printed culture magazine (`magazine.css`, loaded after `contents.css`): a large Playfair Display nameplate with an issue line (No. = item count, date, weekday), a summary line between rules, section kickers (The Reviews / Coming Soon / Reading List), serif Korean type (Noto Serif KR), column rules between review cards, the newest review as a full-width Cover Story with a pull quote, and Coming Soon + Reading List in a right sidebar on wide screens (stacked under 1100px). The record window uses the same paper, serif title and kicker headings. Fonts come from `@fontsource` (woff2 only) via `fonts.css`, so they load only with the Contents chunk. Overrides must use the same `:is(#root .hub-app .ct-room, #root > .ct-layer)` wrapper as `contents.css` to win.

Cover page (2026-12-13, second pass): the masthead is now a full-bleed magazine cover (`MagazineCover`). The most recently edited review with a picture is the photo and the Cover Story (title, one-line review as a quote, stars); the nameplate is sized in container units to span the cover; cover lines on the right show the review count, the next two Coming Soon titles and the first Reading List title (each opens its record); a barcode is drawn from the issue number. Without any picture the cover is dark ink. Filters and search sit in an "In This Issue" bar under it. The in-list feature spread is skipped when its title is already the cover story. Sections carry numbered kickers, a vertical spine runs down the left margin of the board, and a page folio closes the page.
