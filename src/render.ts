import type { PortRange } from "./collect.ts";
import {
  displayWidth,
  fit,
  formatMemory,
  formatUptime,
  sanitize,
  truncate,
  wrap,
} from "./format.ts";
import type { Listener } from "./types.ts";

export interface TableOptions {
  width: number;
  color: boolean;
  /** Index of the highlighted row; omit for a table without a marker column. */
  selected?: number;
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
const MARKER_WIDTH = 2;
const LABEL_WIDTH = 12;
const MAX_STATUS_LINES = 3;
const KEY_HELP =
  "up/down select  k stop  K force kill  r copy restart  enter details  q quit";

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

const STYLES = { bold: 1, dim: 2, inverse: 7, yellow: 33, cyan: 36 };

function style(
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
  options: TableOptions,
): string[] {
  const { color, selected } = options;
  const hasMarker = selected !== undefined;
  const width = Math.max(0, options.width - (hasMarker ? MARKER_WIDTH : 0));
  const rows = listeners.map((listener) =>
    COLUMNS.map((column) => sanitize(column.value(listener))),
  );
  const widths = columnWidths(rows, width);
  const titles = COLUMNS.map((column) => column.title);
  const header = layout(titles, widths, width).join("").trimEnd();
  const margin = hasMarker ? " ".repeat(MARKER_WIDTH) : "";
  const body = rows.map((row, rowIndex) => {
    const cells = layout(row, widths, width);
    if (rowIndex === selected) {
      return style(`> ${fit(cells.join(""), width)}`, "inverse", color);
    }
    const line = cells
      .map((cell, index) => (index === 0 ? style(cell, "cyan", color) : cell))
      .join("")
      .trimEnd();
    return margin + line;
  });
  return [margin + style(header, "bold", color), ...body];
}

/** Renders the report printed by `--json`. */
export function renderJson(listeners: Listener[], platform: string): string {
  return JSON.stringify({ version: 1, platform, listeners }, null, 2);
}

/** Renders every field of one listener in full, wrapping long values. */
export function renderDetail(
  listener: Listener,
  { width, color }: Pick<TableOptions, "width" | "color">,
): string[] {
  const fields: [string, string | number | null][] = [
    ["Port", listener.port],
    ["Address", listener.address],
    ["PID", listener.pid],
    ["Process", listener.name],
    ["Repository", listener.repo],
    ["Branch", listener.branch],
    ["Container", listener.docker],
    ["Uptime", formatUptime(listener.uptimeSeconds)],
    ["Memory", formatMemory(listener.memoryBytes)],
    ["Directory", listener.cwd],
    ["Command", listener.command],
  ];
  const labelWidth = Math.min(LABEL_WIDTH, Math.max(0, width - 2));
  return fields.flatMap(([label, value]) => {
    const text = sanitize(String(value ?? "-"));
    return wrap(text, width - labelWidth).map((line, index) => {
      const name = fit(index === 0 ? label : "", labelWidth);
      return style(name, "dim", color) + line;
    });
  });
}

export interface ScreenView {
  listeners: Listener[];
  selected: number;
  range: PortRange | null;
  /** False until the first collection finishes. */
  loaded: boolean;
  detail: boolean;
  status: string;
  /** A question waiting for y or n, shown in place of the status. */
  prompt: string | null;
}

export interface ScreenSize {
  width: number;
  height: number;
  color: boolean;
}

/** Renders a full frame of exactly `height` lines, none wider than `width`. */
export function renderScreen(view: ScreenView, size: ScreenSize): string[] {
  const { width, height, color } = size;
  const { listeners, selected, prompt } = view;

  const count = view.loaded ? `${listeners.length} listening` : "loading";
  const title = `portsleuth  ${describeRange(view.range)}  ${count}`;
  const top = [style(truncate(title, width), "bold", color)];
  const message = wrap(sanitize(prompt ?? view.status), width)
    .slice(0, MAX_STATUS_LINES)
    .map((line) => (prompt ? style(line, "yellow", color) : line));
  const footer = [...message, style(truncate(KEY_HELP, width), "dim", color)];

  const body: string[] = [];
  const room = Math.max(0, height - top.length - footer.length);
  const current = listeners[selected];
  if (current) {
    const [header = "", ...rows] = renderTable(listeners, {
      width,
      color,
      selected,
    });
    // Keep the table header, one row and a blank line above the detail pane.
    const detail = view.detail
      ? ["", ...renderDetail(current, size)].slice(0, Math.max(0, room - 2))
      : [];
    const visible = Math.max(1, room - 1 - detail.length);
    const start = Math.max(
      0,
      Math.min(selected - Math.floor(visible / 2), rows.length - visible),
    );
    body.push(header, ...rows.slice(start, start + visible), ...detail);
  } else if (view.loaded) {
    const empty = `Nothing is listening on ${describeRange(view.range)}.`;
    body.push(truncate(empty, width));
  }

  const filled = body.slice(0, room);
  while (filled.length < room) filled.push("");
  return [...top, ...filled, ...footer].slice(0, height);
}
