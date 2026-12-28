import { API_BASE_URL } from "@/lib/api";

export interface Paginated<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminUser {
  username: string;
}

export interface UserRow {
  id: number;
  username: string;
  browser_id: string;
  ip_address: string | null;
  user_agent: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  created_at: string | null;
}

export interface MessageRow {
  id: number;
  user_id: number;
  message: string;
  direction: "incoming" | "outgoing" | null;
  ip_address: string | null;
  user_agent: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  response_time_ms: number | null;
  created_at: string | null;
}

export interface AgentMessageRow {
  id: number;
  user_id: number;
  message_list: string;
  created_at: string | null;
}

export type KnowledgeBaseType = "hobbies" | "favorite_foods" | "professional_experience";

export interface KnowledgeBaseRow {
  id: number;
  type: KnowledgeBaseType | null;
  title: string;
  content: string;
  created_at: string | null;
}

export interface AgentContextRow {
  id: number;
  status: boolean;
  agent_prompt: string | null;
  created_at: string | null;
}

class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: unknown,
  ) {
    super(message);
  }
}

// FastAPI sends a string for an HTTPException and a list of {loc, msg} for
// request validation errors.
function formatDetail(detail: unknown): string {
  if (!Array.isArray(detail)) return String(detail);
  return detail
    .map((item) => {
      if (typeof item !== "object" || !item || !("msg" in item)) return String(item);
      // loc is the path to the bad value, e.g. ["body", "items", 0] -> "items.0".
      const field =
        "loc" in item && Array.isArray(item.loc)
          ? item.loc.filter((part: unknown) => part !== "body").join(".")
          : "";
      return field ? `${field}: ${item.msg}` : String(item.msg);
    })
    .join("; ");
}

async function adminFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    ...init,
  });
  if (!response.ok) {
    // Read the body once: after a failed response.json() it is already consumed.
    const text = await response.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON (a proxy error page or an empty body), keep the raw text.
    }
    const detail =
      typeof body === "object" && body && "detail" in body
        ? formatDetail((body as { detail: unknown }).detail)
        : response.statusText;
    throw new HttpError(detail || `Request failed (${response.status})`, response.status, body);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export { HttpError };

// --- Auth

export function login(username: string, password: string): Promise<AdminUser> {
  return adminFetch("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export function logout(): Promise<{ ok: boolean }> {
  return adminFetch("/api/admin/logout", { method: "POST" });
}

export function me(): Promise<AdminUser> {
  return adminFetch("/api/admin/me");
}

// --- Dashboard

export type MessagesRange = "this_month" | "30d" | "60d" | "90d" | "all";

export interface DashboardStats {
  totals: {
    users: number;
    messages: number;
    kb_entries: number;
    agent_contexts: number;
  };
  today: {
    messages: number;
    active_users: number;
    avg_latency_ms: number | null;
  };
  messages_by_day: Array<{ date: string; incoming: number; outgoing: number }>;
  messages_range: MessagesRange;
  messages_by_country: Array<{ country: string; count: number }>;
  direction_split: { incoming: number; outgoing: number };
  latency: {
    avg: number | null;
    p50: number | null;
    p95: number | null;
    p99: number | null;
  };
  generated_at: string;
}

export function getDashboardStats(params?: {
  messagesRange?: MessagesRange;
}): Promise<DashboardStats> {
  const search = new URLSearchParams();
  if (params?.messagesRange) search.set("messages_range", params.messagesRange);
  const qs = search.toString();
  return adminFetch(`/api/admin/dashboard/stats${qs ? `?${qs}` : ""}`);
}

// --- Users

export function listUsers(params: {
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<Paginated<UserRow>> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  const qs = search.toString();
  return adminFetch(`/api/admin/users${qs ? `?${qs}` : ""}`);
}

export function getUser(id: number): Promise<UserRow> {
  return adminFetch(`/api/admin/users/${id}`);
}

export interface UserStats {
  user: UserRow;
  messages_total: number;
  messages_incoming: number;
  messages_outgoing: number;
  agent_messages_total: number;
  first_message_at: string | null;
  last_message_at: string | null;
  avg_response_time_ms: number | null;
}

export function getUserStats(id: number): Promise<UserStats> {
  return adminFetch(`/api/admin/users/${id}/stats`);
}

// --- Conversations

export type ConversationSort = "last_activity_desc" | "user_newest" | "messages_desc";

export interface ConversationRow {
  user: UserRow;
  messages_total: number;
  messages_incoming: number;
  messages_outgoing: number;
  first_message_at: string | null;
  last_message_at: string | null;
  preview: {
    message: string;
    direction: "incoming" | "outgoing" | null;
    created_at: string | null;
  } | null;
}

export function listConversations(params: {
  q?: string;
  sort?: ConversationSort;
  limit?: number;
  offset?: number;
}): Promise<Paginated<ConversationRow>> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.sort) search.set("sort", params.sort);
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  const qs = search.toString();
  return adminFetch(`/api/admin/conversations${qs ? `?${qs}` : ""}`);
}

export interface DeleteUserResult {
  ok: boolean;
  messages_deleted: number;
  agent_messages_deleted: number;
}

