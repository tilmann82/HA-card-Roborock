import { Readable, Writable } from "node:stream";
import { expect, test } from "@playwright/test";
import { createRedactor, pipeThroughRedactor } from "../src/redact.mjs";
import { FAKE_TOKEN } from "./support";

// Harness tests for src/redact.mjs (ported from the source repo, ADR 0003). Fake tokens only.
//
// Contract (public interface of redact.mjs):
//   createRedactor(secret) -> { push(chunk: string): string; flush(): string; readonly count: number }
//     push() returns only completed lines (masked, including their newline) and keeps the rest.
//     flush() returns the masked rest at stream end and empties the buffer.
//     count is the total number of replacements so far.
//   pipeThroughRedactor(source: Readable, target: Writable, redactor): Promise<void>
//     resolves once source has ended and the rest was flushed into target; does not end target.

const MASK = "***";

function newRedactor(secret: string = FAKE_TOKEN) {
  return createRedactor(secret);
}

function collector(): { target: Writable; text: () => string; ended: () => boolean } {
  const chunks: Buffer[] = [];
  let ended = false;
  const target = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
    final(callback) {
      ended = true;
      callback();
    },
  });
  return { target, text: () => Buffer.concat(chunks).toString("utf8"), ended: () => ended };
}

test.describe("AC-22: line-wise redactor", () => {
  test("AC-22: replaces the token in a completed line with ***", () => {
    const out = newRedactor().push(`Authorization failed for ${FAKE_TOKEN} today\n`);

    expect(out).toBe(`Authorization failed for ${MASK} today\n`);
  });

  test("AC-22: output of a redacted line never contains the token", () => {
    const out = newRedactor().push(`${FAKE_TOKEN}\n`);

    expect(out.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-22: leaves lines without the token unchanged", () => {
    const out = newRedactor().push("  1 passed (2.1s)\nsecond line\n");

    expect(out).toBe("  1 passed (2.1s)\nsecond line\n");
  });

  test("AC-22: replaces every occurrence in one line", () => {
    const out = newRedactor().push(`${FAKE_TOKEN} and ${FAKE_TOKEN}\n`);

    expect(out).toBe(`${MASK} and ${MASK}\n`);
  });

  test("AC-22: treats the token literally, not as a pattern", () => {
    const token = "fake.tok+en(*)[x]$";

    const out = newRedactor(token).push(`a fakeXtok+en(*)[x]$ b ${token} c\n`);

    expect(out).toBe(`a fakeXtok+en(*)[x]$ b ${MASK} c\n`);
  });

  test("AC-22: handles several lines in one chunk", () => {
    const out = newRedactor().push(`one ${FAKE_TOKEN}\ntwo\nthree ${FAKE_TOKEN}\n`);

    expect(out).toBe(`one ${MASK}\ntwo\nthree ${MASK}\n`);
  });

  test("AC-22: holds back an incomplete line until its newline arrives", () => {
    expect(newRedactor().push("no newline yet")).toBe("");
  });

  test("AC-22: detects a token split across two chunks", () => {
    const redactor = newRedactor();
    const half = Math.floor(FAKE_TOKEN.length / 2);

    const first = redactor.push(`prefix ${FAKE_TOKEN.slice(0, half)}`);
    const second = redactor.push(`${FAKE_TOKEN.slice(half)} suffix\n`);

    expect(`${first}${second}`).toBe(`prefix ${MASK} suffix\n`);
  });

  test("AC-22: detects a token split across many one-character chunks", () => {
    const redactor = newRedactor();

    const out = [...`x ${FAKE_TOKEN} y\n`].map((char) => redactor.push(char)).join("");

    expect(out).toBe(`x ${MASK} y\n`);
  });

  test("AC-22: never emits a partial token before the line is complete", () => {
    const half = Math.floor(FAKE_TOKEN.length / 2);

    const first = newRedactor().push(`prefix ${FAKE_TOKEN.slice(0, half)}`);

    expect(first).not.toContain(FAKE_TOKEN.slice(0, half));
  });

  test("AC-22: flush masks the rest at stream end", () => {
    const redactor = newRedactor();
    redactor.push(`last line without newline ${FAKE_TOKEN}`);

    expect(redactor.flush()).toBe(`last line without newline ${MASK}`);
  });

  test("AC-22: flush empties the buffer", () => {
    const redactor = newRedactor();
    redactor.push("rest");
    redactor.flush();

    expect(redactor.flush()).toBe("");
  });

  test("AC-22: flush returns an empty string when nothing is pending", () => {
    const redactor = newRedactor();
    redactor.push("complete line\n");

    expect(redactor.flush()).toBe("");
  });
});

test.describe("AC-22: redactor replacement counter", () => {
  test("AC-22: count starts at 0", () => {
    expect(newRedactor().count).toBe(0);
  });

  test("AC-22: count stays 0 when the token never appears", () => {
    const redactor = newRedactor();

    redactor.push("clean line\n");
    redactor.flush();

    expect(redactor.count).toBe(0);
  });

  test("AC-22: count counts every replacement across lines and occurrences", () => {
    const redactor = newRedactor();

    redactor.push(`${FAKE_TOKEN} ${FAKE_TOKEN}\nclean\n${FAKE_TOKEN}\n`);

    expect(redactor.count).toBe(3);
  });

  test("AC-22: a token split across chunks counts exactly once", () => {
    const redactor = newRedactor();
    const half = Math.floor(FAKE_TOKEN.length / 2);

    redactor.push(`a ${FAKE_TOKEN.slice(0, half)}`);
    redactor.push(`${FAKE_TOKEN.slice(half)}\n`);

    expect(redactor.count).toBe(1);
  });

  test("AC-22: a token in the flushed rest is counted", () => {
    const redactor = newRedactor();
    redactor.push(`tail ${FAKE_TOKEN}`);

    redactor.flush();

    expect(redactor.count).toBe(1);
  });
});

test.describe("AC-22: forwarding a stream through the redactor", () => {
  test("AC-22: forwarded output has the token masked", async () => {
    const { target, text } = collector();

    await pipeThroughRedactor(
      Readable.from([`before ${FAKE_TOKEN} after\n`]),
      target,
      createRedactor(FAKE_TOKEN),
    );

    expect(text()).toBe(`before ${MASK} after\n`);
  });

  test("AC-22: forwarding detects a token split across stream chunks", async () => {
    const { target, text } = collector();
    const half = Math.floor(FAKE_TOKEN.length / 2);

    await pipeThroughRedactor(
      Readable.from([`a ${FAKE_TOKEN.slice(0, half)}`, `${FAKE_TOKEN.slice(half)} b\n`]),
      target,
      createRedactor(FAKE_TOKEN),
    );

    expect(text()).toBe(`a ${MASK} b\n`);
  });

  test("AC-22: forwarding handles binary chunks that split a multi-byte character", async () => {
    const { target, text } = collector();
    const bytes = Buffer.from(`Grüße ${FAKE_TOKEN}\n`, "utf8");
    const cut = bytes.indexOf(0xc3) + 1;

    await pipeThroughRedactor(
      Readable.from([bytes.subarray(0, cut), bytes.subarray(cut)]),
      target,
      createRedactor(FAKE_TOKEN),
    );

    expect(text()).toBe(`Grüße ${MASK}\n`);
  });

  test("AC-22: forwarding flushes an unterminated last line at stream end", async () => {
    const { target, text } = collector();

    await pipeThroughRedactor(
      Readable.from([`tail ${FAKE_TOKEN}`]),
      target,
      createRedactor(FAKE_TOKEN),
    );

    expect(text()).toBe(`tail ${MASK}`);
  });

  test("AC-22: forwarding updates the redactor's replacement count", async () => {
    const { target } = collector();
    const redactor = createRedactor(FAKE_TOKEN);

    await pipeThroughRedactor(
      Readable.from([`${FAKE_TOKEN}\n`, `x ${FAKE_TOKEN}`]),
      target,
      redactor,
    );

    expect(redactor.count).toBe(2);
  });

  test("AC-22: forwarding to a slow target (backpressure) delivers all output masked", async () => {
    const received: string[] = [];
    const slow = new Writable({
      highWaterMark: 1,
      write(chunk: Buffer | string, _encoding, callback) {
        received.push(Buffer.from(chunk).toString("utf8"));
        setImmediate(callback);
      },
    });
    const lines = Array.from({ length: 50 }, (_, i) => `line ${i} ${FAKE_TOKEN}\n`);

    await pipeThroughRedactor(Readable.from(lines), slow, createRedactor(FAKE_TOKEN));

    expect(received.join("")).toBe(
      Array.from({ length: 50 }, (_, i) => `line ${i} ${MASK}\n`).join(""),
    );
  });

  test("AC-22: forwarding does not end the target stream", async () => {
    const { target, ended } = collector();

    await pipeThroughRedactor(Readable.from(["line\n"]), target, createRedactor(FAKE_TOKEN));

    expect(ended()).toBe(false);
  });
});
