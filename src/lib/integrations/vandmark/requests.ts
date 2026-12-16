/** ERP request ids are numeric; anything else is never put in an ERP URL. */
export function isErpRequestId(id: string): boolean {
  return /^\d{1,18}$/.test(id);
}

/** Database error for the request routes, naming the migration when it is missing. */
export function requestDbError(error: { message: string }): string {
  return error.message.includes("erp_request_id")
    ? "Run migration 0013_erp_requests.sql in Supabase to approve ERP requests."
    : error.message;
}
