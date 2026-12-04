import { accountClient } from "../accountSync.js";

const timeout = () => AbortSignal.timeout(20000);

// The account's single row in `cafe_saves` (supabase/cafe.sql). Checking for changes asks only for the revision.
export function cafeCloud(userId) {
  const table = () => accountClient.from("cafe_saves");
  return {
    async revision() {
      const { data, error } = await table().select("revision").eq("user_id", userId).maybeSingle().abortSignal(timeout());
      if (error) throw error;
      return data ? data.revision : null;
    },
    async read() {
      const { data, error } = await table().select("payload,revision").eq("user_id", userId).maybeSingle().abortSignal(timeout());
      if (error) throw error;
      return data;
    },
    async write(save, revision) {
      const value = { payload: save, revision: revision + 1 };
      const query = revision
        ? table().update(value).eq("user_id", userId).eq("revision", revision)
        : table().insert({ ...value, user_id: userId });
      const { data, error } = await query.select("revision").maybeSingle().abortSignal(timeout());
      if (error?.code === "23505" || (!error && !data)) throw Object.assign(new Error("다른 기기의 저장을 다시 확인합니다."), { code: "CAFE_CONFLICT" });
      if (error) throw error;
      return data.revision;
    },
  };
}
