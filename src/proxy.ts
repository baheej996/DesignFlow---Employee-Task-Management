import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { updateSession } from "@/lib/supabase/proxy";
import { PAGE_LOCK_COOKIE, getPageLockState, isLockedPath } from "@/lib/page-lock";

export async function proxy(request: NextRequest) {
  const response = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  // Signed-out visitors are already being sent to /login (or /setup).
  if (response.headers.has("location") || !isLockedPath(pathname)) {
    return response;
  }

  // updateSession has already refreshed the session cookies on this request.
  const { url, key } = getSupabaseEnv();
  const supabase = createServerClient(url, key, {
    cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
  });
  const state = await getPageLockState(
    supabase,
    request.cookies.get(PAGE_LOCK_COOKIE)?.value
  );
  if (state !== "locked") return response;

  const unlockUrl = request.nextUrl.clone();
  unlockUrl.pathname = "/unlock";
  unlockUrl.search = `?next=${encodeURIComponent(pathname + search)}`;
  const redirect = NextResponse.redirect(unlockUrl);
  // Keep any refreshed Supabase session cookies.
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icon\\.svg|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
