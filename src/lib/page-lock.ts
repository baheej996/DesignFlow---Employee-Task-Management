// A shared secret code that guards every page except the task dashboard.
// Checked on the server (proxy + server action); the code never reaches the browser.

export const PAGE_LOCK_COOKIE = "df_page_unlock";
export const PAGE_LOCK_MAX_AGE = 60 * 60 * 12; // stay unlocked for 12 hours

// Pages that need the code. The dashboard ("/"), login and setup stay open.
const LOCKED_PREFIXES = ["/team", "/reports", "/performance"];

export function isLockedPath(pathname: string) {
  return LOCKED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function pageLockCode() {
  return process.env.PAGE_LOCK_CODE || "751030";
}

export function isCorrectPageLockCode(input: string) {
  const expected = pageLockCode();
  if (input.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= input.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

// The cookie holds a hash of the code, so changing the code locks everyone out again.
export async function pageLockToken() {
  const data = new TextEncoder().encode(`designflow-page-lock:v1:${pageLockCode()}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeNextPath(next: unknown) {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//")) {
    return "/team";
  }
  return isLockedPath(next.split("?")[0]) ? next : "/team";
}
