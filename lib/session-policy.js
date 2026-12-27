import fs from "node:fs";
import path from "node:path";

const VERSION = 2;
const MAX_ID = 200;

function isUsableSessionId(value) {
  if (typeof value !== "string") return false;
  const id = value.trim();
  if (!id || id.length > MAX_ID) return false;
  return id !== "__proto__" && id !== "prototype" && id !== "constructor";
}

export function isValidSessionId(value) {
  return isUsableSessionId(value);
}

function cleanSessionId(value) {
  if (!isUsableSessionId(value)) throw new TypeError("invalid sessionId");
  return value.trim();
}

function emptyDocument() {
  return { version: VERSION, sessions: Object.create(null) };
}

export function policyFilePath(dshHome) {
  return path.join(String(dshHome || ""), "dsh-purge", "session-policy.json");
}

function normalizeRecord(raw) {
  return { purgeEnabled: !raw || raw.purgeEnabled !== false };
}

export function loadSessionPolicy(dshHome) {
  const doc = emptyDocument();
  let file;
  try {
    file = JSON.parse(fs.readFileSync(policyFilePath(dshHome), "utf8"));
  } catch {
    return doc;
  }
  if (!file || typeof file !== "object" || Array.isArray(file)) return doc;
  const sessions = file.sessions;
  if (!sessions || typeof sessions !== "object" || Array.isArray(sessions)) return doc;
  for (const [sessionId, raw] of Object.entries(sessions)) {
    if (!isUsableSessionId(sessionId)) continue;
    const record = normalizeRecord(raw);
    if (record.purgeEnabled) continue;
    doc.sessions[sessionId] = record;
  }
  return doc;
}

function atomicWriteJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(temp, "w");
  try {
    fs.writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    try { fs.fsyncSync(fd); } catch { /* ignore */ }
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.renameSync(temp, filePath);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { /* ignore */ }
    throw error;
  }
}

function saveSessionPolicy(dshHome, doc) {
  const sessions = {};
  for (const [sessionId, raw] of Object.entries(doc.sessions || {})) {
    if (!isUsableSessionId(sessionId)) continue;
    const record = normalizeRecord(raw);
    if (record.purgeEnabled) continue;
    sessions[sessionId] = record;
  }
  atomicWriteJson(policyFilePath(dshHome), { version: VERSION, sessions });
}

export function getSessionPolicy(dshHome, sessionId) {
  if (!isUsableSessionId(sessionId)) return { purgeEnabled: true };
  const record = loadSessionPolicy(dshHome).sessions[sessionId.trim()];
  return normalizeRecord(record);
}

export function isPurgeEnabled(dshHome, sessionId) {
  return getSessionPolicy(dshHome, sessionId).purgeEnabled !== false;
}

export function setPurgeEnabled(dshHome, sessionId, enabled) {
  const id = cleanSessionId(sessionId);
  const doc = loadSessionPolicy(dshHome);
  if (enabled === false) {
    doc.sessions[id] = { purgeEnabled: false };
  } else if (doc.sessions[id]) {
    delete doc.sessions[id];
  }
  saveSessionPolicy(dshHome, doc);
  return getSessionPolicy(dshHome, id);
}

export function resetSessionPolicy(dshHome, sessionId) {
  return setPurgeEnabled(dshHome, sessionId, true);
}

export function sessionIdOfContext(context) {
  const direct = context?.session?.id;
  if (typeof direct === "string" && direct) return direct;
  const fromHeader = context?.session?.header?.id;
  if (typeof fromHeader === "string" && fromHeader) return fromHeader;
  const fromAgent = context?.agent?.session?.id;
  if (typeof fromAgent === "string" && fromAgent) return fromAgent;
  return "";
}
