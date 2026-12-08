/**
 * Shared task select. `*` keeps every task column, so review-tracking columns
 * (added by migration 0002) are returned when present, and the query still
 * works on databases where that migration has not been applied yet.
 */
export const TASK_SELECT = `
  *,
  designer:designers (
    id,
    name,
    role,
    color_token,
    is_active
  )
`;
