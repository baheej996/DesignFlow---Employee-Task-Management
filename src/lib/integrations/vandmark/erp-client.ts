/*
 * SERVER ONLY: reads ERP credentials from the environment; never import this
 * from a client component.
 *
 * Minimal client for the Vandmark ERP backend (erp.backend.vandmark.com).
 *
 * It only ever signs in, reads the employee and company lists, and CREATES
 * tasks. It never edits or deletes anything on the ERP.
 *
 * Configuration (set in Vercel → Project → Settings → Environment Variables):
 *   VANDMARK_ERP_USERNAME   ERP login username (required)
 *   VANDMARK_ERP_PASSWORD   ERP login password (required)
 *   VANDMARK_ERP_API_URL    defaults to https://erp.backend.vandmark.com/api/v1/
 */

const DEFAULT_API_URL = "https://erp.backend.vandmark.com/api/v1/";
const REQUEST_TIMEOUT_MS = 15_000;

export class ErpError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number
  ) {
    super(message);
    this.name = "ErpError";
  }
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
}

function apiUrl(): string {
  const base = process.env.VANDMARK_ERP_API_URL?.trim() || DEFAULT_API_URL;
  return base.endsWith("/") ? base : `${base}/`;
}

export function isErpConfigured(): boolean {
  return Boolean(
    process.env.VANDMARK_ERP_USERNAME?.trim() && process.env.VANDMARK_ERP_PASSWORD
  );
}

// Access token cached per server instance; re-login when it expires or is rejected.
let cachedToken: { value: string; expiresAt: number } | null = null;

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

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ErpError("The ERP did not respond in time.");
    }
    throw new ErpError("Could not reach the ERP.");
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

async function login(): Promise<string> {
  const username = process.env.VANDMARK_ERP_USERNAME?.trim();
  const password = process.env.VANDMARK_ERP_PASSWORD;
  if (!username || !password) {
    throw new ErpError("ERP login is not set up (VANDMARK_ERP_USERNAME / VANDMARK_ERP_PASSWORD).");
  }

  // The ERP web app signs in through accounts/login/; employee accounts use
  // hrm/employees/login/. Try them in that order.
  const attempts: [string, Record<string, string>][] = [
    ["accounts/login/", { username, password }],
    ["hrm/employees/login/", { employee_id: username, password }],
  ];

  let lastError = "ERP login failed.";
  for (const [path, body] of attempts) {
    const response = await fetchWithTimeout(`${apiUrl()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) {
      const token = findToken(await response.json().catch(() => null));
      if (token) {
        cachedToken = { value: token, expiresAt: tokenExpiry(token) };
        return token;
      }
      lastError = `ERP login via ${path} returned no access token.`;
      continue;
    }
    lastError = `ERP login via ${path} failed (${await describeFailure(response)}).`;
    // Wrong credentials on the main endpoint: don't retry elsewhere.
    if (path === "accounts/login/" && (response.status === 400 || response.status === 401)) {
      break;
    }
  }
  throw new ErpError(lastError);
}

async function getToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedToken && cachedToken.expiresAt - 60_000 > Date.now()) {
    return cachedToken.value;
  }
  return login();
}

/** Authenticated request; signs in again once if the token is rejected. */
async function erpFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = async (token: string) =>
    fetchWithTimeout(`${apiUrl()}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });

  let response = await send(await getToken());
  if (response.status === 401) {
    response = await send(await getToken(true));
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
export async function checkErpLogin(): Promise<void> {
  await getToken(true);
}

/** Employees that tasks can be assigned to. */
export async function listErpEmployees(): Promise<ErpEmployee[]> {
  const response = await erpFetch("hrm/employees/?page_size=1000");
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
export async function findErpCompanyId(name: string): Promise<string> {
  if (cachedCompanyId?.name === name) return cachedCompanyId.id;
  const response = await erpFetch("master/companies/?page_size=500");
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
export async function createErpTask(input: ErpTaskInput): Promise<string | null> {
  // Same fields the ERP's own New Task form sends.
  const form = new FormData();
  form.append("title", input.title);
  if (input.companyId) form.append("company", input.companyId);
  form.append("due_date", input.dueDate);
  form.append("due_time", input.dueTime);
  form.append("description", "");
  form.append("assigned_to", input.assignedTo);
  form.append("priority", input.priority);
  form.append("status", "PENDING");

  const response = await erpFetch("projects/tasks/", { method: "POST", body: form });
  if (!response.ok) {
    throw new ErpError(
      `The ERP rejected the task (${await describeFailure(response)}).`,
      response.status
    );
  }
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const id = str(data?.id) || str((data?.data as Record<string, unknown> | undefined)?.id);
  return id || null;
}
