import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useHubRuntime } from "../hub/context.jsx";
import { registerBackupProvider } from "../hub/moduleRegistry.js";
import { createLingoStore } from "./store.js";
import { localStorageAdapter, accountLock } from "./storage.js";
import { cloudAdapter } from "./cloud.js";
import { clearGoogleToken } from "./google.js";
import { compactChanges, composeDecks, expandDictionary, routeChanges } from "./builtin.js";

// The built-in dictionary is a few MB, so it is fetched only when the Japanese
// screen opens, once per page, and comes from the app's own files (not Supabase).
let dictionary = null;
const loadDictionary = () => dictionary ||= import("./dict/words.json")
  .then((module) => expandDictionary(module.default))
  .catch((error) => { dictionary = null; throw error; });

const Context = createContext(null);
export const useLingo = () => useContext(Context);
const initial = { decks: [], ready: false, status: "계정 확인 중…", recoveryCount: 0 };
const noSubscribe = () => () => {};

function AccountLingo({ userId, loading, children }) {
  const [store, setStore] = useState(null);
  useLayoutEffect(() => {
    if (loading) return;
    const next = createLingoStore(userId || "local", {
      storage: localStorageAdapter, cloud: userId ? cloudAdapter(userId) : null, lock: accountLock,
    });
    setStore(next);
    return () => { next.dispose(); clearGoogleToken(); };
  }, [userId, loading]);
  const snapshot = useSyncExternalStore(store?.subscribe || noSubscribe, store?.getSnapshot || (() => initial));
  useEffect(() => {
    if (!store) return;
    let running = false;
    const sync = async () => {
      if (running) return;
      running = true;
      try { await store.sync(); } catch { /* Store exposes the error and keeps pending edits. */ }
      finally { running = false; }
    };
    store.load().then(sync).catch(() => {});
    const unregister = registerBackupProvider({ id: "lingo", exportBackup: store.exportBackup,
      restoreBackup: async (value) => { await store.restoreBackup(value); void sync(); } });
    // Background tabs skip the poll; focus/visibility triggers a sync when the user returns.
    const timer = setInterval(() => { if (document.visibilityState !== "hidden") void sync(); }, 30000);
    const onVisible = () => { if (document.visibilityState === "visible") void sync(); };
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVisible);
    return () => { unregister(); clearInterval(timer); window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync); document.removeEventListener("visibilitychange", onVisible); };
  }, [store]);
  const [builtin, setBuiltin] = useState(null);
  const [builtinState, setBuiltinState] = useState("idle");
  const loadBuiltin = useCallback(() => {
    if (builtinState === "loading" || builtinState === "ready") return;
    setBuiltinState("loading");
    loadDictionary().then((value) => { setBuiltin(value); setBuiltinState("ready"); })
      .catch(() => setBuiltinState("failed"));
  }, [builtinState]);
  // Once the dictionary is here, stored pool words that the dictionary already
  // holds unchanged move out of the big pool row (after pulling the newest cloud copy).
  useEffect(() => {
    if (!store || !builtin) return;
    let alive = true;
    (async () => {
      try { await store.load(); await store.sync(); } catch { return; }
      if (!alive) return;
      try { await store.changeMany(compactChanges(builtin)); await store.sync(); } catch { /* store shows the error */ }
    })();
    return () => { alive = false; };
  }, [store, builtin]);
  const decks = useMemo(() => composeDecks(snapshot.decks, builtin), [snapshot.decks, builtin]);
  const changeMany = async (changes) => {
    // Until the dictionary is loaded, pool changes touch only the stored pool row.
    const decks = await store.changeMany(routeChanges(changes, builtin));
    void store.sync().catch(() => {});
    return decks;
  };
  const change = async (id, transform) => (await changeMany([{ id, transform }]))[0];
  const ready = snapshot.ready && builtinState !== "loading";
  const status = builtinState === "failed" ? `${snapshot.status} · 기본 단어를 불러오지 못했습니다` : snapshot.status;
  return <Context.Provider value={{ ...snapshot, decks, ready, status, store, change, changeMany, userId, loadBuiltin }}>{children}</Context.Provider>;
}

export default function LingoProvider({ children }) {
  const { account } = useHubRuntime();
  const userId = account.user?.id || null;
  return <AccountLingo key={`${account.loading ? "loading" : "ready"}:${userId || "local"}`} userId={userId} loading={account.loading}>{children}</AccountLingo>;
}