export function deleteUser(id: number): Promise<DeleteUserResult> {
  return adminFetch(`/api/admin/users/${id}`, { method: "DELETE" });
}

// --- Messages

export type MessageSort = "created_desc" | "created_asc";

export function listMessages(params: {
  q?: string;
  user_id?: number;
  direction?: "incoming" | "outgoing";
  country?: string;
  sort?: MessageSort;
  limit?: number;
  offset?: number;
}): Promise<Paginated<MessageRow>> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.user_id) search.set("user_id", String(params.user_id));
  if (params.direction) search.set("direction", params.direction);
  if (params.country) search.set("country", params.country);
  if (params.sort) search.set("sort", params.sort);
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  const qs = search.toString();
  return adminFetch(`/api/admin/messages${qs ? `?${qs}` : ""}`);
}

export function listMessageCountries(): Promise<string[]> {
  return adminFetch("/api/admin/messages/countries");
}

export function getMessage(id: number): Promise<MessageRow> {
  return adminFetch(`/api/admin/messages/${id}`);
}

export function deleteMessage(id: number): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/messages/${id}`, { method: "DELETE" });
}

// --- Agent messages

export function listAgentMessages(params: {
  user_id?: number;
  limit?: number;
  offset?: number;
}): Promise<Paginated<AgentMessageRow>> {
  const search = new URLSearchParams();
  if (params.user_id) search.set("user_id", String(params.user_id));
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  const qs = search.toString();
  return adminFetch(`/api/admin/agent-messages${qs ? `?${qs}` : ""}`);
}

export function getAgentMessage(id: number): Promise<AgentMessageRow> {
  return adminFetch(`/api/admin/agent-messages/${id}`);
}

export function deleteAgentMessage(id: number): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/agent-messages/${id}`, { method: "DELETE" });
}

// --- Knowledge base

export interface KnowledgeBasePayload {
  type: KnowledgeBaseType;
  title: string;
  content: string;
}

export function listKnowledgeBase(params: {
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<Paginated<KnowledgeBaseRow>> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  const qs = search.toString();
  return adminFetch(`/api/admin/knowledge-base${qs ? `?${qs}` : ""}`);
}

export function getKnowledgeBase(id: number): Promise<KnowledgeBaseRow> {
  return adminFetch(`/api/admin/knowledge-base/${id}`);
}

export function createKnowledgeBase(
  payload: KnowledgeBasePayload,
): Promise<KnowledgeBaseRow> {
  return adminFetch(`/api/admin/knowledge-base`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateKnowledgeBase(
  id: number,
  payload: KnowledgeBasePayload,
): Promise<KnowledgeBaseRow> {
  return adminFetch(`/api/admin/knowledge-base/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteKnowledgeBase(id: number): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/knowledge-base/${id}`, { method: "DELETE" });
}

// --- Agent contexts

export interface AgentContextPayload {
  status: boolean;
  agent_prompt: string | null;
}

export function listAgentContexts(params: {
  limit?: number;
  offset?: number;
}): Promise<Paginated<AgentContextRow>> {
  const search = new URLSearchParams();
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  const qs = search.toString();
  return adminFetch(`/api/admin/agent-contexts${qs ? `?${qs}` : ""}`);
}

export function getAgentContext(id: number): Promise<AgentContextRow> {
  return adminFetch(`/api/admin/agent-contexts/${id}`);
}

export function createAgentContext(
  payload: AgentContextPayload,
): Promise<AgentContextRow> {
  return adminFetch(`/api/admin/agent-contexts`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAgentContext(
  id: number,
  payload: AgentContextPayload,
): Promise<AgentContextRow> {
  return adminFetch(`/api/admin/agent-contexts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAgentContext(id: number): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/agent-contexts/${id}`, { method: "DELETE" });
}

// --- Model config

export type ModelEffort = "low" | "medium" | "high" | "xhigh" | "max";

export interface ModelConfigPayload {
  /** Pydantic AI model string, "<provider>:<model id>". */
  model: string;
  effort: ModelEffort | null;
  max_tokens: number | null;
  temperature: number | null;
}

export interface ModelConfig extends ModelConfigPayload {
  /** "default": nothing is saved, the API runs on its AGENT_MODEL setting. */
  source: "database" | "default";
  default_model: string;
  /** What a blank max_tokens means: the API's own cap. */
  default_max_tokens: number;
  updated_at: string | null;
}

export type ModelConfigTestResult =
  | {
      ok: true;
      output: string;
      model: string;
      latency_ms: number;
      input_tokens: number;
      output_tokens: number;
    }
  | { ok: false; error: string };

export function getModelConfig(): Promise<ModelConfig> {
  return adminFetch(`/api/admin/model-config`);
}

export function updateModelConfig(payload: ModelConfigPayload): Promise<ModelConfig> {
  return adminFetch(`/api/admin/model-config`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function resetModelConfig(): Promise<ModelConfig> {
  return adminFetch(`/api/admin/model-config`, { method: "DELETE" });
}

export function testModelConfig(payload: ModelConfigPayload): Promise<ModelConfigTestResult> {
  return adminFetch(`/api/admin/model-config/test`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
