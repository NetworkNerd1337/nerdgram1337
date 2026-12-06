/** Spreadsheet CSV. Quoted commas, quotes, and newlines round-trip. */

export function parseCsv(text: string): string[][] {
  return parseDelimited(text, ",").rows;
}

/** A spreadsheet paste uses tabs when they outnumber commas. */
export function parseTable(text: string): string[][] {
  return parseTableReport(text).rows;
}

export function parseTableReport(text: string): { rows: string[][]; unterminated: boolean } {
  const sample = text.slice(0, 4000);
  const tabs = sample.split("\t").length - 1;
  const commas = sample.split(",").length - 1;
  return parseDelimited(text, tabs > commas ? "\t" : ",");
}

function parseDelimited(text: string, delimiter: string): { rows: string[][]; unterminated: boolean } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < src.length; index += 1) {
    const ch = src[index] ?? "";
    if (quoted) {
      if (ch === '"') {
        if (src[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[index + 1] === "\n") index += 1;
      row.push(cell);
      cell = "";
      if (row.some((part) => part.trim())) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((part) => part.trim())) rows.push(row);
  }
  return { rows, unterminated: quoted };
}

function isPlainNumber(value: string): boolean {
  return value === "+" || value === "-" || /^[+\-]?(?:\d+\.?\d*|\.\d+)$/.test(value);
}

/** A formula is quoted. A plain number, including -5 and +1, is left alone so a round trip stays stable. */
export function neutralizeFormula(value: string): string {
  if (isPlainNumber(value)) return value;
  if (/^[=@]/.test(value) || /^[+\-]/.test(value) || value.startsWith("\t") || value.startsWith("\r")) return `'${value}`;
  return value;
}

/** Drop one guard apostrophe that this exporter would have added. */
export function restoreFormula(value: string): string {
  if (!value.startsWith("'")) return value;
  const rest = value.slice(1);
  if (isPlainNumber(rest) || neutralizeFormula(rest) !== rest) return rest;
  return value;
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  const escape = (value: string) => {
    const safe = neutralizeFormula(value);
    if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
    return safe;
  };
  return `${rows.map((row) => row.map((cell) => escape(cell)).join(",")).join("\n")}\n`;
}
