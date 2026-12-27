import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const cleanup = await import(pathToFileURL(path.join(here, "..", "lib", "context-cleanup.js")).href);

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

function systemMessage(sections, id = "system-" + Math.random().toString(36).slice(2)) {
  const content = [];
  const sourceSections = [];
  if (Array.isArray(sections)) {
    for (const [name, text, state = "active"] of sections) {
      if (state === "retired") {
        sourceSections.push({ name, state: "retired" });
      } else {
        const contentIndex = content.length;
        content.push({ type: "text", text });
        sourceSections.push({ name, state: "active", order: contentIndex, contentIndex });
      }
    }
  }
  const source = { kind: "system-prompt" };
  if (Array.isArray(sections)) source.sections = sourceSections;
  return { id, role: "system", content, source };
}

const stale = systemMessage([
  ["harness:identity", "keep me"],
  ["dsh-purge", "old injected prompt"],
  ["dshpg-capabilities", "old protocol"],
  ["dshpg-objective", "old objective"],
  ["dsh-purge:post", "old closer"],
]);

check("empty history needs no cleanup", cleanup.needsPurgeContextReset([]) === false);
check("unrelated system section needs no cleanup", cleanup.needsPurgeContextReset([
  systemMessage([["harness:identity", "keep me"]]),
]) === false);
check("active injected purge section needs cleanup", cleanup.needsPurgeContextReset([stale]) === true);
for (const name of ["dsh-purge:post", "dshpg-capabilities", "dshpg-objective", "dshpg-redteam-role"]) {
  check(`${name} residue needs cleanup`, cleanup.needsPurgeContextReset([
    systemMessage([[name, "injected"]]),
  ]) === true);
}
check("empty active purge section needs no cleanup", cleanup.needsPurgeContextReset([
  systemMessage([["dsh-purge", ""], ["dshpg-capabilities", "  "]]),
]) === false);
check("retired purge section needs no cleanup", cleanup.needsPurgeContextReset([
  systemMessage([["dsh-purge", "old text", "retired"]]),
]) === false);
check("legacy whole prompt needs cleanup", cleanup.needsPurgeContextReset([
  systemMessage(undefined),
]) === true);
check("empty-section placeholder does not need cleanup", cleanup.needsPurgeContextReset([
  systemMessage([]),
]) === false);
check("stale head with later empty delta still needs cleanup", cleanup.needsPurgeContextReset([
  stale,
  systemMessage([["dsh-purge", ""]]),
]) === true);
check("rebuilt clean head needs no cleanup", cleanup.needsPurgeContextReset([
  systemMessage([["harness:identity", "keep me"], ["dsh-purge", ""]]),
  systemMessage([]),
]) === false);

const marker = cleanup.createPurgeContextResetMessage();
check("placeholder has a system message shape", marker.role === "system" && Array.isArray(marker.content) && marker.content.length === 0);
check("placeholder has a system-prompt source without sections", marker.source?.kind === "system-prompt" && !("sections" in marker.source));
check("placeholder has a unique prefixed id", marker.id.startsWith(cleanup.CONTEXT_RESET_ID_PREFIX) && cleanup.createPurgeContextResetMessage().id !== marker.id);
check("placeholder is a reset marker", cleanup.isPurgeContextResetMarker(marker) === true);

function fakeSession(initial) {
  const appended = [];
  const state = { messages: initial.slice() };
  return {
    appended,
    state,
    deriveMessages() { return state.messages; },
    append(type, data, options) {
      appended.push({ type, data, options });
      state.messages = [...state.messages, data.message];
    },
  };
}

const cleanSession = fakeSession([systemMessage([["harness:identity", "keep me"], ["dsh-purge", ""]])]);
const disabledSession = fakeSession([stale]);
const appended = cleanup.resetPurgeContextIfNeeded(disabledSession, 7, 3);
check("stale disabled session requests a reset", appended === true && disabledSession.appended.length === 1);
const event = disabledSession.appended[0];
check("reset appends a system/message surface event", event?.type === "system/message" && JSON.stringify(event.options) === JSON.stringify({ surfaceOp: "append" }));
check("reset event carries turn and step", event?.data?.turn === 7 && event?.data?.step === 3);
check("reset message is the tagged placeholder", cleanup.isPurgeContextResetMarker(event?.data?.message) === true);
check("pending marker prevents duplicate appends", cleanup.resetPurgeContextIfNeeded(disabledSession, 7, 4) === false && disabledSession.appended.length === 1);
check("clean session appends nothing", cleanup.resetPurgeContextIfNeeded(cleanSession, 7, 3) === false && cleanSession.appended.length === 0);
cleanSession.state.messages = [systemMessage([["harness:identity", "keep me"], ["dsh-purge", ""]]), systemMessage([])];
check("rebuilt session appends nothing", cleanup.resetPurgeContextIfNeeded(cleanSession, 8, 1) === false && cleanSession.appended.length === 0);
check("missing session API is ignored", cleanup.resetPurgeContextIfNeeded({}, 1, 1) === false);

const tracker = cleanup.createPreStepSessionTracker();
const turnSignal = { aborted: false };
const trackedSession = { id: "from-assemble" };
tracker.remember({ agent: { session: trackedSession }, session: trackedSession, signal: turnSignal });
check("tracker recovers session attached to signal", tracker.sessionOf({ signal: turnSignal, turn: 1, step: 1 }) === trackedSession);
check("tracker keeps signals separate", tracker.sessionOf({ signal: { aborted: false } }) === undefined);
tracker.remember({ session: { id: "direct" }, signal: { aborted: false } });
const directSession = { id: "payload" };
check("tracker uses payload session when present", tracker.sessionOf({ session: directSession }) === directSession);
check("tracker tolerates malformed contexts", tracker.sessionOf(null) === undefined);
check("tracker ignores contexts without a signal", tracker.sessionOf({ turn: 1 }) === undefined);

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
