# Lingo 잠금화면 (Android)

A small Android app for 애쉬's Galaxy phone: when the screen turns on, it shows
Japanese word cards from a chosen HUB word book over the lock screen. The close
button appears only after the back of every card has been seen.

- Reads HUB data only (lingo_decks: word books + favorites/progress row). It never
  writes to Supabase. Words come from the same built-in dictionary
  (`src/lingo/dict/words.json`, bundled as an asset).
- Login: the app opens `public/lingo-app-login.html` with a PKCE challenge; after
  Google sign-in Supabase returns to the HUB root, where an inline script in
  `index.html` passes the code back to the app (`hublingo://auth`).
- Data refresh: revision check first, full rows only on change; on app open and at
  most every 6 hours after an unlock. The lock card itself never uses the network.
- Safety: Home always works (no kiosk mode), hold "길게 눌러 닫기" 2 s, notification
  "끄기"/"오늘은 쉬기", any error closes the card, two failures in a row switch the
  feature off. No sound at all.
- Build: `.github/workflows/android.yml` builds on pushes touching `android/` and
  uploads `lingo-lock.apk` to the `lingo-lock` release. The signing key is in the
  repo on purpose (personal sideloaded app) so every build updates in place.
