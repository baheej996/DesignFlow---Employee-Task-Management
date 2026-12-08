import type { SupabaseClient } from "@supabase/supabase-js";
import type { TaskPriority } from "@/lib/types";
import { BrowserWorkflowCompanySiteAdapter } from "./adapters/browser-workflow-adapter";
import { RestApiCompanySiteAdapter } from "./adapters/rest-api-adapter";
import { UnconfiguredCompanySiteAdapter } from "./adapters/unconfigured-adapter";
import { getResolvedIntegrationConfig } from "./config";
import type { CompanySiteAdapter, ResolvedIntegrationConfig } from "./types";

export function createCompanySiteAdapter(
  config: ResolvedIntegrationConfig
): CompanySiteAdapter {
  if (!config.isEnabled || config.mode === "unconfigured") {
    return new UnconfiguredCompanySiteAdapter();
  }
  if (config.mode === "rest_api") {
    return new RestApiCompanySiteAdapter(config);
  }
  if (config.mode === "browser_workflow") {
    return new BrowserWorkflowCompanySiteAdapter(config);
  }
  return new UnconfiguredCompanySiteAdapter();
}

export interface SyncTaskOutcome {
  status: "synced" | "failed" | "not_configured" | "already_synced";
  message: string;
  externalTaskId?: string | null;
}

/**
 * Create-only synchronization with the existing company website.
 * Guarantees idempotency: if a task has already been synced once, retries are
 * blocked so duplicate tasks are never created on the existing website.
 */
export async function syncNewTaskToCompanySite(params: {
  supabase: SupabaseClient;
  taskId: string;
}): Promise<SyncTaskOutcome> {
  const { supabase, taskId } = params;

  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select(
      `
      id,
      assigned_date,
      description,
      priority,
      external_idempotency_key,
      external_sync_status,
      external_task_id,
      designer:designers ( name )
    `
    )
    .eq("id", taskId)
    .single();

  if (taskError || !task) {
    return {
      status: "failed",
      message: "Task not found for external synchronization.",
    };
  }

  // Guard 1: Task already marked synced
  if (task.external_sync_status === "synced") {
    await supabase.from("integration_logs").insert({
      task_id: task.id,
      idempotency_key: task.external_idempotency_key,
      adapter_mode: "dedup_guard",
      status: "duplicate_prevented",
      external_task_id: task.external_task_id,
      request_summary: { reason: "Task already marked synced" },
      error_message: "Skipped external creation to prevent duplicate task.",
    });

    return {
      status: "already_synced",
      externalTaskId: task.external_task_id,
      message: "Task was already created on the existing company website.",
    };
  }

  // Guard 2: Check audit log for an existing synced record with same idempotency key
  const { data: existingSuccess } = await supabase
    .from("integration_logs")
    .select("id, external_task_id")
    .eq("idempotency_key", task.external_idempotency_key)
    .eq("status", "synced")
    .maybeSingle();

  if (existingSuccess) {
    await supabase
      .from("tasks")
      .update({
        external_sync_status: "synced",
        external_task_id: existingSuccess.external_task_id,
        external_sync_error: null,
      })
      .eq("id", task.id);

    await supabase.from("integration_logs").insert({
      task_id: task.id,
      idempotency_key: task.external_idempotency_key,
      adapter_mode: "dedup_guard",
      status: "duplicate_prevented",
      external_task_id: existingSuccess.external_task_id,
      request_summary: { reason: "Matching synced idempotency key found" },
      error_message: "Skipped external creation to prevent duplicate task.",
    });

    return {
      status: "already_synced",
      externalTaskId: existingSuccess.external_task_id,
      message: "Task was already created on the existing company website.",
    };
  }

  const config = await getResolvedIntegrationConfig(supabase);
  const adapter = createCompanySiteAdapter(config);

  const designerRelation = task.designer as unknown;
  const designerName = Array.isArray(designerRelation)
    ? (designerRelation[0] as { name?: string } | undefined)?.name ?? "Unknown Designer"
    : (designerRelation as { name?: string } | null)?.name ?? "Unknown Designer";

  const result = await adapter.createTaskOnly({
    idempotencyKey: task.external_idempotency_key,
    date: task.assigned_date,
    designer: designerName,
    description: task.description,
    priority: task.priority as TaskPriority,
  });

  const nowIso = new Date().toISOString();

  await supabase.from("integration_logs").insert({
    task_id: task.id,
    idempotency_key: task.external_idempotency_key,
    adapter_mode: result.adapterMode,
    status: result.status,
    external_task_id: result.externalTaskId ?? null,
    request_summary: result.requestSummary,
    response_status: result.httpStatus ?? null,
    error_message: result.status === "synced" ? null : result.message,
  });

  await supabase
    .from("tasks")
    .update({
      external_sync_status: result.status,
      external_task_id: result.externalTaskId ?? null,
      external_sync_error: result.status === "synced" ? null : result.message,
      external_synced_at: result.status === "synced" ? nowIso : null,
    })
    .eq("id", task.id);

  return {
    status: result.status,
    externalTaskId: result.externalTaskId ?? null,
    message: result.message,
  };
}
