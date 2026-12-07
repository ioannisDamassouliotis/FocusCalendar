/* =========================================================
   STORAGE (IndexedDB — focusEventsDB v5)
   Layer 1 — Local-first database repository.
   Tables: events, subjects, sessions, settings, exams,
           templates, stickers.
   ========================================================= */
import { settings, ui } from "../state.js";
import { toast } from "../utils.js";
import { SyncAdapter } from "./sync.js";

const DB_NAME = "focusEventsDB";
const DB_VERSION = 5;
let dbPromise = null;
let saveWarned = false;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise(function (resolve, reject) {
    if (!window.indexedDB) { reject(new Error("IndexedDB unavailable")); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = function () {
      const db = req.result;
      if (!db.objectStoreNames.contains("events")) {
        db.createObjectStore("events", { keyPath: "id" }).createIndex("date", "date", { unique: false });
      }
      if (!db.objectStoreNames.contains("subjects")) {
        db.createObjectStore("subjects", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("sessions")) {
        const os = db.createObjectStore("sessions", { keyPath: "id" });
        os.createIndex("date", "date", { unique: false });
        os.createIndex("eventId", "eventId", { unique: false });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("exams")) {
        db.createObjectStore("exams", { keyPath: "id" }).createIndex("date", "date", { unique: false });
      }
      if (!db.objectStoreNames.contains("templates")) {
        db.createObjectStore("templates", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("stickers")) {
        db.createObjectStore("stickers", { keyPath: "id" });
      }
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror   = function () { reject(req.error); };
  });
  return dbPromise;
}

function run(table, mode, fn) {
  return openDB().then(function (db) {
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(table, mode);
      const req = fn(tx.objectStore(table));
      tx.oncomplete = function () { resolve(req ? req.result : undefined); };
      tx.onerror = tx.onabort = function () { reject(tx.error); };
    });
  });
}

export const Store = {
  all:     function (t)       { return run(t, "readonly",  function (os) { return os.getAll(); }); },
  put:     function (t, rec)  { return run(t, "readwrite", function (os) { return os.put(rec); }); },
  remove:  function (t, id)   { return run(t, "readwrite", function (os) { return os.delete(id); }); },
  putMany: function (t, list) { return run(t, "readwrite", function (os) { list.forEach(function (r) { os.put(r); }); return null; }); }
};

export function saveTo(table, obj) {
  SyncAdapter.onLocalWrite(table, "put", obj);
  if (!ui.storageOk) return;
  Store.put(table, obj).catch(function () {
    if (!saveWarned) {
      saveWarned = true;
      toast("⚠️ Couldn't save to this browser's storage.", "break");
    }
  });
}

export function saveMany(table, list) {
  if (!list || !list.length) return;
  SyncAdapter.onLocalWrite(table, "putMany", list);
  if (!ui.storageOk) return;
  Store.putMany(table, list).catch(function () {});
}

export function removeFrom(table, id) {
  SyncAdapter.onLocalWrite(table, "remove", id);
  if (!ui.storageOk) return;
  Store.remove(table, id).catch(function () {});
}

export function save(rec) {
  saveTo("events", rec);
}

export function saveSetting(key, value) {
  settings[key] = value;
  saveTo("settings", { key: key, value: value });
}

export function loadAllFromDB() {
  return Promise.all([
    Store.all("subjects"),
    Store.all("sessions"),
    Store.all("settings"),
    Store.all("events"),
    Store.all("exams"),
    Store.all("templates"),
    Store.all("stickers")
  ]);
}
