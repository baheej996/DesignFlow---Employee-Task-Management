/**
 * Supabase (PostgREST) returns at most 1,000 rows per request by default, and
 * silently drops the rest. `fetchAllRows` pages through a query with `.range()`
 * until every row has been read.
 *
 * Pass a factory that builds a fresh, fully filtered and ordered query each
 * time; the order must be deterministic (e.g. end with a unique column such as
 * `id`) so pages neither overlap nor skip rows.
 */

const PAGE_SIZE = 1000;
/** Safety stop: 200 pages = 200,000 rows. */
const MAX_PAGES = 200;

interface RangeableQuery<Row> {
  range(
    from: number,
    to: number
  ): PromiseLike<{
    data: Row[] | null;
    error: { message: string; code?: string } | null;
  }>;
}

export async function fetchAllRows<Row>(
  buildQuery: () => RangeableQuery<Row>
): Promise<{
  data: Row[];
  error: { message: string; code?: string } | null;
}> {
  const rows: Row[] = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await buildQuery().range(
      from,
      from + PAGE_SIZE - 1
    );

    if (error) return { data: rows, error };

    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }

  return { data: rows, error: null };
}
