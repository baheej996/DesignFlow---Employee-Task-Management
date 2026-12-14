import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { GeminiError, describeWork } from "@/lib/ai/gemini";
import { DESCRIBE_WORK_MAX_BYTES, DESCRIBE_WORK_TYPES } from "@/lib/types";

export const maxDuration = 60;

/**
 * Writes a work description for an attached image or PDF. The file is held in
 * memory only for this request: it is never saved, so nothing needs deleting.
 */
export async function POST(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
  }
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Attach a file." }, { status: 400 });
  }
  if (!(DESCRIBE_WORK_TYPES as readonly string[]).includes(file.type)) {
    return NextResponse.json(
      { error: "Attach a JPG, PNG, WebP or PDF file." },
      { status: 400 }
    );
  }
  if (file.size > DESCRIBE_WORK_MAX_BYTES) {
    return NextResponse.json(
      { error: "The file is too large (max 4 MB). Attach a smaller preview." },
      { status: 413 }
    );
  }

  try {
    const description = await describeWork({
      mimeType: file.type,
      data: await file.arrayBuffer(),
    });
    return NextResponse.json({ description });
  } catch (err) {
    const status = err instanceof GeminiError ? err.httpStatus : 500;
    const message =
      err instanceof Error ? err.message : "Could not describe the file.";
    return NextResponse.json({ error: message }, { status });
  }
}
