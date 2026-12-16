/*
 * SERVER ONLY: handles ERP credentials; never import this from a client component.
 *
 * Minimal client for the Vandmark ERP backend (erp.backend.vandmark.com).
 *
 * It signs in, reads employees, companies and task requests, CREATES tasks
 * (which accepts a task request when one is given) and rejects task requests.
 * It never edits or deletes tasks on the ERP.
 *
 * Every call is made as one lead's ERP account (see account.ts).
 *
 * Configuration (set in Vercel → Project → Settings → Environment Variables):
 *   VANDMARK_ERP_LOGIN_KEY  32+ random characters; encrypts the leads' saved logins
 *   VANDMARK_ERP_USERNAME   optional ERP login for the owner only
 *   VANDMARK_ERP_PASSWORD   its password
 *   VANDMARK_ERP_API_URL    defaults to https://erp.backend.vandmark.com/api/v1/
 */

import { createHash } from "node:crypto";
import type { ErpTaskRequest } from "@/lib/types";

/** The ERP's web app, used for links to request attachments. */
const ERP_SITE_URL = "https://www.erp.vandmark.com";
const DEFAULT_API_URL = "https://erp.backend.vandmark.com/api/v1/";
const REQUEST_TIMEOUT_MS = 20_000;
/** Creating a task is the slowest call, and the one that is worst to give up on. */
const CREATE_TIMEOUT_MS = 40_000;
/** Connection problems that happen before anything reaches the ERP. */
const NEVER_CONNECTED = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

export class ErpError extends Error {
  /** A server or connection fault that may pass, so trying again can help. */
  readonly temporary: boolean;
  /** The ERP was never reached, so it can't have acted on the request. */
  readonly neverReached: boolean;
  /** Set when creating a task failed in a way that may still have created it. */
  readonly maybeCreated: boolean;

  constructor(
    message: string,
    readonly httpStatus?: number,
    flags: { temporary?: boolean; neverReached?: boolean; maybeCreated?: boolean } = {}
  ) {
    super(message);
    this.name = "ErpError";
    this.temporary = flags.temporary ?? (httpStatus !== undefined && httpStatus >= 500);
    this.neverReached = flags.neverReached ?? false;
    this.maybeCreated = flags.maybeCreated ?? false;
  }
}

/** The ERP login a lead works through. */
export interface ErpAccount {
  username: string;
  password: string;
  /** Saved by the lead, rather than the owner's login from the site settings. */
  saved: boolean;
  /** Time (ms) by which calls made with this account must give up. */
  deadline?: number;
}

export interface ErpEmployee {
  id: string;
  name: string;
  code: string | null;
}

export interface ErpTaskInput {
  title: string;
  dueDate: string;
  /** "HH:MM" or "" for none. */
  dueTime: string;
  assignedTo: string;
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  /** Set for in-house tasks; omitted for project (outsource) tasks. */
  companyId: string | null;
  description?: string;
  /** Task request this task answers; the ERP marks that request as accepted. */
  taskRequestId?: string | null;
}

function apiUrl(): string {
  const base = process.env.VANDMARK_ERP_API_URL?.trim() || DEFAULT_API_URL;
  return base.endsWith("/") ? base : `${base}/`;
}

/** What this server instance remembers about one ERP login. */
interface ErpSession {
  token: { value: string; expiresAt: number } | null;
  /** The sign-in address that accepted this login. */
  loginPath: string | null;
  employeeId: string | null;
  /** Set when the ERP refused the login, so it isn't tried again and again. */
  refused: { message: string; until: number } | null;
}

/** How long a refused login is left alone, so polling can't lock the ERP account. */
const REFUSED_LOGIN_MS = 15 * 60 * 1000;

// Keyed by the login itself: one lead's session can never serve another's, and a
// changed password starts a new one.
const sessions = new Map<string, ErpSession>();

function sessionOf(account: ErpAccount): ErpSession {
  const key = createHash("sha256")
    .update(JSON.stringify([account.username, account.password]))
    .digest("hex");
  let session = sessions.get(key);
  if (!session) {
    session = { token: null, loginPath: null, employeeId: null, refused: null };
    sessions.set(key, session);
  }
  return session;
}

