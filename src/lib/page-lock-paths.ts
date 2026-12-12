// Safe to import in client code: holds no secret.

// Pages that need the secret code. The dashboard ("/"), login and setup stay open.
const LOCKED_PREFIXES = ["/team", "/reports", "/performance"];

export function isLockedPath(pathname: string) {
  return LOCKED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
