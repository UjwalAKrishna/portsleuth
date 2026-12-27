import { spawn } from "node:child_process";
import { COMMAND_TIMEOUT_MS, system32 } from "./exec.ts";
import { quotePosix } from "./format.ts";
import type { Listener } from "./types.ts";

type Tool = [file: string, ...args: string[]];

/** Command that would start the process again, or null when it is unknown. */
export function restartCommand(
  listener: Listener,
  platform: NodeJS.Platform = process.platform,
): string | null {
  const { command, cwd } = listener;
  if (command === null) return null;
  if (cwd === null) return command;
  const windowsPath = /[^\w:\\/.-]/.test(cwd) ? `"${cwd}"` : cwd;
  const dir = platform === "win32" ? windowsPath : quotePosix(cwd);
  return `cd ${dir} && ${command}`;
}

export function clipboardTools(platform: NodeJS.Platform): Tool[] {
  if (platform === "darwin") return [["pbcopy"]];
  if (platform === "win32") return [[system32("clip.exe")]];
  return [["wl-copy"], ["xclip", "-selection", "clipboard"]];
}

/** Encodes text for clip.exe, which reads non-ASCII input only as UTF-16. */
export function encodeForTool(text: string, platform: NodeJS.Platform): Buffer {
  const isAscii = Buffer.byteLength(text) === text.length;
  return Buffer.from(
    text,
    platform === "win32" && !isAscii ? "utf16le" : "utf8",
  );
}

function pipeTo([file, ...args]: Tool, input: Buffer): Promise<boolean> {
  return new Promise((resolve) => {
    // Output is ignored rather than piped: xclip and wl-copy leave a background
    // process behind that would keep a pipe open.
    const child = spawn(file, args, {
      stdio: ["pipe", "ignore", "ignore"],
      timeout: COMMAND_TIMEOUT_MS,
      windowsHide: true,
    });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
    // A tool that fails early closes its input; the exit code reports that.
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

/** Copies text with the first clipboard tool that works. */
export async function copyToClipboard(
  text: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  const input = encodeForTool(text, platform);
  for (const tool of clipboardTools(platform)) {
    if (await pipeTo(tool, input)) return true;
  }
  return false;
}
