export const receiptEntry = "gentle-t3-dispatch/v1";
export const profileEntry = "gentle-t3-profile/v1";
export const configEntry = "gentle-t3-session-config/v1";
export const requestIdPattern = /^gentle-t3:[0-9a-f-]{36}$/;

export function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

type State = "dispatching" | "unconfirmed" | "pending" | "human_action"
  | "completed" | "failed" | "cancelled" | "interrupted";

export interface Receipt {
  sessionId: string;
  requestId: string;
  role: string;
  providerInstanceId: string;
  requestedModel: string;
  state: State;
  status?: string;
  executedModel?: string | null;
  taskId?: string;
  childThreadId?: string | null;
  childRunId?: string | null;
  link?: string;
  waitTimedOut?: boolean;
  next?: string;
}

const statuses = new Set(["queued", "starting", "running", "waiting",
  "completed", "failed", "cancelled", "interrupted"]);
const workStates = new Set(["working", "waiting_for_children", "result_available"]);
const boundedString = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const nullableId = (value: unknown): value is string | null => value === null || boundedString(value, 2048);

export function observe(base: Receipt, result: Record<string, unknown> | undefined): Receipt {
  if (!result || result.providerInstanceId !== base.providerInstanceId
    || result.model !== base.requestedModel || result.remoteChild !== undefined
    || !boundedString(result.taskId, 2048) || !boundedString(result.childNodeId, 2048)
    || !nullableId(result.childThreadId) || !nullableId(result.childRunId)
    || !boundedString(result.status, 32) || !statuses.has(result.status)
    || !boundedString(result.workState, 64) || !workStates.has(result.workState)
    || typeof result.hasPendingChildRuns !== "boolean" || typeof result.hasPendingQuestion !== "boolean"
    || typeof result.waitTimedOut !== "boolean"
    || !(result.pendingApproval === null || object(result.pendingApproval))
    || !(result.executedModel === undefined || result.executedModel === null || boundedString(result.executedModel, 200))) {
    return { ...base, state: "unconfirmed" };
  }

  const pending = !["completed", "failed", "cancelled", "interrupted"].includes(result.status)
    || result.waitTimedOut || result.hasPendingChildRuns || result.workState !== "result_available";
  let state: State = "pending";
  if (result.pendingApproval !== null || result.hasPendingQuestion) state = "human_action";
  else if (!pending) state = result.status as State;

  return {
    ...base, state, status: result.status, taskId: result.taskId,
    childThreadId: result.childThreadId, childRunId: result.childRunId,
    executedModel: result.executedModel ?? null, waitTimedOut: result.waitTimedOut,
    ...(boundedString(result.link, 4096) ? { link: result.link } : {}),
    ...(boundedString(result.next, 2048) ? { next: result.next } : {}),
  };
}

export function readReceipt(entries: readonly { type: string }[], sessionId: string, requestId: string): Receipt | undefined {
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = object(entries[index]);
    if (entry?.type !== "custom" || entry.customType !== receiptEntry) continue;
    const data = object(entry.data);
    if (data?.sessionId === sessionId && data.requestId === requestId) return data as unknown as Receipt;
  }
}

export function readProfileOverride(
  entries: readonly { type: string }[],
  allowedSessionIds: ReadonlySet<string>,
): string | null | undefined {
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = object(entries[index]);
    if (entry?.type !== "custom" || entry.customType !== profileEntry) continue;
    const data = object(entry.data);
    if (typeof data?.sessionId !== "string" || data.sessionId.length === 0 || data.sessionId.length > 2048) {
      throw new Error("Invalid session profile override.");
    }
    if (!allowedSessionIds.has(data.sessionId)) continue;
    if (data.profile === null) return null;
    if (typeof data.profile === "string") return data.profile;
    throw new Error("Invalid session profile override.");
  }
}

export interface SessionConfig {
  routes: string;
  profile: string | undefined;
  forkSource?: string;
}

export function readSessionConfig(
  entries: readonly { type: string }[],
  allowedSessionIds: ReadonlySet<string>,
): SessionConfig | undefined {
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = object(entries[index]);
    if (entry?.type !== "custom" || entry.customType !== configEntry) continue;
    const data = object(entry.data);
    if (typeof data?.sessionId !== "string" || data.sessionId.length === 0 || data.sessionId.length > 2048
      || typeof data.routes !== "string" || data.routes.length > 16 * 1024
      || !(data.profile === null || typeof data.profile === "string")) {
      throw new Error("Invalid session routing configuration.");
    }
    if (!allowedSessionIds.has(data.sessionId)) continue;
    return {
      routes: data.routes, profile: data.profile === null ? undefined : data.profile,
      ...(typeof data.forkSource === "string" ? { forkSource: data.forkSource } : {}),
    };
  }
}
