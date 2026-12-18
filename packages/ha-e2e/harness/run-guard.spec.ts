import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupScratch,
  createFixtureRepo,
  FAKE_TOKEN,
  type FixtureRepo,
  installFakeExecutable,
  runRunner,
} from "./support";

// Harness tests for the post-run check of bin/run.mjs (AC-23, AC-24): a fake `pnpm` leaves files
// behind; the run must fail when they are forbidden artifacts, contain the token or show up in
// `git status`. Only paths are reported, never contents.

test.afterAll(cleanupScratch);

/** Runs the runner with a fake `pnpm` that writes `relative` (below the card folder) and exits 0. */
function runLeaving(relative: string, content: string, repo: FixtureRepo = createFixtureRepo()) {
  const file = join(repo.cardDir, relative);
  const bin = installFakeExecutable("pnpm", [
    'import { mkdirSync, writeFileSync } from "node:fs";',
    'import { dirname } from "node:path";',
    `mkdirSync(dirname(${JSON.stringify(file)}), { recursive: true });`,
    `writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(content)});`,
  ]);
  return { ...runRunner({ repo, bin }), file };
}

test.describe("AC-23: a forbidden artifact left by the child fails the run", () => {
  test("AC-23: a trace.zip makes the run exit non-zero", () => {
    const { status } = runLeaving("ha-e2e-results/artifacts/t/trace.zip", "not a real trace");

    expect(status).not.toBe(0);
  });

  test("AC-23: the message names the artifact path", () => {
    const { output, file } = runLeaving("ha-e2e-results/artifacts/t/trace.zip", "x");

    expect(output).toContain(file);
  });

  test("AC-23: a video.webm makes the run exit non-zero", () => {
    const { status } = runLeaving("ha-e2e-results/artifacts/t/video.webm", "x");

    expect(status).not.toBe(0);
  });
});

test.describe("AC-23: the token in a file of the repo fails the run", () => {
  test("AC-23: a result file containing the token makes the run exit non-zero", () => {
    const { status } = runLeaving("ha-e2e-results/leak.txt", `Authorization: Bearer ${FAKE_TOKEN}`);

    expect(status).not.toBe(0);
  });

  test("AC-23: the message names the file", () => {
    const { output, file } = runLeaving(
      "ha-e2e-results/leak.txt",
      `Authorization: Bearer ${FAKE_TOKEN}`,
    );

    expect(output).toContain(file);
  });

  test("AC-23: the message never contains the token", () => {
    const { output } = runLeaving("ha-e2e-results/leak.txt", `Authorization: Bearer ${FAKE_TOKEN}`);

    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-23: a build file of the card containing the token fails the run", () => {
    const { status, output, file } = runLeaving("dist/card.js", `const t = "${FAKE_TOKEN}";`);

    expect(status).not.toBe(0);
    expect(output).toContain(file);
  });

  test("AC-23: a harmless file in the scanned folder keeps the run green", () => {
    const { status } = runLeaving("ha-e2e-results/notes.txt", "nothing secret here");

    expect(status).toBe(0);
  });
});

test.describe("AC-24: result files do not show up in git status", () => {
  test("AC-24: screenshots below ha-e2e-results keep the run green (ignored by cards/.gitignore only)", () => {
    const { status, output } = runLeaving("ha-e2e-results/artifacts/t/test-failed-1.png", "png");

    expect(output).not.toMatch(/Neue oder geänderte Datei/);
    expect(status).toBe(0);
  });

  test("AC-24: color mode screenshots below ha-e2e-results keep the run green", () => {
    const { status } = runLeaving("ha-e2e-results/screenshots/dark.png", "png");

    expect(status).toBe(0);
  });

  test("AC-24: a file created outside the ignored folder fails the run and is named", () => {
    const { status, output } = runLeaving("stray-screenshot.png", "png");

    expect(output).toContain("stray-screenshot.png");
    expect(status).not.toBe(0);
  });
});