function tokenExpiry(token: string): number {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")
    ) as { exp?: number };
    if (typeof payload.exp === "number") return payload.exp * 1000;
  } catch {
    // Not a JWT: fall back to a short lifetime.
  }
  return Date.now() + 10 * 60 * 1000;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  deadline = Infinity,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const wait = Math.min(timeoutMs, deadline - Date.now());
  if (wait <= 0) {
    throw new ErpError("The ERP did not respond in time.", undefined, {
      temporary: true,
      neverReached: true,
    });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), wait);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ErpError("The ERP did not respond in time.", undefined, { temporary: true });
    }
    const code = (err as { cause?: { code?: string } } | null)?.cause?.code ?? "";
    throw new ErpError("Could not reach the ERP.", undefined, {
      temporary: true,
      neverReached: NEVER_CONNECTED.has(code),
    });
  } finally {
    clearTimeout(timer);
  }
}

function findToken(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  for (const key of ["access", "access_token", "token"]) {
    if (typeof d[key] === "string" && d[key]) return d[key] as string;
  }
  for (const key of ["tokens", "data"]) {
    const nested = findToken(d[key]);
    if (nested) return nested;
  }
  return null;
}

/** Short, safe description of an ERP error response (never echoes credentials). */
async function describeFailure(response: Response): Promise<string> {
  let detail = "";
  try {
    const text = await response.text();
    try {
      const json = JSON.parse(text) as Record<string, unknown>;
      const first = json.detail ?? json.message ?? json.error ?? Object.values(json)[0];
      detail = Array.isArray(first) ? String(first[0]) : String(first ?? "");
    } catch {
      detail = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    }
  } catch {
    // ignore
  }
  return `HTTP ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`;
}

