import { advance, catchUp, newSave, preferred, validateSave } from "./model.js";

// One live save per account. Every action goes through `act`, is stored on this device first (IndexedDB) and then
// sent to the account row with an optimistic revision. The game never writes just because time passed: money is
// always derived from the last saved moment (`save.at`), so loading or watching never overwrites anything.
const RECOVERY_LIMIT = 5;
const clone = (value) => structuredClone(value);

export function createCafeStore(owner, { storage, cloud, lock, now = () => Date.now() }) {
  let active = true;
  let record = null; // { save, revision, dirty, fresh, recovery }
  let state = { save: null, ready: false, status: "카페 여는 중…", welcome: null };
  const listeners = new Set();
  const check = () => { if (!active) throw new Error("계정이 바뀌어 작업을 멈췄습니다."); };
  const emit = (patch) => {
    if (!active) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const persist = async () => { check(); await storage.write(owner, clone(record)); };
  let timer = null;
  const persistSoon = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; persist().catch((error) => emit({ status: `이 기기 저장 실패: ${error.message}` })); }, 800);
  };
  const keep = (save, reason) => {
    record.recovery = [...(record.recovery || []), { at: new Date(now()).toISOString(), reason, save: clone(save) }].slice(-RECOVERY_LIMIT);
  };
  // Leaving the page for a while counts as time away (capped), not as live time.
  const resume = () => {
    const away = catchUp(record.save, now());
    if (away.away < 60000) return null;
    record.save = away.save;
    // Worth a welcome card when the shop earned something or you were gone a while (ovens and orders may be waiting).
    return away.gained > 0 || away.away >= 5 * 60000 ? { away: away.away, gained: away.gained } : null;
  };
  const guarded = async (action) => {
    try { return await lock(owner, async () => { check(); return action(); }); }
    catch (error) { emit({ status: `저장 확인 필요: ${error.message || "연결 실패"}` }); throw error; }
  };

  const api = {
    getSnapshot: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    dispose: () => { clearTimeout(timer); active = false; listeners.clear(); },
    load: () => guarded(async () => {
      const stored = await storage.read(owner);
      check();
      record = stored
        ? { save: validateSave(stored.save), revision: Number.isInteger(stored.revision) ? stored.revision : 0,
            dirty: !!stored.dirty, fresh: !!stored.fresh, recovery: Array.isArray(stored.recovery) ? stored.recovery : [] }
        : { save: newSave(now()), revision: 0, dirty: false, fresh: true, recovery: [] };
      const welcome = record.fresh ? null : resume();
      emit({ save: record.save, ready: true, welcome, status: cloud ? "계정 확인 중…" : "이 기기에 저장 · 로그인하면 폰과 PC가 이어집니다." });
    }),
    // Apply a game action (a pure function of the save). It never waits for the network: the change shows at once
    // and is written to this device a moment later (taps come in bursts).
    act: (transform) => {
      if (!record) throw new Error("아직 불러오는 중입니다.");
      const next = validateSave(transform(record.save, now()));
      record = { ...record, save: next, dirty: true, fresh: false };
      emit({ save: next });
      persistSoon();
      return next;
    },
    // Coming back to the page: count the time away and say what was earned.
    wake: () => {
      if (!record || record.fresh) return;
      const welcome = resume();
      if (!welcome) return;
      emit({ save: record.save, welcome });
      persistSoon();
    },
    flush: () => { clearTimeout(timer); timer = null; return record && active ? persist() : Promise.resolve(); },
    dismissWelcome: () => emit({ welcome: null }),
    sync: () => guarded(async () => {
      if (!cloud || !record) return;
      for (let attempt = 0; attempt < 3; attempt++) {
        const remoteRevision = await cloud.revision();
        check();
        if (remoteRevision === null) {
          if (record.fresh && !record.dirty) { emit({ status: "계정에 연결됨" }); return; }
        } else if (remoteRevision !== record.revision) {
          const row = await cloud.read();
          check();
          if (!row) continue;
          const remote = validateSave(row.payload);
          if (record.fresh && !record.dirty) {
            record = { ...record, save: remote, revision: row.revision, dirty: false, fresh: false };
            const welcome = resume();
            await persist();
            emit({ save: record.save, welcome, status: "계정에 동기화됨" });
            return;
          }
          const mine = record.dirty ? record.save : advance(record.save, record.save.at);
          if (preferred(mine, remote, now()) === remote) {
            if (record.dirty) keep(record.save, "other-device-ahead");
            record = { ...record, save: remote, revision: row.revision, dirty: false };
            resume();
            await persist();
            emit({ save: record.save, status: "다른 기기의 카페를 불러왔습니다." });
            return;
          }
          keep(remote, "this-device-ahead");
          record = { ...record, revision: row.revision, dirty: true };
        } else if (!record.dirty) {
          emit({ status: "계정에 동기화됨" });
          return;
        }
        await persist();
        try {
          const sent = clone(record.save);
          const revision = await cloud.write(sent, record.revision);
          check();
          // Only clear `dirty` when nothing changed while the write was in flight.
          record = { ...record, revision, dirty: record.save.at !== sent.at || record.save.cash !== sent.cash, fresh: false };
          await persist();
          emit({ status: "계정에 동기화됨" });
          return;
        } catch (error) {
          if (error.code !== "CAFE_CONFLICT") throw error;
        }
      }
      throw new Error("다른 기기에서 저장 중입니다. 잠시 후 다시 시도합니다.");
    }),
    exportBackup: () => guarded(async () => ({ version: 1, cafe: clone(record?.save), recovery: clone(record?.recovery || []) })),
    restoreBackup: (payload) => guarded(async () => {
      const save = validateSave(payload?.cafe);
      keep(record.save, "before-restore");
      record = { ...record, save, dirty: true, fresh: false };
      await persist();
      emit({ save });
    }),
  };
  return api;
}
