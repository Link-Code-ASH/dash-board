# DASH BOARD (HUB)

Personal daily-life dashboard: routines/scores, schedule, memos (Dashboard), a Notion-like document workspace (Mindfold), and settings/sync/backup (Vault).

- Stack: React 19 + Vite 7, plain JS/JSX. `src/App.jsx` uses `h = React.createElement` instead of JSX; keep that style there. Mindfold (`src/mindfold/`) uses JSX and Tiptap 3.
- Data: Supabase with Google sign-in (`src/accountSync.js`). Dashboard data lives in `hub_user_data.payload`; Mindfold in `mindfold_workspaces` / `mindfold_pages`, Contents (trophy room) in `contents_items` + `contents-covers` bucket (`supabase/*.sql`). Writes use optimistic `revision` checks.
- Commands: `npm run dev`, `npm run build`, `npm test` (node:test, `tests/`).
- Deploy: pushing to `main` tests, builds and publishes to GitHub Pages (`.github/workflows/deploy.yml`).
- No branches: the owner dislikes them (they show up in GitHub Desktop). Commit on `main` and push to `main` after `npm test` and `npm run build`. If your session was handed a work branch (e.g. `claude/...`), do not push it; push your commits with `git push origin HEAD:main` instead.
- UI text is a Korean/English mix; the owner communicates in Korean.
- Codex also works on this repo: follow `AGENTS.md` (pull latest main first, protect stored data).
