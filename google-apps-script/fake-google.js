// Runs Code.gs in Node against in-memory sheets, so it can be tested without
// touching the guild's real one. Not part of the Apps Script project.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";

export function startScript({ properties = {}, fetch = () => { throw new Error("No network in tests."); } } = {}) {
  const sheets = new Map(), cache = new Map(), props = new Map(Object.entries(properties)), fetched = [];
  const makeSheet = () => {
    const rows = [];
    return {
      rows,
      getLastRow: () => rows.length,
      setFrozenRows() {},
      appendRow: (row) => rows.push([...row]),
      deleteRows: (from, count) => rows.splice(from - 1, count),
      getDataRange: () => ({ getValues: () => (rows.length ? rows.map((row) => [...row]) : [[""]]) }),
      getRange: (row, column, height, width) => ({
        setValues(values) {
          if (values.length !== height || values.some((line) => line.length !== width)) throw new Error("The data does not match the range.");
          values.forEach((line, y) => {
            const target = (rows[row - 1 + y] ||= []);
            line.forEach((value, x) => { target[column - 1 + x] = value; });
          });
        },
      }),
    };
  };
  const store = { getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)) };
  const scriptCache = { get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), removeAll: (keys) => keys.forEach((k) => cache.delete(k)) };
  const context = vm.createContext({
    console,
    SpreadsheetApp: { openById: () => ({
      getSheetByName: (name) => sheets.get(name) || null,
      insertSheet: (name) => { sheets.set(name, makeSheet()); return sheets.get(name); },
    }) },
    PropertiesService: { getScriptProperties: () => store },
    CacheService: { getScriptCache: () => scriptCache },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      getUuid: randomUUID, sleep() {},
      DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
      computeDigest: (_, value) => [...createHash("sha256").update(value, "utf8").digest()].map((byte) => (byte > 127 ? byte - 256 : byte)),
    },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
    UrlFetchApp: { fetch: (url, options) => {
      fetched.push({ url, options });
      const [status, body] = fetch(url, options);
      return { getResponseCode: () => status, getContentText: () => JSON.stringify(body) };
    } },
  });
  vm.runInContext(readFileSync(new URL("./Code.gs", import.meta.url), "utf8"), context);
  return {
    sheets, props, fetched,
    run: (name) => context[name](),
    get: () => JSON.parse(context.doGet().text),
    post: (body) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body) } }).text),
  };
}
