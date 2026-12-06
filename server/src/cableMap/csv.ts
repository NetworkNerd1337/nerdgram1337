/** Spreadsheet CSV. Quoted commas, quotes, and newlines round-trip. */

export function parseCsv(text: string): string[][] {
  return parseDelimited(text, ",");
}

/** A spreadsheet paste uses tabs when they outnumber commas. */
export function parseTable(text: string): string[][] {
  const sample = text.slice(0, 4000);
  const tabs = sample.split("\t").length - 1;
  const commas = sample.split(",").length - 1;
  return parseDelimited(text, tabs > commas ? "\t" : ",");
}

function parseDelimited(text: string, delimiter: string): string[][] {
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
  return rows;
}

/** A cell that a spreadsheet would treat as a formula is stored as text. */
export function neutralizeFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) return `'${value}`;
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
