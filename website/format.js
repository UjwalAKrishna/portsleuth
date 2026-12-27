const ELLIPSIS = "…";
const WIDE = /\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|[\u{20000}-\u{3fffd}]/u;
const ZERO_WIDTH = /\p{M}|\p{Cf}/u;
/** Formats seconds using the two most significant units: "45s", "12m", "3h 5m", "2d 4h". */
export function formatUptime(seconds) {
    if (seconds === null)
        return "-";
    const total = Math.max(0, Math.floor(seconds));
    if (total < 60)
        return `${total}s`;
    const minutes = Math.floor(total / 60);
    if (minutes < 60)
        return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24)
        return `${hours}h ${minutes % 60}m`;
    return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}
export function formatMemory(bytes) {
    if (bytes === null)
        return "-";
    const megabytes = bytes / 1024 ** 2;
    if (megabytes < 1)
        return `${Math.round(bytes / 1024)} KB`;
    if (megabytes < 1024)
        return `${Math.round(megabytes)} MB`;
    return `${(megabytes / 1024).toFixed(1)} GB`;
}
/**
 * Makes process-controlled text safe to print: control characters could
 * otherwise move the cursor or restyle the terminal.
 */
export function sanitize(text) {
    return text
        .replace(/[\t\r\n]+/g, " ")
        .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, "?");
}
function charWidth(char) {
    if (ZERO_WIDTH.test(char))
        return 0;
    return WIDE.test(char) ? 2 : 1;
}
/** Number of terminal cells the text occupies. */
export function displayWidth(text) {
    let width = 0;
    for (const char of text)
        width += charWidth(char);
    return width;
}
/** Cuts text to at most `width` cells, ending in an ellipsis when shortened. */
export function truncate(text, width) {
    if (width <= 0)
        return "";
    if (displayWidth(text) <= width)
        return text;
    let out = "";
    let used = 0;
    for (const char of text) {
        const next = charWidth(char);
        if (used + next > width - 1)
            break;
        out += char;
        used += next;
    }
    return out + ELLIPSIS;
}
/** Truncates or right-pads text to exactly `width` cells. */
export function fit(text, width) {
    const cut = truncate(text, width);
    return cut + " ".repeat(Math.max(0, width - displayWidth(cut)));
}
/** Splits text into lines of at most `width` cells without dropping anything. */
export function wrap(text, width) {
    const limit = Math.max(2, width);
    const lines = [];
    let line = "";
    let used = 0;
    for (const char of text) {
        const next = charWidth(char);
        if (used + next > limit) {
            lines.push(line);
            line = "";
            used = 0;
        }
        line += char;
        used += next;
    }
    lines.push(line);
    return lines;
}
/** Quotes an argument for a POSIX shell only when it needs quoting. */
export function quotePosix(arg) {
    if (/^[\w@%+=:,./-]+$/.test(arg))
        return arg;
    return `'${arg.replaceAll("'", "'\\''")}'`;
}
