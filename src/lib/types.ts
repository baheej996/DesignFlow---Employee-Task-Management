export const TASK_PRIORITIES = [
  "Major",
  "Complex",
  "Standard",
  "Routine",
] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const MAX_ITEM_COUNT = 10000;

/** Item count of a task; 1 when the column is missing (pre-migration rows). */
export function getItemCount(task: { item_count?: number | null }): number {
  return task.item_count && task.item_count > 0 ? task.item_count : 1;
}

/** Parses a user-supplied item count. Returns null when invalid. */
export function parseItemCount(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(String(value ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= MAX_ITEM_COUNT ? n : null;
}

export const WORK_SOURCES = ["inhouse", "outsource"] as const;

export type WorkSource = (typeof WORK_SOURCES)[number];

export const WORK_SOURCE_LABELS: Record<WorkSource, string> = {
  inhouse: "In-house",
  outsource: "Outsource",
};

/** Work source of a task; "inhouse" when the column is missing (pre-migration rows). */
export function getWorkSource(task: { work_source?: string | null }): WorkSource {
  return task.work_source === "outsource" ? "outsource" : "inhouse";
}

export function isWorkSource(value: unknown): value is WorkSource {
  return typeof value === "string" && (WORK_SOURCES as readonly string[]).includes(value);
}

/** Today's date in the browser's local time zone, as YYYY-MM-DD. */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Whole days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export type DueState = "overdue" | "due_today" | "due_soon" | "upcoming" | "done";

/**
 * Where a task stands against its due date, or null when it has none.
 * "due_soon" covers tomorrow and the day after.
 */
export function getDueState(
  task: { due_date?: string | null; is_completed: boolean },
  today: string = getLocalDateString()
): DueState | null {
  if (!task.due_date) return null;
  if (task.is_completed) return "done";
  const days = daysBetween(today, task.due_date);
  if (days < 0) return "overdue";
  if (days === 0) return "due_today";
  if (days <= 2) return "due_soon";
  return "upcoming";
}

/** Maximum number of tasks that can be added in a single bulk request. */
export const MAX_BULK_TASKS = 50;

export type ColorToken =
  | "indigo"
  | "sky"
  | "emerald"
  | "amber"
  | "rose"
  | "violet";

export const COLOR_TOKENS: ColorToken[] = [
  "indigo",
  "sky",
  "emerald",
  "amber",
  "rose",
  "violet",
];

export interface Designer {
  id: string;
  name: string;
  role: string;
  email: string | null;
  color_token: ColorToken;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type ExternalSyncStatus =
  | "pending"
  | "synced"
  | "failed"
  | "not_configured";

export type ReviewStatus =
  | "not_submitted"
  | "submitted"
  | "revision_required"
  | "approved"
  | "reopened";

/**
 * Review summary columns added by migration 0002_review_management.sql.
 * They are optional so the app keeps working before that migration is applied.
 */
export interface TaskReviewFields {
  review_status?: ReviewStatus;
  submission_count?: number;
  review_count?: number;
  revision_count?: number;
  reopen_count?: number;
  first_submission_approved?: boolean | null;
  first_submission_bonus_awarded?: boolean;
  bonus_points?: number | string;
  deduction_points?: number | string;
  last_submitted_at?: string | null;
  last_reviewed_at?: string | null;
  approved_at?: string | null;
}

export interface TaskItem extends TaskReviewFields {
  id: string;
  assigned_date: string;
  /** null while the task is unassigned (migration 0007). */
  designer_id: string | null;
  description: string;
  priority: TaskPriority;
  /** Number of items delivered under this task (migration 0004). Optional until applied. */
  item_count?: number;
  /** In-house or outsourced work (migration 0006). Optional until applied. */
  work_source?: WorkSource;
  /** Optional deadline, YYYY-MM-DD (migration 0008). Optional until applied. */
  due_date?: string | null;
  is_completed: boolean;
  completed_at: string | null;
  created_by: string | null;
  external_idempotency_key: string;
  external_sync_status: ExternalSyncStatus;
  external_task_id: string | null;
  external_sync_error: string | null;
  external_synced_at: string | null;
  created_at: string;
  updated_at: string;
  designer: {
    id: string;
    name: string;
    role: string;
    color_token: ColorToken;
    is_active: boolean;
  } | null;
}

export type ReviewEventType =
  | "submission"
  | "approved"
  | "revision_required"
  | "reopened";

export interface ReviewEvent {
  id: string;
  task_id: string | null;
  designer_id: string | null;
  designer_name: string;
  task_description: string;
  task_priority: TaskPriority;
  event_type: ReviewEventType;
  round_number: number;
  review_number: number | null;
  revision_number: number | null;
  is_first_submission: boolean;
  feedback: string | null;
  submitted_at: string | null;
  occurred_at: string;
  bonus_points: number | string;
  deduction_points: number | string;
  actor_name: string | null;
  created_at: string;
}

export type DeductionMode = "flat" | "escalating";

export interface PerformanceSettings {
  first_submission_bonus: number;
  revision_deduction: number;
  deduction_mode: DeductionMode;
  free_revisions: number;
  max_deduction_per_task: number | null;
  updated_at: string | null;
}

export interface ManagerProfile {
  user_id: string;
  email: string;
  full_name: string | null;
  is_active: boolean;
  created_at: string;
}

export type IntegrationMode =
  | "unconfigured"
  | "rest_api"
  | "browser_workflow";

export type IntegrationAuthType =
  | "none"
  | "bearer"
  | "api_key_header"
  | "basic"
  | "custom_header";

export interface FieldMappingConfig {
  date: string;
  designer: string;
  description: string;
  priority: string;
  idempotencyKey: string;
}

export interface BrowserWorkflowSelectors {
  loginUrl?: string;
  usernameSelector?: string;
  passwordSelector?: string;
  submitLoginSelector?: string;
  createTaskUrl?: string;
  dateSelector?: string;
  designerSelector?: string;
  descriptionSelector?: string;
  prioritySelector?: string;
  submitTaskSelector?: string;
  successIndicatorSelector?: string;
}

export interface IntegrationConfigPublic {
  id: string;
  mode: IntegrationMode;
  is_enabled: boolean;
  target_url: string | null;
  http_method: "POST" | "PUT";
  auth_type: IntegrationAuthType;
  auth_header_name: string;
  has_auth_secret: boolean;
  field_mapping: FieldMappingConfig;
  workflow_selectors: BrowserWorkflowSelectors;
  updated_at: string;
  env_override_active: boolean;
}

export interface IntegrationLogItem {
  id: string;
  task_id: string;
  idempotency_key: string;
  adapter_mode: string;
  status: "synced" | "failed" | "not_configured" | "duplicate_prevented";
  external_task_id: string | null;
  request_summary: Record<string, unknown>;
  response_status: number | null;
  error_message: string | null;
  created_at: string;
}
