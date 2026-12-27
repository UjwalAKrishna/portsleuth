import type { PortRange } from "./collect.ts";
import {
  displayWidth,
  fit,
  formatMemory,
  formatUptime,
  sanitize,
  truncate,
} from "./format.ts";
import type { Listener } from "./types.ts";

export interface TableOptions {
  width: number;
  color: boolean;
}

interface Column {
  title: string;
  value: (listener: Listener) => string;
  /** Widest the column may grow, and the narrowest it may be squeezed to. */
  max: number;
  min: number;
}

const GAP = 2;
const MIN_COMMAND_WIDTH = 16;

export function describeRange(range: PortRange | null): string {
  return range === null ? "all ports" : `ports ${range.from}-${range.to}`;
}

export function repoLabel(listener: Listener): string {
  if (listener.repo === null) return "-";
  return listener.branch === null
    ? listener.repo
    : `${listener.repo}@${listener.branch}`;
}

const COLUMNS: Column[] = [
  { title: "PORT", value: (l) => String(l.port), max: 5, min: 5 },
  { title: "PID", value: (l) => String(l.pid ?? "-"), max: 10, min: 3 },
  { title: "PROCESS", value: (l) => l.name ?? "-", max: 24, min: 7 },
  { title: "REPO@BRANCH", value: repoLabel, max: 36, min: 11 },
  { title: "DOCKER", value: (l) => l.docker ?? "-", max: 24, min: 6 },
  {
    title: "UPTIME",
    value: (l) => formatUptime(l.uptimeSeconds),
    max: 8,
    min: 6,
  },
  { title: "MEM", value: (l) => formatMemory(l.memoryBytes), max: 8, min: 3 },
  {
    title: "COMMAND",
    value: (l) => l.command ?? "-",
    max: Number.POSITIVE_INFINITY,
    min: MIN_COMMAND_WIDTH,
  },
];

const SQUEEZABLE = new Set(["PROCESS", "REPO@BRANCH", "DOCKER"]);

const STYLES = { bold: 1, dim: 2, cyan: 36, green: 32, yellow: 33 };

export function style(
  text: string,
  name: keyof typeof STYLES,
  color: boolean,
): string {
  return color ? `\x1b[${STYLES[name]}m${text}\x1b[0m` : text;
}

/** Chooses column widths, taking space from the widest names to fit a command. */
function columnWidths(rows: string[][], width: number): number[] {
  const widths = COLUMNS.map((column, index) =>
    Math.min(
      column.max,
      Math.max(
        column.title.length,
        ...rows.map((row) => displayWidth(row[index] ?? "")),
      ),
    ),
  );
  const last = widths.length - 1;
  const gaps = GAP * last;
  const fixed = () => widths.slice(0, last).reduce((sum, w) => sum + w, gaps);
  const command = Math.min(widths[last] ?? 0, MIN_COMMAND_WIDTH);
  while (fixed() + command > width) {
    let widest = -1;
    for (const [index, column] of COLUMNS.entries()) {
      const current = widths[index] ?? 0;
      if (!SQUEEZABLE.has(column.title) || current <= column.min) continue;
      if (widest < 0 || current > (widths[widest] ?? 0)) widest = index;
    }
    if (widest < 0) break;
    widths[widest] = (widths[widest] ?? 0) - 1;
  }
  widths[last] = Math.max(0, width - fixed());
  return widths;
}

/** Lays cells out on one line, cutting whatever does not fit in `width`. */
function layout(cells: string[], widths: number[], width: number): string[] {
  const out: string[] = [];
  let left = width;
  for (const [index, cell] of cells.entries()) {
    if (left <= 0) break;
    const cellWidth = Math.min(widths[index] ?? 0, left);
    const isLast = index === cells.length - 1;
    const text = isLast ? truncate(cell, cellWidth) : fit(cell, cellWidth);
    const gap = isLast ? 0 : Math.min(GAP, left - cellWidth);
    out.push(text + " ".repeat(gap));
    left -= cellWidth + gap;
  }
  return out;
}

/** Renders a header line followed by one line per listener. */
export function renderTable(
  listeners: Listener[],
  { width, color }: TableOptions,
): string[] {
  const rows = listeners.map((listener) =>
    COLUMNS.map((column) => sanitize(column.value(listener))),
  );
  const widths = columnWidths(rows, width);
  const titles = COLUMNS.map((column) => column.title);
  const header = layout(titles, widths, width).join("").trimEnd();
  const body = rows.map((row) => {
    const cells = layout(row, widths, width);
    return cells
      .map((cell, index) => (index === 0 ? style(cell, "cyan", color) : cell))
      .join("")
      .trimEnd();
  });
  return [style(header, "bold", color), ...body];
}
