/**
 * What actually went wrong, said plainly.
 *
 * These pages used to answer any failure with one fixed line naming a migration file.
 * A missing column then read as a missing table: the friendlies page blamed 009 and 016
 * for a month while the real fault was a column from 042, and the screen never showed
 * the reason the database gave. The message now comes from the failure itself, and a
 * migration is named only when the database says that table or column is missing.
 */
export function failureText(
  err: unknown,
  what: string,
  hints: { missingTable?: string; missingColumn?: string } = {}
): string {
  const e = (err ?? {}) as { message?: unknown; code?: unknown };
  const message = typeof e.message === "string" ? e.message : "";
  const code = typeof e.code === "string" ? e.code : "";
  const missingTable = code === "42P01" || /relation .* does not exist/i.test(message);
  const missingColumn = code === "42703" || /column .* does not exist/i.test(message);
  if (missingTable && hints.missingTable) return `${what}: the database is missing a table. Run ${hints.missingTable} in Supabase, then try again.`;
  if (missingColumn && hints.missingColumn) return `${what}: the database is missing a column. Run ${hints.missingColumn} in Supabase, then try again.`;
  if (missingTable || missingColumn) return `${what}: ${message}`;
  if (message) return `${what}. ${message}`;
  return `${what}. Reload the page and try again.`;
}
