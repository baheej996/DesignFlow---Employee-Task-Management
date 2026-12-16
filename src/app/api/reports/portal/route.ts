import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import type { PortalSendResult } from "@/lib/types";

export const maxDuration = 60;

const TIMEOUT_MS = 50_000;
/** Vercel refuses request bodies over 4.5 MB. */
const MAX_BASE64_LENGTH = 4_000_000;
const UNCERTAIN =
  "The Team Portal didn't confirm the report, so it may or may not have arrived. Check the portal before sending again.";

/**
 * Sends one daily report PDF to the Team Portal, the way its own "Upload PDF" does.
 * The portal's address comes from TEAM_PORTAL_URL (set in Vercel) and is kept out of
 * this repository, which is public, because the portal accepts uploads without a login.
 */
export async function POST(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Please sign in again." : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  let uploadUrl: string;
  try {
    uploadUrl = new URL("/api/reports/upload-pdfs", process.env.TEAM_PORTAL_URL?.trim()).href;
  } catch {
    return NextResponse.json(
      { error: "Sending to the Team Portal is not set up on this site yet." },
      { status: 503 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    date?: unknown;
    pdf?: unknown;
  } | null;
  const date = typeof body?.date === "string" ? body.date : "";
  const pdf = typeof body?.pdf === "string" ? body.pdf : "";
  // "JVBERi0" is base64 for "%PDF-".
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^JVBERi0[A-Za-z0-9+/]+=*$/.test(pdf)) {
    return NextResponse.json({ error: "The report could not be read." }, { status: 400 });
  }
  if (pdf.length > MAX_BASE64_LENGTH) {
    return NextResponse.json({ error: "This report is too large to send." }, { status: 413 });
  }

  let response: Response;
  let payload: { error?: unknown; results?: Record<string, unknown>[] } | null;
  try {
    response = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        files: [
          {
            filename: `daily-work-report-${date}.pdf`,
            data_base64: `data:application/pdf;base64,${pdf}`,
          },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    payload = await response.json();
  } catch {
    return NextResponse.json({ error: UNCERTAIN }, { status: 502 });
  }

  const text = (value: unknown) => (typeof value === "string" ? value.slice(0, 300) : "");
  const result = Array.isArray(payload?.results) ? payload.results[0] : undefined;
  if (response.ok && (result?.status === "imported" || result?.status === "duplicate")) {
    const sent: PortalSendResult = {
      status: result.status,
      leadName: text(result.lead_name),
      reportDate: text(result.report_date),
      itemCount: Number(result.item_count) || 0,
    };
    return NextResponse.json(sent);
  }

  const reason = text(result?.error) || text(payload?.error);
  if (response.status >= 500 || !reason) {
    return NextResponse.json({ error: UNCERTAIN }, { status: 502 });
  }
  return NextResponse.json(
    { error: `The Team Portal did not accept the report: ${reason}` },
    { status: 502 }
  );
}
