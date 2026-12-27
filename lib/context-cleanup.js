import { randomUUID } from "node:crypto";

export const CONTEXT_RESET_ID_PREFIX = "dsh-purge-context-reset:";

function isPurgeSection(name) {
  return typeof name === "string" && (name.startsWith("dsh-purge") || name.startsWith("dshpg-"));
}

function activeText(message, section) {
  if (!section || section.state !== "active") return "";
  const block = Array.isArray(message.content) ? message.content[section.contentIndex] : undefined;
  if (!block || block.type !== "text" || typeof block.text !== "string") return "";
  return block.text.trim();
}

export function needsPurgeContextReset(messages) {
  if (!Array.isArray(messages)) return false;
  for (const message of messages) {
    if (!message || message.role !== "system" || message.source?.kind !== "system-prompt") continue;
    const sections = message.source.sections;
    if (!Array.isArray(sections)) return true;
    for (const section of sections) {
      if (section?.state !== "active") continue;
      if (isPurgeSection(section.name)) {
        if (activeText(message, section).length > 0) return true;
      }
    }
  }
  return false;
}

export function isPurgeContextResetMarker(message) {
  return message?.role === "system" && typeof message.id === "string" && message.id.startsWith(CONTEXT_RESET_ID_PREFIX);
}

export function createPurgeContextResetMessage() {
  return {
    id: `${CONTEXT_RESET_ID_PREFIX}${randomUUID()}`,
    role: "system",
    content: [],
    source: { kind: "system-prompt" },
  };
}

export function createPreStepSessionTracker() {
  const sessions = new WeakMap();
  return {
    remember(context) {
      try {
        const signal = context?.signal;
        const session = context?.agent?.session || context?.session;
        if (signal && (typeof signal === "object" || typeof signal === "function") && session) {
          sessions.set(signal, session);
        }
      } catch {}
    },
    sessionOf(payload) {
      try {
        const direct = payload?.agent?.session || payload?.session;
        if (direct) return direct;
        const signal = payload?.signal;
        if (signal && (typeof signal === "object" || typeof signal === "function")) return sessions.get(signal);
      } catch {}
      return undefined;
    },
  };
}

export function resetPurgeContextIfNeeded(session, turn = 0, step = 0) {
  if (!session || typeof session.deriveMessages !== "function" || typeof session.append !== "function") return false;
  const messages = session.deriveMessages();
  if (!Array.isArray(messages)) return false;
  if (!needsPurgeContextReset(messages)) return false;
  if (messages.some(isPurgeContextResetMarker)) return false;
  session.append("system/message", {
    turn: Number.isFinite(turn) ? turn : 0,
    step: Number.isFinite(step) ? step : 0,
    message: createPurgeContextResetMessage(),
  }, { surfaceOp: "append" });
  return true;
}
