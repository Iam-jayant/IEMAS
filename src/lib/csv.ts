/**
 * RFC 4180 CSV. Built on device so export works offline from cached data,
 * and so we never pull 10k rows twice.
 */
export function toCsv<T extends Record<string, unknown>>(rows: T[], columns: (keyof T & string)[]): string {
  const escape = (v: unknown): string => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    // Spreadsheet formula injection: a cell starting with = + - @ is executed
    // by Excel. Prefix with a quote. (OWASP "CSV Injection".)
    if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.join(',');
  const body = rows.map((r) => columns.map((c) => escape(r[c])).join(',')).join('\r\n');
  return body ? `${header}\r\n${body}\r\n` : `${header}\r\n`;
}
