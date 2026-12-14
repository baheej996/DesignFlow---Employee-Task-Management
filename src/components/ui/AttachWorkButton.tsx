"use client";

import { useRef, useState } from "react";
import { Loader2, Paperclip } from "lucide-react";
import { DESCRIBE_WORK_MAX_BYTES, DESCRIBE_WORK_TYPES } from "@/lib/types";

/** Longest side, in pixels, an image is shrunk to before it is sent. */
const MAX_IMAGE_SIDE = 1600;

/** Shrinks a large image to a JPEG so it uploads fast and stays under the size limit. */
async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1024 * 1024) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // White background so transparent PNGs don't turn black as JPEG.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85)
    );
    return blob ?? file;
  } finally {
    bitmap.close();
  }
}

/**
 * "Attach work" button: sends an image or PDF to be described by Gemini and
 * hands back the description. The file is never saved anywhere: it is only
 * held for the request and dropped as soon as the description arrives.
 */
export function AttachWorkButton({
  onDescription,
  onError,
  onBusyChange,
  disabled = false,
}: {
  onDescription: (description: string) => void;
  onError: (message: string) => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  function setBusyState(value: boolean) {
    setBusy(value);
    onBusyChange?.(value);
  }

  async function handleFile(file: File) {
    if (!(DESCRIBE_WORK_TYPES as readonly string[]).includes(file.type)) {
      onError("Attach a JPG, PNG, WebP or PDF file.");
      return;
    }
    setBusyState(true);
    try {
      const upload = file.type.startsWith("image/") ? await shrinkImage(file) : file;
      if (upload.size > DESCRIBE_WORK_MAX_BYTES) {
        onError("The file is too large (max 4 MB). Attach a smaller preview.");
        return;
      }
      const form = new FormData();
      form.append("file", upload, file.name);
      const response = await fetch("/api/describe-work", { method: "POST", body: form });
      const data = (await response.json().catch(() => ({}))) as {
        description?: string;
        error?: string;
      };
      if (!response.ok || !data.description) {
        onError(data.error || "Could not describe the file. Please type the description.");
        return;
      }
      onDescription(data.description);
    } catch {
      onError("Could not describe the file. Please type the description.");
    } finally {
      setBusyState(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={DESCRIBE_WORK_TYPES.join(",")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Clear the picker so the file isn't kept and the same file can be picked again.
          e.target.value = "";
          if (file) void handleFile(file);
        }}
      />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
        title="Attach the work (image or PDF) to write the description automatically. The file is not saved."
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-indigo-700 disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-wait"
      >
        {busy ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <Paperclip className="h-3 w-3" />
        )}
        {busy ? "Describing..." : "Attach work"}
      </button>
    </>
  );
}
