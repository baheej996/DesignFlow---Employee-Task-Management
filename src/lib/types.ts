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

export const MAX_TITLE_LENGTH = 200;

/** Title of a team lead's daily task, e.g. "LEADING MEDIA TEAM". */
export function getLeadTaskTitle(teamName: string): string {
  // "Media Team" and "Media" both give "LEADING MEDIA TEAM".
  const name = teamName.trim().replace(/\s+team$/i, "").toUpperCase();
  return `LEADING ${name} TEAM`;
}

/** Text that names a task in one line: its description, or its title when it has none. */
export function getTaskText(task: { description: string; title?: string | null }): string {
  return task.description.trim() || task.title?.trim() || "Untitled task";
}

/** Files that can be attached to auto-fill a work description. */
export const DESCRIBE_WORK_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

/** Upload limit for auto description; stays under Vercel's 4.5 MB request cap. */
export const DESCRIBE_WORK_MAX_BYTES = 4 * 1024 * 1024;

export const WORK_SOURCES =["inhouse", "outsource"] as const;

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

/**
 * The day a completed task counts for in work reports: the day it was marked
 * done, in the browser's time zone. Tasks completed before the time was saved
 * fall back to their assignment date.
 */
export function getCompletedDate(
  task: Pick<TaskItem, "completed_at" | "assigned_date">
): string {
  if (!task.completed_at) return task.assigned_date;
  const date = new Date(task.completed_at);
  return Number.isNaN(date.getTime()) ? task.assigned_date : getLocalDateString(date);
}

/** The completion time to save for a "Done on" day: now for today, otherwise midday. */
export function completedAtForDate(dateStr: string): string {
  if (dateStr >= getLocalDateString()) return new Date().toISOString();
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0).toISOString();
}

const TIME_REGEX =/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

/** Normalizes a user-supplied or database time ("HH:MM" or "HH:MM:SS") to "HH:MM". Null when invalid. */
export function parseTimeString(value: unknown): string | null {
  const s = String(value ?? "").trim();
  return TIME_REGEX.test(s) ? s.slice(0, 5) : null;
}

/** A task's due time as "HH:MM", or "" when it has none. */
export function getDueTime(task: { due_time?: string | null }): string {
  return parseTimeString(task.due_time) ?? "";
}

/**
 * The moment a task is due, in the viewer's local time zone: its due date at
 * its due time, or the end of that day when no time is set. Null without a due date.
 */
export function getDueDeadline(task: {
  due_date?: string | null;
  due_time?: string | null;
}): Date | null {
  if (!task.due_date) return null;
  const [y, m, d] = task.due_date.split("-").map(Number);
  const time = getDueTime(task);
  if (!time) return new Date(y, m - 1, d, 23, 59, 59, 999);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm);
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
  /** ERP employee this designer is assigned as (migration 0010). */
  erp_employee_id?: string | null;
  erp_employee_name?: string | null;
  created_at: string;
  updated_at: string;
}

export type ExternalSyncStatus =
  | "pending"
  | "syncing"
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

export type TaskActivityAction =
  | "created"
  | "deleted"
  | "completed"
  | "reopened"
  | "assigned"
  | "unassigned"
  | "reassigned"
  | "description_added"
  | "edited";

/** One entry of the task history (migration 0017), kept for two days. */
export interface TaskActivity {
  id: number;
  task_id: string;
  action: TaskActivityAction;
  task_label: string;
  designer_name: string | null;
  previous_designer_name: string | null;
  changes: Array<{ field: string; from: unknown; to: unknown }> | null;
  occurred_at: string;
}

export interface TaskItem extends TaskReviewFields {
  id: string;
  assigned_date: string;
  /** null while the task is unassigned (migration 0007). */
  designer_id: string | null;
  /** Short work title (migration 0011); null on older tasks. Optional until applied. */
  title?: string | null;
  description: string;
  priority: TaskPriority;
  /** Number of items delivered under this task (migration 0004). Optional until applied. */
  item_count?: number;
  /** In-house or outsourced work (migration 0006). Optional until applied. */
  work_source?: WorkSource;
  /** Optional deadline, YYYY-MM-DD (migration 0008). Optional until applied. */
  due_date?: string | null;
  /** Optional time of day for the due date, "HH:MM:SS" (migration 0009). */
  due_time?: string | null;
  /** Whether this task is also created on the company ERP (migration 0010). */
  sync_to_erp?: boolean;
  /** ERP task request this task was approved from (migration 0013). */
  erp_request_id?: string | null;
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

/** A task a designer requested on the ERP, waiting for approval. */
export interface ErpTaskRequest {
  id: string;
  title: string;
  description: string;
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  dueDate: string | null;
  status: string;
  /** ERP employee who made the request. */
  employeeId: string;
  employeeName: string;
  approverId: string;
  createdAt: string | null;
  attachments: { name: string; url: string }[];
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
  /** Team this lead manages; null until the owner approves them (migration 0014). */
  team_id: string | null;
  /** The one account that creates teams and approves leads. */
  is_owner: boolean;
  created_at: string;
}

export interface Team {
  id: string;
  name: string;
  created_at: string;
}

/** A new lead who has been sent a sign-up link but hasn't used it yet. */
export interface LeadInvite {
  id: string;
  token: string;
  email: string;
  full_name: string;
  team_id: string;
  expires_at: string;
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

/** What the Team Portal reported after a daily report was sent to it. */
export interface PortalSendResult {
  status: "imported" | "duplicate";
  leadName: string;
  reportDate: string;
  itemCount: number;
}
