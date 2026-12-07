/* =========================================================
   CLOUD SYNC ADAPTER BOUNDARY (Future Auth & Cloud Sync)
   Layer 1 — Drop-in seam for Firebase / Supabase Auth + Sync.
   Currently runs in local-first guest mode; when Auth is
   added, implement pull/push/realtime presence here without
   modifying UI feature modules.
   ========================================================= */

export const SyncAdapter = {
  isAuthenticated() { return false; },
  getUser() { return null; },
  onLocalWrite(/* table, op, payload */) {
    // Future: queue or push incremental mutation to cloud store
  },
  async pull() {
    return null;
  },
  async pushSnapshot(/* snapshot */) {
    return false;
  }
};
