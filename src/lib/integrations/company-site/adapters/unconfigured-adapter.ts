import type {
  CompanySiteAdapter,
  ExternalTaskCreatePayload,
  ExternalTaskCreateResult,
} from "../types";

export class UnconfiguredCompanySiteAdapter implements CompanySiteAdapter {
  readonly mode = "unconfigured" as const;

  async createTaskOnly(
    payload: ExternalTaskCreatePayload
  ): Promise<ExternalTaskCreateResult> {
    return {
      status: "not_configured",
      adapterMode: this.mode,
      message:
        "Existing company website integration is not configured yet. Connect its API or browser workflow in Integration Settings.",
      requestSummary: {
        idempotencyKey: payload.idempotencyKey,
        date: payload.date,
        designer: payload.designer,
        priority: payload.priority,
      },
    };
  }
}
