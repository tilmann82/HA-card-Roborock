// Claude-Code-Hook (PostToolUse): formatiert die gerade geschriebene Datei mit Biome.
// Der Hook erhält die Tool-Daten als JSON über stdin.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  input += chunk;
});
process.stdin.on("end", () => {
  try {
    const file = JSON.parse(input)?.tool_input?.file_path;
    if (typeof file === "string" && file.length > 0) {
      spawnSync(
        "pnpm",
        [
          "exec",
          "biome",
          "check",
          "--write",
          "--no-errors-on-unmatched",
          "--files-ignore-unknown=true",
          file,
        ],
        { stdio: "ignore", cwd: root },
      );
    }
  } catch {
    // Formatierung ist Komfort, nie ein Grund, einen Schreibvorgang zu blockieren.
  }
  process.exit(0);
});
