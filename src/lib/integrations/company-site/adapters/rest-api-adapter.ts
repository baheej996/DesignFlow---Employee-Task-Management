import type {
  CompanySiteAdapter,
  ExternalTaskCreatePayload,
  ExternalTaskCreateResult,
  ResolvedIntegrationConfig,
} from "../types";

export class RestApiCompanySiteAdapter implements CompanySiteAdapter {
  readonly mode = "rest_api" as const;

  constructor(private readonly config: ResolvedIntegrationConfig) {}

  async createTaskOnly(
    payload: ExternalTaskCreatePayload
  ): Promise<ExternalTaskCreateResult> {
    const targetUrl = this.config.targetUrl?.trim();
    if (!targetUrl) {
      return {
        status: "not_configured",
        adapterMode: this.mode,
        message: "Target API URL is not configured.",
        requestSummary: { idempotencyKey: payload.idempotencyKey },
      };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(targetUrl);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        throw new Error("URL must start with http:// or https://");
      }
    } catch (err) {
      return {
        status: "failed",
        adapterMode: this.mode,
        message:
          err instanceof Error ? err.message : "Invalid target API URL.",
        requestSummary: { targetUrl, idempotencyKey: payload.idempotencyKey },
      };
    }

    const mapping = this.config.fieldMapping;
    const bodyPayload: Record<string, string> = {
      [mapping.date || "date"]: payload.date,
      [mapping.designer || "designer"]: payload.designer,
      [mapping.description || "description"]: payload.description,
      [mapping.priority || "priority"]: payload.priority,
      [mapping.idempotencyKey || "idempotencyKey"]: payload.idempotencyKey,
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Idempotency-Key": payload.idempotencyKey,
    };

    if (this.config.authType !== "none" && this.config.authSecret) {
      const headerName = this.config.authHeaderName || "Authorization";
      if (this.config.authType === "bearer") {
        headers[headerName] = `Bearer ${this.config.authSecret}`;
      } else if (this.config.authType === "basic") {
        const encoded = Buffer.from(this.config.authSecret).toString("base64");
        headers[headerName] = `Basic ${encoded}`;
      } else {
        headers[headerName] = this.config.authSecret;
      }
    }

    const requestSummary = {
      url: parsedUrl.toString(),
      method: this.config.httpMethod,
      idempotencyKey: payload.idempotencyKey,
      mappedFields: Object.keys(bodyPayload),
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);

    try {
      const response = await fetch(parsedUrl.toString(), {
        method: this.config.httpMethod,
        headers,
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      const responseText = await response.text();
      let externalTaskId: string | undefined;

      try {
        const json = JSON.parse(responseText) as Record<string, unknown>;
        const candidate =
          json.id ??
          json.taskId ??
          json.task_id ??
          (json.data && typeof json.data === "object"
            ? (json.data as Record<string, unknown>).id
            : undefined);
        if (typeof candidate === "string" || typeof candidate === "number") {
          externalTaskId = String(candidate);
        }
      } catch {
        // Non-JSON responses are acceptable if HTTP status is 2xx
      }

      if (!response.ok) {
        return {
          status: "failed",
          adapterMode: this.mode,
          httpStatus: response.status,
          message: `Existing company site returned HTTP ${response.status}: ${
            responseText.slice(0, 200) || response.statusText
          }`,
          requestSummary,
        };
      }

      return {
        status: "synced",
        adapterMode: this.mode,
        httpStatus: response.status,
        externalTaskId,
        message: externalTaskId
          ? `Created on existing company website (External ID: ${externalTaskId}).`
          : "Created on existing company website.",
        requestSummary,
      };
    } catch (error) {
      const message =
        error instanceof Error && error.name === "AbortError"
          ? "Request to existing company website timed out after 12s."
          : error instanceof Error
          ? error.message
          : "Network error communicating with existing company website.";

      return {
        status: "failed",
        adapterMode: this.mode,
        message,
        requestSummary,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
