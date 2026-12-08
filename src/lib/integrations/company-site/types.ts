import type {
  BrowserWorkflowSelectors,
  FieldMappingConfig,
  IntegrationAuthType,
  IntegrationMode,
  TaskPriority,
} from "@/lib/types";

export interface ExternalTaskCreatePayload {
  idempotencyKey: string;
  date: string;
  designer: string;
  description: string;
  priority: TaskPriority;
}

export interface ExternalTaskCreateResult {
  status: "synced" | "failed" | "not_configured";
  adapterMode: IntegrationMode;
  externalTaskId?: string;
  httpStatus?: number;
  message: string;
  requestSummary: Record<string, unknown>;
}

/**
 * Modular integration contract.
 * Intentionally exposes ONLY `createTaskOnly` — updates, edits,
 * completions, and deletions on the existing company website are disallowed.
 */
export interface CompanySiteAdapter {
  readonly mode: IntegrationMode;
  createTaskOnly(
    payload: ExternalTaskCreatePayload
  ): Promise<ExternalTaskCreateResult>;
}

export interface ResolvedIntegrationConfig {
  mode: IntegrationMode;
  isEnabled: boolean;
  targetUrl: string | null;
  httpMethod: "POST" | "PUT";
  authType: IntegrationAuthType;
  authHeaderName: string;
  authSecret: string | null;
  fieldMapping: FieldMappingConfig;
  workflowSelectors: BrowserWorkflowSelectors;
  envOverrideActive: boolean;
  updatedAt: string;
}
