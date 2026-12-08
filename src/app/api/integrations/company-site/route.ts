import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  getResolvedIntegrationConfig,
  toPublicIntegrationConfig,
} from "@/lib/integrations/company-site/config";
import type {
  BrowserWorkflowSelectors,
  FieldMappingConfig,
  IntegrationAuthType,
  IntegrationMode,
} from "@/lib/types";

const VALID_MODES: IntegrationMode[] = [
  "unconfigured",
  "rest_api",
  "browser_workflow",
];

const VALID_AUTH_TYPES: IntegrationAuthType[] = [
  "none",
  "bearer",
  "api_key_header",
  "basic",
  "custom_header",
];

export async function GET() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  const config = await getResolvedIntegrationConfig(auth.supabase);

  const { data: logs, error: logsError } = await auth.supabase
    .from("integration_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (logsError) {
    return NextResponse.json({ error: logsError.message }, { status: 500 });
  }

  return NextResponse.json({
    config: toPublicIntegrationConfig(config),
    logs: logs ?? [],
  });
}

export async function PUT(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const mode = String(body.mode ?? "unconfigured") as IntegrationMode;
  if (!VALID_MODES.includes(mode)) {
    return NextResponse.json(
      { error: "Invalid integration mode." },
      { status: 400 }
    );
  }

  const authType = String(body.auth_type ?? "none") as IntegrationAuthType;
  if (!VALID_AUTH_TYPES.includes(authType)) {
    return NextResponse.json(
      { error: "Invalid authentication type." },
      { status: 400 }
    );
  }

  const targetUrl = body.target_url
    ? String(body.target_url).trim()
    : null;

  if (targetUrl) {
    try {
      const parsed = new URL(targetUrl);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("URL must use http:// or https://");
      }
    } catch {
      return NextResponse.json(
        { error: "Target URL must be a valid http:// or https:// URL." },
        { status: 400 }
      );
    }
  }

  const httpMethod = body.http_method === "PUT" ? "PUT" : "POST";
  const isEnabled = mode !== "unconfigured" && Boolean(body.is_enabled);
  const authHeaderName =
    String(body.auth_header_name ?? "Authorization").trim() || "Authorization";

  const fieldMapping =
    body.field_mapping && typeof body.field_mapping === "object"
      ? (body.field_mapping as FieldMappingConfig)
      : {
          date: "date",
          designer: "designer",
          description: "description",
          priority: "priority",
          idempotencyKey: "idempotencyKey",
        };

  const workflowSelectors =
    body.workflow_selectors && typeof body.workflow_selectors === "object"
      ? (body.workflow_selectors as BrowserWorkflowSelectors)
      : {};

  const updatePayload: Record<string, unknown> = {
    id: "company_website",
    mode,
    is_enabled: isEnabled,
    target_url: targetUrl,
    http_method: httpMethod,
    auth_type: authType,
    auth_header_name: authHeaderName,
    field_mapping: fieldMapping,
    workflow_selectors: workflowSelectors,
  };

  if (body.clear_auth_secret === true) {
    updatePayload.auth_secret = null;
  } else if (
    typeof body.auth_secret === "string" &&
    body.auth_secret.trim().length > 0
  ) {
    updatePayload.auth_secret = body.auth_secret.trim();
  }

  const { error } = await auth.supabase
    .from("integration_configs")
    .upsert(updatePayload, { onConflict: "id" });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const resolved = await getResolvedIntegrationConfig(auth.supabase);
  return NextResponse.json({ config: toPublicIntegrationConfig(resolved) });
}
