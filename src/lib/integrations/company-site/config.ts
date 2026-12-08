import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  BrowserWorkflowSelectors,
  FieldMappingConfig,
  IntegrationAuthType,
  IntegrationConfigPublic,
  IntegrationMode,
} from "@/lib/types";
import type { ResolvedIntegrationConfig } from "./types";

const DEFAULT_FIELD_MAPPING: FieldMappingConfig = {
  date: "date",
  designer: "designer",
  description: "description",
  priority: "priority",
  idempotencyKey: "idempotencyKey",
};

export async function getResolvedIntegrationConfig(
  supabase: SupabaseClient
): Promise<ResolvedIntegrationConfig> {
  const { data } = await supabase
    .from("integration_configs")
    .select("*")
    .eq("id", "company_website")
    .maybeSingle();

  const envUrl = process.env.COMPANY_SITE_TARGET_URL?.trim() || null;
  const envMode = process.env.COMPANY_SITE_INTEGRATION_MODE?.trim() as
    | IntegrationMode
    | undefined;
  const envAuthType = process.env.COMPANY_SITE_AUTH_TYPE?.trim() as
    | IntegrationAuthType
    | undefined;
  const envAuthHeader = process.env.COMPANY_SITE_AUTH_HEADER?.trim();
  const envAuthSecret = process.env.COMPANY_SITE_AUTH_SECRET?.trim() || null;

  const envOverrideActive = Boolean(envUrl);

  const dbMapping =
    data?.field_mapping && typeof data.field_mapping === "object"
      ? (data.field_mapping as Partial<FieldMappingConfig>)
      : {};

  const dbSelectors =
    data?.workflow_selectors && typeof data.workflow_selectors === "object"
      ? (data.workflow_selectors as BrowserWorkflowSelectors)
      : {};

  return {
    mode: envOverrideActive
      ? envMode || "rest_api"
      : ((data?.mode as IntegrationMode) ?? "unconfigured"),
    isEnabled: envOverrideActive ? true : Boolean(data?.is_enabled),
    targetUrl: envUrl ?? data?.target_url ?? null,
    httpMethod: data?.http_method === "PUT" ? "PUT" : "POST",
    authType: envOverrideActive
      ? envAuthType || "bearer"
      : ((data?.auth_type as IntegrationAuthType) ?? "none"),
    authHeaderName:
      (envOverrideActive && envAuthHeader) ||
      data?.auth_header_name ||
      "Authorization",
    authSecret: envAuthSecret ?? data?.auth_secret ?? null,
    fieldMapping: {
      ...DEFAULT_FIELD_MAPPING,
      ...dbMapping,
    },
    workflowSelectors: dbSelectors,
    envOverrideActive,
    updatedAt: data?.updated_at ?? new Date().toISOString(),
  };
}

export function toPublicIntegrationConfig(
  config: ResolvedIntegrationConfig
): IntegrationConfigPublic {
  return {
    id: "company_website",
    mode: config.mode,
    is_enabled: config.isEnabled,
    target_url: config.targetUrl,
    http_method: config.httpMethod,
    auth_type: config.authType,
    auth_header_name: config.authHeaderName,
    has_auth_secret: Boolean(config.authSecret),
    field_mapping: config.fieldMapping,
    workflow_selectors: config.workflowSelectors,
    updated_at: config.updatedAt,
    env_override_active: config.envOverrideActive,
  };
}