async function login(account: ErpAccount): Promise<string> {
  const { username, password } = account;
  const session = sessionOf(account);

  // The ERP website signs employees in through hrm/employees/login/; other
  // accounts use accounts/login/. A login may work on only one of them.
  const attempts: [string, Record<string, string>][] = [
    ["hrm/employees/login/", { employee_id: username, password }],
    ["accounts/login/", { username, password }],
  ];
  // Start with the one that worked before; the owner's site login has always used the second.
  const first = session.loginPath ?? (account.saved ? attempts[0][0] : attempts[1][0]);
  attempts.sort((a, b) => Number(b[0] === first) - Number(a[0] === first));

  let problem: ErpError | null = null;
  for (const [path, body] of attempts) {
    const response = await fetchWithTimeout(
      `${apiUrl()}${path}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      },
      account.deadline
    );
    if (response.ok) {
      const token = findToken(await response.json().catch(() => null));
      if (token) {
        session.token = { value: token, expiresAt: tokenExpiry(token) };
        session.loginPath = path;
        session.refused = null;
        return token;
      }
      problem = new ErpError("The ERP accepted the login but sent no access token.");
    } else if (![400, 401, 403, 404].includes(response.status)) {
      problem = new ErpError(
        `ERP login failed (${await describeFailure(response)}).`,
        response.status
      );
    }
  }
  if (problem) throw problem;

  const message = "The ERP did not accept this username and password.";
  session.refused = { message, until: Date.now() + REFUSED_LOGIN_MS };
  throw new ErpError(message);
}

async function getToken(account: ErpAccount, forceRefresh = false): Promise<string> {
  const { token, refused } = sessionOf(account);
  if (!forceRefresh && token && token.expiresAt - 60_000 > Date.now()) return token.value;
  if (refused && refused.until > Date.now()) throw new ErpError(refused.message);
  return login(account);
}

/** Authenticated request; signs in again once if the token is rejected. */
async function erpFetch(
  account: ErpAccount,
  path: string,
  init: RequestInit = {},
  timeoutMs?: number
): Promise<Response> {
  const send = async (token: string) =>
    fetchWithTimeout(
      `${apiUrl()}${path}`,
      {
        ...init,
        headers: {
          Accept: "application/json",
          ...(init.headers ?? {}),
          Authorization: `Bearer ${token}`,
        },
      },
      account.deadline,
      timeoutMs
    );

  let response = await send(await getToken(account));
  if (response.status === 401) {
    response = await send(await getToken(account, true));
  }
  return response;
}

function listFrom(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    for (const key of ["results", "data", "items", "employees", "companies"]) {
      if (Array.isArray(d[key])) return d[key] as Record<string, unknown>[];
      if (d[key] && typeof d[key] === "object") {
        const nested = listFrom(d[key]);
        if (nested.length) return nested;
      }
    }
  }
  return [];
}

function str(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

/** Signs in and reports whether the ERP accepted the credentials. Creates nothing. */
export async function checkErpLogin(account: ErpAccount): Promise<void> {
  // The lead asked for this check, so try even a login that was refused before.
  await login(account);
}

/** Signs in unless this server already has a working session for the account. */
export async function ensureErpSignIn(account: ErpAccount): Promise<void> {
  await getToken(account);
}

/** Employees that tasks can be assigned to. */
export async function listErpEmployees(account: ErpAccount): Promise<ErpEmployee[]> {
  const response = await erpFetch(account, "hrm/employees/?page_size=1000");
  if (!response.ok) {
    throw new ErpError(
      `Could not load ERP employees (${await describeFailure(response)}).`,
      response.status
    );
  }
  const rows = listFrom(await response.json().catch(() => null));
  return rows
    .map((row) => {
      const name =
        str(row.name) ||
        str(row.full_name) ||
        [str(row.first_name), str(row.last_name)].filter(Boolean).join(" ") ||
        str((row.user as Record<string, unknown> | undefined)?.username);
      return {
        id: str(row.id),
        name,
        code: str(row.employee_code) || str(row.employee_id) || str(row.code) || null,
        active: row.is_active !== false && row.status !== "INACTIVE",
      };
    })
    .filter((e) => e.id && e.name && e.active)
    .map(({ id, name, code }) => ({ id, name, code }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

let cachedCompanyId: { name: string; id: string } | null = null;

/** Id of the ERP company with this exact name (case-insensitive), e.g. "Vandmark". */
export async function findErpCompanyId(account: ErpAccount, name: string): Promise<string> {
  if (cachedCompanyId?.name === name) return cachedCompanyId.id;
  const response = await erpFetch(account, "master/companies/?page_size=500");
  if (!response.ok) {
    throw new ErpError(
      `Could not load ERP companies (${await describeFailure(response)}).`,
      response.status
    );
  }
  const rows = listFrom(await response.json().catch(() => null));
  const match = rows.find(
    (row) =>
      (str(row.name) || str(row.short_name)).toLowerCase() === name.toLowerCase() &&
      !row.is_sub_company
  );
  if (!match || !str(match.id)) {
    throw new ErpError(`Company "${name}" was not found on the ERP.`);
  }
  cachedCompanyId = { name, id: str(match.id) };
  return cachedCompanyId.id;
}

/** Creates one task on the ERP and returns its ERP id (when the ERP reports one). */
export async function createErpTask(
  account: ErpAccount,
  input: ErpTaskInput
): Promise<string | null> {
  // Same fields the ERP's own New Task form sends.
  const form = new FormData();
  form.append("title", input.title);
  // How the ERP's own approval form accepts a request: there is no separate call.
  if (input.taskRequestId) form.append("task_request_id", input.taskRequestId);
  if (input.companyId) form.append("company", input.companyId);
  form.append("due_date", input.dueDate);
  form.append("due_time", input.dueTime);
  form.append("description", input.description ?? "");
  form.append("assigned_to", input.assignedTo);
  form.append("priority", input.priority);
  form.append("status", "PENDING");

  // Sign in first, so that any connection fault below is about the task itself.
  await getToken(account);
  let response: Response;
  try {
    response = await erpFetch(
      account,
      "projects/tasks/",
      { method: "POST", body: form },
      CREATE_TIMEOUT_MS
    );
  } catch (err) {
    if (!(err instanceof ErpError) || !err.temporary || err.neverReached) throw err;
    throw new ErpError(err.message, err.httpStatus, { temporary: true, maybeCreated: true });
  }
  if (!response.ok) {
    // A server error can come after the task was saved; other refusals can't.
    throw new ErpError(
      `The ERP rejected the task (${await describeFailure(response)}).`,
      response.status,
      { maybeCreated: response.status >= 500 }
    );
  }
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const id = str(data?.id) || str((data?.data as Record<string, unknown> | undefined)?.id);
  return id || null;
}

const REQUESTS_PATH = "projects/task-requests/";
const MAX_REQUEST_PAGES = 20;

/** Id of a related record the ERP returns either as an object or as a plain id. */
function refId(value: unknown): string {
  return value && typeof value === "object"
    ? str((value as Record<string, unknown>).id)
    : str(value);
}

function toPriority(value: unknown): ErpTaskInput["priority"] {
  const p = str(value).toUpperCase();
  return p === "URGENT" || p === "HIGH" || p === "LOW" ? p : "MEDIUM";
}

function toTaskRequest(row: Record<string, unknown>): ErpTaskRequest {
  const description = str(row.description);
  const answer = str(row.clarification_answer);
  const dueDate = str(row.due_date).slice(0, 10);
  return {
    id: str(row.id),
    title: str(row.title),
    // As in the ERP, an answered clarification becomes part of the description.
    description:
      answer && !description.includes(answer)
        ? [description, answer].filter(Boolean).join("\n")
        : description,
    priority: toPriority(row.priority),
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null,
    status: str(row.status).toUpperCase(),
    employeeId: refId(row.employee) || str(row.employee_id),
    employeeName: str(row.employee_name) || "Unknown",
    approverId: refId(row.approver) || str(row.approver_id),
    createdAt: str(row.created_at) || null,
    attachments: (Array.isArray(row.attachments) ? row.attachments : [])
      .map((a) => str((a as Record<string, unknown> | null)?.file))
      .filter(Boolean)
      .map((file) => {
        const name = file.split("?")[0].split("/").pop() || "file";
        return {
          name,
          url: `${ERP_SITE_URL}/file-viewer?file=${encodeURIComponent(file)}&name=${encodeURIComponent(name)}`,
        };
      }),
  };
}

/** ERP employee id of this account. */
async function getMyEmployeeId(account: ErpAccount): Promise<string> {
  const session = sessionOf(account);
  if (session.employeeId) return session.employeeId;
  const response = await erpFetch(account, "hrm/employees/me/");
  if (!response.ok) {
    throw new ErpError(
      `Could not find the ERP login's employee profile (${await describeFailure(response)}).`,
      response.status
    );
  }
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const id = str(data?.id) || refId(data?.data);
  if (!id) throw new ErpError("The ERP login has no employee profile.");
  session.employeeId = id;
  return id;
}

