import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const policy = await import(pathToFileURL(path.join(here, "..", "lib", "session-policy.js")).href);
const plugin = await import(pathToFileURL(path.join(here, "..", "lib", "index.js")).href);

let pass = 0;
let fail = 0;
function check(label, condition, detail = "") {
  if (condition) {
    pass += 1;
    console.log(`  ok    ${label}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${label}${detail ? "  <- " + detail : ""}`);
  }
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-purge-session-policy-"));
const sid = "session-one";
const other = "session-two";

try {
  check("defaults allow purge", policy.isPurgeEnabled(home, sid) === true);
  check("default policy has only purgeEnabled", Object.keys(policy.getSessionPolicy(home, sid)).join(",") === "purgeEnabled");

  policy.setPurgeEnabled(home, sid, false);
  check("purge off persists", policy.isPurgeEnabled(home, sid) === false);
  check("purge off keeps other sessions on", policy.isPurgeEnabled(home, other) === true);
  check("purge off writes a record", fs.existsSync(policy.policyFilePath(home)) === true);
  let raw = JSON.parse(fs.readFileSync(policy.policyFilePath(home), "utf8"));
  check("state version is 2", raw.version === 2);
  check("state stores only purgeEnabled", JSON.stringify(raw.sessions[sid]) === JSON.stringify({ purgeEnabled: false }));

  policy.setPurgeEnabled(home, other, false);
  raw = JSON.parse(fs.readFileSync(policy.policyFilePath(home), "utf8"));
  check("two sessions can be off", raw.sessions[sid].purgeEnabled === false && raw.sessions[other].purgeEnabled === false);

  policy.setPurgeEnabled(home, sid, true);
  check("purge can be re-enabled", policy.isPurgeEnabled(home, sid) === true);
  raw = JSON.parse(fs.readFileSync(policy.policyFilePath(home), "utf8"));
  check("enabled session is removed from disk", Object.prototype.hasOwnProperty.call(raw.sessions, sid) === false);
  check("other session stays off", policy.isPurgeEnabled(home, other) === false);

  fs.writeFileSync(policy.policyFilePath(home), JSON.stringify({
    version: 1,
    globalDisabledModels: [{ provider: "p", model: "m" }],
    sessions: {
      "old-session-off": { purgeEnabled: false, disabledModels: [{ provider: "p", model: "m" }] },
      "old-session-on": { purgeEnabled: true, disabledModels: [{ provider: "p", model: "m" }] },
    },
  }));
  const migrated = policy.loadSessionPolicy(home);
  check("legacy disabled model fields are ignored", JSON.stringify(migrated.sessions["old-session-off"]) === JSON.stringify({ purgeEnabled: false }));
  check("legacy on session is dropped", Object.prototype.hasOwnProperty.call(migrated.sessions, "old-session-on") === false);
  policy.resetSessionPolicy(home, "old-session-off");

  check("invalid session ids are rejected", policy.isValidSessionId("__proto__") === false);
  check("empty session ids are rejected", policy.isValidSessionId("") === false);
  let threw = false;
  try { policy.setPurgeEnabled(home, "__proto__", false); } catch { threw = true; }
  check("invalid session ids cannot be written", threw === true);

  check("context session id is extracted", policy.sessionIdOfContext({ session: { id: "from-session" } }) === "from-session");
  check("context header id is extracted", policy.sessionIdOfContext({ session: { header: { id: "from-header" } } }) === "from-header");
  check("agent context session id is extracted", policy.sessionIdOfContext({ agent: { session: { id: "from-agent" } } }) === "from-agent");

  policy.resetSessionPolicy(home, other);
  check("reset restores defaults", policy.isPurgeEnabled(home, other) === true);
  raw = JSON.parse(fs.readFileSync(policy.policyFilePath(home), "utf8"));
  check("default-only records are removed from disk", Object.keys(raw.sessions).length === 0);

  const previousHome = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  try {
    const sections = [];
    const sectionCtx = {
      systemPrompt: { section(section) { sections.push(section); return () => {}; } },
      effect() {},
    };
    plugin.registerPromptSections(sectionCtx, { enabled: true, capabilityProtocol: false });
    const mainSection = sections.find((section) => section.name === "dsh-purge");
    const contextFor = (id) => ({ session: { id }, agent: { session: { id, header: {} } } });
    policy.setPurgeEnabled(home, "section-off", false);
    check("prompt section is empty for a disabled session", mainSection.text(contextFor("section-off")) === "");
    check("prompt section stays populated for another session", mainSection.text(contextFor("section-on")).length > 0);

    check("removed model policy hooks are not exported", typeof plugin.installSessionPolicy === "undefined" && typeof plugin.installIdentityOverride === "undefined");
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousHome;
  }
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
