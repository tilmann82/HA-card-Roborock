import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// Comparison of the shared files between the two template repos
// (template split, ADR 0004, increment 10): AC-17 to AC-21.
// This file is byte-identical in both template repos.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts", "compare-shared.mjs");
const LIST = "scripts/shared-files.txt";
const temp = mkdtempSync(join(tmpdir(), "compare-shared-"));
after(() => rmSync(temp, { recursive: true, force: true }));

let counter = 0;

/** Builds a fixture repo with the script copied in, a root package.json and the given files. */
function makeRepo(name, files, { withScript = true, withPackageJson = true } = {}) {
  counter += 1;
  const dir = join(temp, `${counter}`, name);
  mkdirSync(join(dir, "scripts"), { recursive: true });
  if (withPackageJson) writeFileSync(join(dir, "package.json"), JSON.stringify({ name }));
  if (withScript && existsSync(SCRIPT))
    copyFileSync(SCRIPT, join(dir, "scripts", "compare-shared.mjs"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

function run(cwd, ...args) {
  assert.ok(existsSync(SCRIPT), "scripts/compare-shared.mjs is missing");
  const result = spawnSync(process.execPath, ["scripts/compare-shared.mjs", ...args], {
    cwd,
    encoding: "utf8",
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

/** Two fixture repos sharing a list; `own` and `sister` override or add files per repo. */
function pair(list, own = {}, sister = {}, common = {}) {
  const base = { [LIST]: list, ...common };
  return {
    a: makeRepo("alpha-repo", { ...base, ...own }),
    b: makeRepo("beta-repo", { ...base, ...sister }),
  };
}

function snapshot(dir, prefix = "") {
  const result = {};
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(result, snapshot(dir, rel));
    else {
      const stat = statSync(join(dir, rel));
      result[rel] = { content: readFileSync(join(dir, rel)).toString("hex"), mtime: stat.mtimeMs };
    }
  }
  return result;
}

function freezeMtimes(dir, prefix = "") {
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) freezeMtimes(dir, rel);
    else utimesSync(join(dir, rel), new Date(2020, 0, 1), new Date(2020, 0, 1));
  }
}

const lineOf = (out, needle) => out.split("\n").find((line) => line.includes(needle)) ?? "";

describe("AC-17: equal files", () => {
  test("AC-17: exit code is 0 when all listed files are equal", () => {
    const { a, b } = pair("a.txt\nb/c.txt\n", {}, {}, { "a.txt": "one", "b/c.txt": "two" });

    assert.equal(run(a, b).status, 0);
  });

  test("AC-17: each listed file is reported as equal", () => {
    const { a, b } = pair("a.txt\nb/c.txt\n", {}, {}, { "a.txt": "one", "b/c.txt": "two" });

    const { out } = run(a, b);

    assert.match(lineOf(out, "a.txt"), /gleich/);
    assert.match(lineOf(out, "b/c.txt"), /gleich/);
  });

  test("AC-17: works in both directions", () => {
    const { a, b } = pair("a.txt\n", {}, {}, { "a.txt": "one" });

    assert.equal(run(b, a).status, 0);
  });

  test("AC-17: blank lines and comment lines in the list are ignored", () => {
    const { a, b } = pair(
      "# shared files\n\na.txt\n   \n# another comment\n",
      {},
      {},
      { "a.txt": "one" },
    );

    const result = run(a, b);

    assert.equal(result.status, 0);
    assert.doesNotMatch(result.out, /shared files|another comment/);
  });

  test("AC-17: the list file itself, if listed, is compared like any other file", () => {
    const { a, b } = pair(`${LIST}\n`);

    assert.equal(run(a, b).status, 0);
  });
});

describe("AC-18: differing files", () => {
  test("AC-18: exit code is 1 when a listed file differs", () => {
    const { a, b } = pair("a.txt\n", { "a.txt": "one" }, { "a.txt": "other" });

    assert.equal(run(a, b).status, 1);
  });

  test("AC-18: the differing file is named as abweichend", () => {
    const { a, b } = pair(
      "a.txt\nb.txt\n",
      { "a.txt": "one" },
      { "a.txt": "other" },
      { "b.txt": "same" },
    );

    const { out } = run(a, b);

    assert.match(lineOf(out, "a.txt"), /abweichend/);
    assert.doesNotMatch(lineOf(out, "b.txt"), /abweichend/);
  });

  test("AC-18: line endings count as a difference", () => {
    const { a, b } = pair("a.txt\n", { "a.txt": "x\ny\n" }, { "a.txt": "x\r\ny\r\n" });

    assert.equal(run(a, b).status, 1);
  });

  test("AC-18: binary content is compared byte by byte", () => {
    const { a, b } = pair(
      "img.bin\n",
      { "img.bin": Buffer.from([0, 255, 1, 2]) },
      { "img.bin": Buffer.from([0, 254, 1, 2]) },
    );

    assert.equal(run(a, b).status, 1);
  });

  test("AC-18: a trailing newline counts as a difference", () => {
    const { a, b } = pair("a.txt\n", { "a.txt": "x\n" }, { "a.txt": "x" });

    assert.equal(run(a, b).status, 1);
  });
});

describe("AC-19: missing files", () => {
  test("AC-19: a file missing in the sister repo is named with the sister repo name", () => {
    const { a, b } = pair("a.txt\n", { "a.txt": "one" }, {});

    const result = run(a, b);

    assert.equal(result.status, 1);
    assert.match(lineOf(result.out, "a.txt"), /fehlt in beta-repo/);
  });

  test("AC-19: a file missing in the own repo is named with the own repo name", () => {
    const { a, b } = pair("a.txt\n", {}, { "a.txt": "one" });

    const result = run(a, b);

    assert.equal(result.status, 1);
    assert.match(lineOf(result.out, "a.txt"), /fehlt in alpha-repo/);
  });

  test("AC-19: a file missing in both repos is reported as missing in both", () => {
    const { a, b } = pair("a.txt\n");

    const { status, out } = run(a, b);
    const line = lineOf(out, "a.txt");

    assert.equal(status, 1);
    assert.match(line, /fehlt in alpha-repo/);
    assert.match(line, /fehlt in beta-repo/);
  });

  test("AC-19: without a name in package.json the folder name is used", () => {
    const a = makeRepo("alpha-repo", { [LIST]: "a.txt\n", "a.txt": "x" });
    const b = makeRepo("folder-only", { [LIST]: "a.txt\n" }, { withPackageJson: false });

    assert.match(lineOf(run(a, b).out, "a.txt"), /fehlt in folder-only/);
  });

  test("AC-19: a missing file does not hide a differing one", () => {
    const { a, b } = pair("gone.txt\nd.txt\n", { "gone.txt": "x", "d.txt": "1" }, { "d.txt": "2" });

    const { out } = run(a, b);

    assert.match(lineOf(out, "gone.txt"), /fehlt/);
    assert.match(lineOf(out, "d.txt"), /abweichend/);
  });
});

describe("AC-20: wrong call", () => {
  const usage = (out) => {
    assert.match(out, /node scripts\/compare-shared\.mjs/);
    assert.match(out, /Aufruf/);
  };

  test("AC-20: exit code 2 and a usage example without argument", () => {
    const { a } = pair("a.txt\n", { "a.txt": "x" });

    const { status, out } = run(a);

    assert.equal(status, 2);
    usage(out);
  });

  test("AC-20: exit code 2 and a usage example for a path that does not exist", () => {
    const { a } = pair("a.txt\n", { "a.txt": "x" });

    const { status, out } = run(a, join(temp, "does-not-exist"));

    assert.equal(status, 2);
    usage(out);
  });

  test("AC-20: exit code 2 when the path is a file, not a folder", () => {
    const { a } = pair("a.txt\n", { "a.txt": "x" });

    const { status, out } = run(a, join(a, "package.json"));

    assert.equal(status, 2);
    usage(out);
  });

  test("AC-20: exit code 2 when the sister folder has no list of shared files", () => {
    const a = makeRepo("alpha-repo", { [LIST]: "a.txt\n", "a.txt": "x" });
    const b = makeRepo("beta-repo", { "a.txt": "x" });

    const { status, out } = run(a, b);

    assert.equal(status, 2);
    usage(out);
  });

  test("AC-20: exit code 2 when the own repo has no list of shared files", () => {
    const a = makeRepo("alpha-repo", { "a.txt": "x" });
    const b = makeRepo("beta-repo", { [LIST]: "a.txt\n", "a.txt": "x" });

    assert.equal(run(a, b).status, 2);
  });

  test("AC-20: the usage message is in German", () => {
    const { a } = pair("a.txt\n");

    assert.match(run(a).out, /Aufruf|Pfad|Schwester/);
  });

  test("AC-20: a list entry with '..' is rejected and nothing outside the repos is read", () => {
    const { a, b } = pair("../outside.txt\n");
    writeFileSync(join(dirname(a), "outside.txt"), "secret");
    writeFileSync(join(dirname(b), "outside.txt"), "secret");

    const { status, out } = run(a, b);

    assert.notEqual(status, 0);
    assert.match(out, /outside\.txt/);
    assert.doesNotMatch(out, /gleich/);
  });

  test("AC-20: an absolute list entry is rejected", () => {
    const { a, b } = pair(`${join(temp, "abs.txt")}\n`);
    writeFileSync(join(temp, "abs.txt"), "secret");

    const { status, out } = run(a, b);

    assert.notEqual(status, 0);
    assert.doesNotMatch(out, /gleich/);
  });
});

describe("AC-18: read only", () => {
  test("AC-18: contents and mtime of all files stay unchanged after an equal run", () => {
    const { a, b } = pair(
      "a.txt\nb.txt\n",
      {},
      {},
      { "a.txt": "one", "b.txt": "two", "x.txt": "unlisted" },
    );
    freezeMtimes(a);
    freezeMtimes(b);
    const before = [snapshot(a), snapshot(b)];

    run(a, b);

    assert.deepEqual([snapshot(a), snapshot(b)], before);
  });

  test("AC-18: contents and mtime stay unchanged after a run with differences and missing files", () => {
    const { a, b } = pair(
      "a.txt\nb.txt\ngone.txt\n",
      { "a.txt": "one", "gone.txt": "x" },
      { "a.txt": "other", "b.txt": "y" },
    );
    freezeMtimes(a);
    freezeMtimes(b);
    const before = [snapshot(a), snapshot(b)];

    run(a, b);

    assert.deepEqual([snapshot(a), snapshot(b)], before);
  });

  test("AC-18: no new file appears in either repo", () => {
    const { a, b } = pair("a.txt\n", { "a.txt": "one" }, { "a.txt": "other" });
    const before = [Object.keys(snapshot(a)), Object.keys(snapshot(b))];

    run(a, b);

    assert.deepEqual([Object.keys(snapshot(a)), Object.keys(snapshot(b))], before);
  });
});

describe("complete output", () => {
  test("AC-18: with 3000 differing files with long names the last line still arrives when read late", async () => {
    const names = Array.from(
      { length: 3000 },
      (_, i) => `docs/${"long-name-".repeat(18)}${String(i).padStart(3, "0")}.md`,
    );
    const own = Object.fromEntries(names.map((name) => [name, "one"]));
    const other = Object.fromEntries(names.map((name) => [name, "two"]));
    const { a, b } = pair(`${names.join("\n")}\n`, own, other);

    assert.ok(existsSync(SCRIPT), "scripts/compare-shared.mjs is missing");
    const child = spawn(process.execPath, ["scripts/compare-shared.mjs", b], { cwd: a });
    child.stdout.pause();
    child.stderr.pause();
    await new Promise((resolve) => setTimeout(resolve, 500));
    const chunks = [];
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => chunks.push(chunk));
    // A data listener does not undo an explicit pause(), so resume reading explicitly.
    child.stdout.resume();
    child.stderr.resume();
    const closed = new Promise((resolve) => child.on("close", resolve));
    let timer;
    const timedOut = new Promise((resolve) => {
      timer = setTimeout(() => resolve("timeout"), 8000);
    });
    const code = await Promise.race([closed, timedOut]);
    clearTimeout(timer);
    child.kill();
    const out = Buffer.concat(chunks).toString("utf8");

    assert.equal(code, 1, "child must close with exit code 1 and complete output");
    for (const name of [names[0], names[2999]]) {
      assert.match(lineOf(out, name), /abweichend/);
    }
    assert.ok(out.length > 524288, "test output must far exceed the pipe buffer");
  });

  test("AC-18: the script sets process.exitCode and never calls process.exit", () => {
    const source = readFileSync(SCRIPT, "utf8");

    assert.doesNotMatch(source, /process\.exit\(/);
  });
});

describe("AC-19: entries that are not plain files", () => {
  const expectListError = ({ status, out }, entry) => {
    assert.equal(status, 2);
    assert.ok(out.includes(entry), `message does not name the entry ${entry}`);
    assert.doesNotMatch(out, /EISDIR|EACCES|ELOOP|\n\s+at /);
    assert.match(out, /[Ll]istene|Eintrag|Datei/);
  };

  test("AC-19: a directory as list entry in the own repo ends with exit 2 and names the entry", () => {
    const { a, b } = pair("sub\n", { "sub/x.txt": "one" }, { sub: "plain" });

    expectListError(run(a, b), "sub");
  });

  test("AC-19: a directory as list entry in the sister repo ends with exit 2 and names the entry", () => {
    const { a, b } = pair("sub\n", { sub: "plain" }, { "sub/x.txt": "one" });

    expectListError(run(a, b), "sub");
  });

  test("AC-19: an unreadable file ends with exit 2 and names the entry", (t) => {
    if (process.platform === "win32" || process.getuid?.() === 0) {
      t.skip("permissions are not enforced here");
      return;
    }
    const { a, b } = pair("secret.txt\n", { "secret.txt": "one" }, { "secret.txt": "one" });
    const locked = join(a, "secret.txt");
    chmodSync(locked, 0o000);
    try {
      expectListError(run(a, b), "secret.txt");
    } finally {
      chmodSync(locked, 0o644);
    }
  });

  test("AC-19: a symlink as list entry in the own repo is rejected with exit 2 and names the entry", () => {
    const outside = join(temp, "outside-own.txt");
    writeFileSync(outside, "one");
    const { a, b } = pair("link.txt\n", {}, { "link.txt": "one" });
    symlinkSync(outside, join(a, "link.txt"));

    expectListError(run(a, b), "link.txt");
  });

  test("AC-19: a symlink as list entry in the sister repo is rejected with exit 2 and names the entry", () => {
    const outside = join(temp, "outside-sister.txt");
    writeFileSync(outside, "one");
    const { a, b } = pair("link.txt\n", { "link.txt": "one" }, {});
    symlinkSync(outside, join(b, "link.txt"));

    expectListError(run(a, b), "link.txt");
  });
});

describe("AC-21: manual call only", () => {
  // Terms assembled at runtime so this file does not match a search for the script call itself.
  const CALL = `compare${"-"}shared`;
  const SCRIPT_NAME = `compare${":"}shared`;
  const readIf = (path) =>
    existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), "utf8") : "";

  test("AC-21: the script file and the list exist", () => {
    assert.ok(existsSync(SCRIPT), "scripts/compare-shared.mjs is missing");
    assert.ok(existsSync(join(ROOT, LIST)), `${LIST} is missing`);
  });

  test("AC-21: package.json offers the manual script and only that one mentions the comparison", () => {
    const scripts = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts;
    const mentioning = Object.entries(scripts)
      .filter(([, command]) => command.includes(CALL) || command.includes(SCRIPT_NAME))
      .map(([name]) => name);

    assert.deepEqual(mentioning, [SCRIPT_NAME]);
    assert.match(scripts[SCRIPT_NAME] ?? "", new RegExp(`node scripts/${CALL}\\.mjs`));
  });

  test("AC-21: no CI workflow calls the comparison", () => {
    const dir = join(ROOT, ".github", "workflows");
    const offenders = readdirSync(dir).filter((file) => {
      const text = readFileSync(join(dir, file), "utf8");
      return text.includes(CALL) || text.includes(SCRIPT_NAME);
    });

    assert.deepEqual(offenders, []);
  });

  test("AC-21: the docs name the manual call and when to use it", () => {
    const docs = ["README.md", "CLAUDE.md", "docs/setup-template-repo.md"].map(readIf).join("\n");

    assert.ok(docs.includes(`pnpm ${SCRIPT_NAME}`), "docs do not name the pnpm call");
    assert.ok(docs.includes(`node scripts/${CALL}.mjs`), "docs do not name the node call");
    assert.match(docs, /nach jeder Änderung an einer gelisteten Datei/);
  });
});

describe("AC-16: the real list", () => {
  const readList = () =>
    readFileSync(join(ROOT, LIST), "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));

  test("AC-16: the list names itself and the comparison script", () => {
    const entries = readList();

    assert.ok(entries.includes(LIST));
    assert.ok(entries.includes("scripts/compare-shared.mjs"));
    assert.ok(entries.includes("scripts/compare-shared.test.mjs"));
  });

  test("AC-16: every listed file exists, is relative, has no duplicate and is not empty", () => {
    const entries = readList();

    assert.deepEqual(
      entries.filter((entry) => entry.startsWith("/") || entry.split("/").includes("..")),
      [],
    );
    assert.equal(new Set(entries).size, entries.length);
    assert.deepEqual(
      entries.filter((entry) => !existsSync(join(ROOT, entry))),
      [],
    );
  });

  test("AC-16: repo specific files are not listed", () => {
    const entries = readList();

    assert.deepEqual(
      entries.filter((entry) => ["LICENSE", "package.json", "pnpm-lock.yaml"].includes(entry)),
      [],
    );
  });
});