/** Requests waiting for approval by this account, oldest first. */
export async function listMyPendingRequests(account: ErpAccount): Promise<ErpTaskRequest[]> {
  const me = await getMyEmployeeId(account);
  const found = new Map<string, ErpTaskRequest>();
  for (let page = 1; page <= MAX_REQUEST_PAGES; page += 1) {
    const response = await erpFetch(account, `${REQUESTS_PATH}?status=PENDING&page=${page}`);
    if (!response.ok) {
      throw new ErpError(
        `Could not load ERP task requests (${await describeFailure(response)}).`,
        response.status
      );
    }
    const data: unknown = await response.json().catch(() => null);
    for (const row of listFrom(data)) {
      const request = toTaskRequest(row);
      if (request.id && request.status === "PENDING" && request.approverId === me) {
        found.set(request.id, request);
      }
    }
    if (Array.isArray(data) || !(data as { next?: unknown } | null)?.next) break;
  }
  return [...found.values()].sort((a, b) =>
    (a.createdAt ?? "").localeCompare(b.createdAt ?? "")
  );
}

/** One request with its current ERP status. */
export async function getErpTaskRequest(account: ErpAccount, id: string): Promise<ErpTaskRequest> {
  const response = await erpFetch(account, `${REQUESTS_PATH}${encodeURIComponent(id)}/`);
  if (!response.ok) {
    throw new ErpError(
      response.status === 404
        ? "This request no longer exists on the ERP."
        : `Could not load the ERP request (${await describeFailure(response)}).`,
      response.status
    );
  }
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const nested = data?.data;
  const request = toTaskRequest(
    nested && typeof nested === "object" ? (nested as Record<string, unknown>) : data ?? {}
  );
  if (!request.id) throw new ErpError("The ERP returned an unreadable request.");
  return request;
}

/** Loads a request and makes sure this account may still approve or reject it. */
export async function requireMyPendingRequest(
  account: ErpAccount,
  id: string
): Promise<ErpTaskRequest> {
  const [me, request] = await Promise.all([
    getMyEmployeeId(account),
    getErpTaskRequest(account, id),
  ]);
  if (request.approverId !== me) {
    throw new ErpError("This request was sent to another approver.", 403);
  }
  if (request.status !== "PENDING") {
    throw new ErpError(
      `This request is no longer pending on the ERP (${request.status.toLowerCase() || "unknown status"}).`,
      409
    );
  }
  return request;
}

export async function rejectErpTaskRequest(account: ErpAccount, id: string): Promise<void> {
  const response = await erpFetch(account, `${REQUESTS_PATH}${encodeURIComponent(id)}/reject/`, {
    method: "POST",
  });
  if (!response.ok) {
    throw new ErpError(
      `The ERP did not reject the request (${await describeFailure(response)}).`,
      response.status
    );
  }
}
