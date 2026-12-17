/**
 * Server time of the current page load, for `AppShell`'s `renderedAt`. Pages call it once
 * per request (they are dynamic), so reading the clock here is intended.
 */
export function getRenderTime(): number {
  return Date.now();
}
