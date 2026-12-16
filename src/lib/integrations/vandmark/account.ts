/*
 * SERVER ONLY. Decides which ERP account a lead works through.
 *
 * Each lead saves their own ERP login on the My Team page. It is encrypted here
 * with VANDMARK_ERP_LOGIN_KEY before it is stored (migration 0015) and is never
 * sent back to the browser, apart from the lead's own username. The owner may
 * instead use the login in VANDMARK_ERP_USERNAME / VANDMARK_ERP_PASSWORD; nobody
 * else ever falls back to it, because they would act under the owner's name.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ErpError, type ErpAccount } from "./erp-client";

export const NO_ERP_LOGIN = "Add your ERP login on the My Team page first.";

interface Lead {
  user_id: string;
  is_owner: boolean;
}

function encryptionKey(): Buffer | null {
  const secret = process.env.VANDMARK_ERP_LOGIN_KEY?.trim() ?? "";
  return secret.length >= 32 ? createHash("sha256").update(secret).digest() : null;
}

/** Whether this site has the key needed to store logins. */
export function canSaveErpLogin(): boolean {
  return encryptionKey() !== null;
}

// The user id is bound to the encrypted text, so a copy under another user won't open.
function encrypt(account: ErpAccount, userId: string): string {
  const key = encryptionKey();
  if (!key) throw new ErpError("Saving ERP logins is not set up on this site yet.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(userId));
  const data = Buffer.concat([
    cipher.update(JSON.stringify([account.username, account.password]), "utf8"),
    cipher.final(),
  ]);
  return ["v1", iv, cipher.getAuthTag(), data]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
}

function decrypt(stored: string, userId: string): ErpAccount {
  try {
    const key = encryptionKey();
    const [version, iv, tag, data] = stored.split(".");
    if (!key || version !== "v1") throw new Error("unreadable");
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), {
      authTagLength: 16,
    })
      .setAAD(Buffer.from(userId))
      .setAuthTag(Buffer.from(tag, "base64url"));
    const text = Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const [username, password] = JSON.parse(text) as [string, string];
    return { username, password, saved: true };
  } catch {
    throw new ErpError("Your saved ERP login can't be read any more. Please enter it again.");
  }
}

/** The ERP account this lead works through, or null when they have none. */
export async function loadErpAccount(
  supabase: SupabaseClient,
  lead: Lead
): Promise<ErpAccount | null> {
  const { data, error } = await supabase
    .from("erp_logins")
    .select("encrypted_login")
    .eq("user_id", lead.user_id)
    .maybeSingle();
  if (error) throw new ErpError(`Could not load your ERP login: ${error.message}`);
  if (data) return decrypt(data.encrypted_login as string, lead.user_id);

  const username = process.env.VANDMARK_ERP_USERNAME?.trim();
  const password = process.env.VANDMARK_ERP_PASSWORD;
  return lead.is_owner && username && password ? { username, password, saved: false } : null;
}

/** Same as loadErpAccount, but throws when the lead has no ERP login. */
export async function requireErpAccount(
  supabase: SupabaseClient,
  lead: Lead
): Promise<ErpAccount> {
  const account = await loadErpAccount(supabase, lead);
  if (!account) throw new ErpError(NO_ERP_LOGIN, 503);
  return account;
}

export async function saveErpAccount(
  supabase: SupabaseClient,
  lead: Lead,
  account: ErpAccount
): Promise<void> {
  const { error } = await supabase.from("erp_logins").upsert({
    user_id: lead.user_id,
    encrypted_login: encrypt(account, lead.user_id),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new ErpError(`Could not save your ERP login: ${error.message}`);
}
