"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  PAGE_LOCK_COOKIE,
  PAGE_LOCK_MAX_AGE,
  isCorrectPageLockCode,
  pageLockToken,
  safeNextPath,
} from "@/lib/page-lock";

export type UnlockState = { error?: string };

export async function unlockAction(
  _prev: UnlockState,
  formData: FormData
): Promise<UnlockState> {
  const code = String(formData.get("code") ?? "").trim();
  const next = safeNextPath(formData.get("next"));

  if (!isCorrectPageLockCode(code)) {
    // Slow down guessing.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return { error: "Wrong code. Please try again." };
  }

  const cookieStore = await cookies();
  cookieStore.set(PAGE_LOCK_COOKIE, await pageLockToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PAGE_LOCK_MAX_AGE,
  });

  redirect(next);
}

export async function lockPagesAction() {
  const cookieStore = await cookies();
  cookieStore.delete(PAGE_LOCK_COOKIE);
  redirect("/");
}
