import { once } from "node:events";
import { StringDecoder } from "node:string_decoder";

// Zeilenweiser Maskierer für die Ausgabe des Kindprozesses (ADR 0003, Inkrement 1). Gibt nur vollständige
// Zeilen aus und hält den Rest zurück, damit ein über Chunk-Grenzen geteiltes Token erkannt wird.

const MASK = "***";

/**
 * @param {string} secret Wörtlich zu ersetzender Wert (kein Muster).
 * @returns {{ push(chunk: string): string, flush(): string, readonly count: number }}
 */
export function createRedactor(secret) {
  let pending = "";
  let count = 0;

  /** @param {string} text */
  const mask = (text) => {
    if (secret === "") return text;
    const parts = text.split(secret);
    count += parts.length - 1;
    return parts.join(MASK);
  };

  return {
    push(chunk) {
      pending += chunk;
      const end = pending.lastIndexOf("\n") + 1;
      if (end === 0) return "";
      const complete = pending.slice(0, end);
      pending = pending.slice(end);
      return mask(complete);
    },
    flush() {
      const rest = pending;
      pending = "";
      return mask(rest);
    },
    get count() {
      return count;
    },
  };
}

/**
 * Leitet `source` maskiert nach `target`. Beendet `target` nicht.
 * @param {import("node:stream").Readable} source
 * @param {import("node:stream").Writable} target
 * @param {{ push(chunk: string): string, flush(): string }} redactor
 * @returns {Promise<void>}
 */
export async function pipeThroughRedactor(source, target, redactor) {
  const decoder = new StringDecoder("utf8");

  /** @param {string} text */
  const write = async (text) => {
    if (text !== "" && !target.write(text)) await once(target, "drain");
  };

  for await (const chunk of source) {
    await write(redactor.push(typeof chunk === "string" ? chunk : decoder.write(chunk)));
  }
  await write(redactor.push(decoder.end()));
  await write(redactor.flush());
}
