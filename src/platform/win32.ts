import { statSync } from "node:fs";
import { win32 as path } from "node:path";
import { CollectError, failureReason, type Runner, system32 } from "../exec.ts";
import type { PortFilter, RawListener } from "../types.ts";

/**
 * Queries the CIM class behind Get-NetTCPConnection directly (state 2 is
 * Listen). Loading the cmdlet's module would double the running time.
 */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$processes = @{}
Get-CimInstance Win32_Process -Property ProcessId,Name,CommandLine,CreationDate,WorkingSetSize |
  ForEach-Object { $processes[[int]$_.ProcessId] = $_ }
$sockets = Get-CimInstance -Namespace root/StandardCimv2 -ClassName MSFT_NetTCPConnection -Filter 'State = 2'
$rows = $sockets | ForEach-Object {
  $process = $processes[[int]$_.OwningProcess]
  $started = $null
  if ($process.CreationDate) { $started = ([DateTimeOffset]$process.CreationDate).ToUnixTimeMilliseconds() }
  [pscustomobject]@{
    port = [int]$_.LocalPort
    address = $_.LocalAddress
    pid = [int]$_.OwningProcess
    name = $process.Name
    command = $process.CommandLine
    startedAt = $started
    memoryBytes = $process.WorkingSetSize
  }
}
ConvertTo-Json -InputObject @($rows) -Compress
`;

/** A cold PowerShell start on a slow machine takes far longer than other tools. */
export const POWERSHELL_TIMEOUT_MS = 10_000;

const POWERSHELL_ARGS = [
  ...["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"],
  ...["-Command", SCRIPT],
];

export type PathKind = (path: string) => "file" | "directory" | null;

const pathKind: PathKind = (target) => {
  try {
    const stats = statSync(target);
    if (stats.isDirectory()) return "directory";
    return stats.isFile() ? "file" : null;
  } catch {
    return null;
  }
};

/**
 * Infers a working directory from the arguments of a command line. The
 * executable itself is ignored because it says where the runtime is installed,
 * not where the process was launched.
 */
export function inferCwd(
  command: string,
  kindOf: PathKind = pathKind,
): string | null {
  const tokens = Array.from(
    command.matchAll(/"([^"]*)"|(\S+)/g),
    (match) => match[1] ?? match[2] ?? "",
  );
  for (const token of tokens.slice(1)) {
    if (!/^[a-z]:[\\/]/i.test(token)) continue;
    const target = path.normalize(token);
    const kind = kindOf(target);
    if (kind === null) continue;
    const modulesAt = target.toLowerCase().indexOf("\\node_modules\\");
    if (modulesAt >= 0) {
      // A tool inside node_modules belongs to the project above it, unless it
      // is installed globally, where there is no package.json.
      const project = target.slice(0, modulesAt);
      if (kindOf(path.join(project, "package.json")) === "file") return project;
      continue;
    }
    return kind === "directory" ? target : path.dirname(target);
  }
  return null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Parses the PowerShell JSON, which may be an array, one bare object or empty. */
export function parsePowerShell(
  output: string,
  now: number,
  kindOf: PathKind = pathKind,
): RawListener[] {
  const text = output.replace(/^\ufeff/, "").trim();
  if (text === "") return [];
  const parsed: unknown = JSON.parse(text);
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  const listeners: RawListener[] = [];
  for (const row of rows as (Record<string, unknown> | null)[]) {
    const port = asNumber(row?.port);
    if (!row || port === null) continue;
    const command = asString(row.command)?.trim() ?? null;
    const startedAt = asNumber(row.startedAt);
    listeners.push({
      port,
      address: asString(row.address) ?? "*",
      pid: asNumber(row.pid),
      name: asString(row.name),
      command,
      cwd: command === null ? null : inferCwd(command, kindOf),
      uptimeSeconds:
        startedAt === null
          ? null
          : Math.max(0, Math.floor((now - startedAt) / 1000)),
      memoryBytes: asNumber(row.memoryBytes),
    });
  }
  return listeners;
}

export async function collectWin32(
  include: PortFilter,
  run: Runner,
): Promise<RawListener[]> {
  const powershell = system32("WindowsPowerShell", "v1.0", "powershell.exe");
  const query = () => run(powershell, POWERSHELL_ARGS, POWERSHELL_TIMEOUT_MS);
  let result = await query();
  // The first PowerShell start after boot can exceed the timeout; the next is warm.
  if (result.timedOut) result = await query();
  if (result.code !== 0) {
    throw new CollectError(
      `could not list ports: ${failureReason("PowerShell", result)}`,
    );
  }
  try {
    return parsePowerShell(result.stdout, Date.now()).filter((listener) =>
      include(listener.port),
    );
  } catch {
    throw new CollectError(
      "could not list ports: PowerShell returned output that is not valid JSON",
    );
  }
}
