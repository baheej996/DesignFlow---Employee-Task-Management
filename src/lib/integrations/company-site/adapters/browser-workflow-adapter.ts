import type {
  CompanySiteAdapter,
  ExternalTaskCreatePayload,
  ExternalTaskCreateResult,
  ResolvedIntegrationConfig,
} from "../types";

/**
 * Modular adapter for browser-based task creation workflows (e.g., when the
 * existing company website has no REST API and requires form automation).
 *
 * Once the existing website URL, auth method, and form selectors are provided,
 * this adapter delegates a create-only browser run to a configured Playwright
 * runner endpoint (`COMPANY_SITE_BROWSER_WORKER_URL`) without performing any
 * edit, update, or delete actions.
 */
export class BrowserWorkflowCompanySiteAdapter implements CompanySiteAdapter {
  readonly mode = "browser_workflow" as const;

  constructor(private readonly config: ResolvedIntegrationConfig) {}

  async createTaskOnly(
    payload: ExternalTaskCreatePayload
  ): Promise<ExternalTaskCreateResult> {
    const targetUrl =
      this.config.workflowSelectors.createTaskUrl?.trim() ||
      this.config.targetUrl?.trim();

    const selectors = this.config.workflowSelectors;
    const workerUrl = process.env.COMPANY_SITE_BROWSER_WORKER_URL?.trim();

    const requestSummary = {
      targetUrl: targetUrl ?? null,
      idempotencyKey: payload.idempotencyKey,
      hasSelectors: Boolean(
        selectors.descriptionSelector && selectors.submitTaskSelector
      ),
      hasWorkerEndpoint: Boolean(workerUrl),
    };

    if (!targetUrl) {
      return {
        status: "not_configured",
        adapterMode: this.mode,
        message:
          "Browser workflow target URL is not configured yet. Provide the existing website URL and form selectors in Integration Settings.",
        requestSummary,
      };
    }

    if (
      !selectors.dateSelector ||
      !selectors.designerSelector ||
      !selectors.descriptionSelector ||
      !selectors.prioritySelector ||
      !selectors.submitTaskSelector
    ) {
      return {
        status: "failed",
        adapterMode: this.mode,
        message:
          "Browser workflow selectors are incomplete. Configure Date, Designer, Description, Priority, and Submit selectors in Integration Settings.",
        requestSummary,
      };
    }

    if (!workerUrl) {
      return {
        status: "failed",
        adapterMode: this.mode,
        message:
          "Browser automation runner is not connected yet. Set COMPANY_SITE_BROWSER_WORKER_URL in your environment or switch to REST API mode.",
        requestSummary,
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25_000);

    try {
      const response = await fetch(workerUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": payload.idempotencyKey,
          ...(process.env.COMPANY_SITE_BROWSER_WORKER_TOKEN
            ? {
                Authorization: `Bearer ${process.env.COMPANY_SITE_BROWSER_WORKER_TOKEN}`,
              }
            : {}),
        },
        body: JSON.stringify({
          action: "create_task_only",
          targetUrl,
          authType: this.config.authType,
          selectors,
          task: {
            idempotencyKey: payload.idempotencyKey,
            date: payload.date,
            designer: payload.designer,
            description: payload.description,
            priority: payload.priority,
          },
        }),
        signal: controller.signal,
      });

      const text = await response.text();
      let externalTaskId: string | undefined;
      try {
        const json = JSON.parse(text) as Record<string, unknown>;
        if (typeof json.externalTaskId === "string") {
          externalTaskId = json.externalTaskId;
        }
      } catch {
        // ignore non-json
      }

      if (!response.ok) {
        return {
          status: "failed",
          adapterMode: this.mode,
          httpStatus: response.status,
          message: `Browser worker failed (HTTP ${response.status}): ${text.slice(
            0,
            200
          )}`,
          requestSummary,
        };
      }

      return {
        status: "synced",
        adapterMode: this.mode,
        httpStatus: response.status,
        externalTaskId,
        message: "Created on existing company website via browser workflow.",
        requestSummary,
      };
    } catch (error) {
      return {
        status: "failed",
        adapterMode: this.mode,
        message:
          error instanceof Error
            ? error.message
            : "Browser workflow execution failed.",
        requestSummary,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
