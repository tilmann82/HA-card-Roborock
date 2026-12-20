import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

// Chain and docs of the HA template (template split, ADR 0004, increment 3, part A):
// AC-3 (no web app terms in agents, commands, CLAUDE.md, README), AC-8 (chain files),
// AC-9 (documented pnpm commands exist, one card per repo, HACS duties).

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const scripts = Object.keys(JSON.parse(read("package.json")).scripts);
// AC-3 search, terms assembled at runtime so this file does not match the search itself.
const WEB = "web";
const APP = "app";
const WEB_TERMS = new RegExp(
  [
    `${APP}s/`,
    `${WEB}-${APP}(?!-factory-template)`,
    `new:${APP}`,
    `${WEB}${APP}`,
    `\\b${"re"}${"act"}\\b`,
    `\\b${"tail"}${"wind"}\\b`,
  ].join("|"),
  "i",
);
const PNPM_BUILTINS = new Set(["install", "i", "add", "remove", "update", "audit", "exec", "dlx"]);
const list = (dir) => readdirSync(join(ROOT, dir)).sort();
const docFiles = [
  ...list(".claude/agents").map((file) => `.claude/agents/${file}`),
  ...list(".claude/commands").map((file) => `.claude/commands/${file}`),
  "CLAUDE.md",
  "README.md",
];

describe("AC-3: no web app term in agents, commands, CLAUDE.md and README", () => {
  for (const file of docFiles) {
    test(`AC-3: ${file} has no web app term`, () => {
      const hits = read(file)
        .split("\n")
        .filter((line) => WEB_TERMS.test(line))
        .map((line) => line.trim().slice(0, 70));

      assert.deepEqual(hits, []);
    });
  }
});

describe("AC-8: the chain files of the HA template", () => {
  test("AC-8: the six agents exist", () => {
    assert.deepEqual(list(".claude/agents"), [
      "architect.md",
      "implementer.md",
      "requirements-interviewer.md",
      "reviewer.md",
      "test-engineer.md",
      "ui-designer.md",
    ]);
  });

  test("AC-8: the commands are discover, architect, tdd, spec-review and new-card", () => {
    assert.deepEqual(list(".claude/commands"), [
      "architect.md",
      "discover.md",
      "new-card.md",
      "spec-review.md",
      "tdd.md",
    ]);
  });
});

describe("AC-9: CLAUDE.md and README describe only the HA kind", () => {
  for (const file of ["CLAUDE.md", "README.md"]) {
    test(`AC-9: every pnpm command named in ${file} exists as a root script`, () => {
      const named = [...read(file).matchAll(/\bpnpm\s+(?:run\s+)?([a-z][\w:-]*)/g)].map(
        (m) => m[1],
      );
      const missing = named.filter((name) => !PNPM_BUILTINS.has(name) && !scripts.includes(name));

      assert.deepEqual([...new Set(missing)], []);
    });
  }

  test("AC-9: CLAUDE.md names the rule of exactly one card per repo", () => {
    assert.match(read("CLAUDE.md"), /genau eine Karte/i);
  });

  test("AC-9: CLAUDE.md names the HACS duties", () => {
    assert.match(read("CLAUDE.md"), /HACS/);
  });
});

// Increment 3, part B: docs, templates and ADRs (AC-3, AC-10 to AC-13).
const LEGACY_DOCS = [
  "docs/adr/0001-stack.md",
  "docs/adr/0002-design-sprache.md",
  "docs/adr/0003-ha-e2e-layer.md",
  "docs/specs/ha-e2e-layer.md",
  "docs/handover/ha-e2e-layer.md",
];
const walk = (dir) =>
  readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length + 1));
const partBFiles = [
  ...walk("docs"),
  ...walk(".github/ISSUE_TEMPLATE"),
  ".github/PULL_REQUEST_TEMPLATE.md",
].filter((file) => !LEGACY_DOCS.includes(file));
const head = (file, lines = 12) => read(file).split("\n").slice(0, lines).join("\n");
const adrNumbers = () =>
  readdirSync(join(ROOT, "docs/adr"))
    .filter((file) => /^\d{4}-.+\.md$/.test(file))
    .map((file) => file.slice(0, 4))
    .sort();

describe("AC-3: no web app term in docs, templates and ADRs (legacy documents exempt)", () => {
  for (const file of partBFiles) {
    test(`AC-3: ${file} has no web app term`, () => {
      const hits = read(file)
        .split("\n")
        .filter((line) => WEB_TERMS.test(line))
        .map((line) => line.trim().slice(0, 70));

      assert.deepEqual(hits, []);
    });
  }
});

describe("AC-11: legacy documents state that they predate the split", () => {
  for (const file of LEGACY_DOCS) {
    test(`AC-11: ${file} names its origin before the split`, () => {
      assert.match(head(file), /vor der Aufteilung/i);
    });
  }

  test("AC-11: spec ha-e2e-layer marks AC-45 to AC-47 as obsolete", () => {
    const text = head("docs/specs/ha-e2e-layer.md", 14);

    assert.match(text, /AC-45/);
    assert.match(text, /AC-47/);
    assert.match(text, /gegenstandslos/i);
  });
});

describe("AC-10: ADR status and numbering", () => {
  for (const [file, successor] of [
    ["docs/adr/0001-stack.md", "0004"],
    ["docs/adr/0002-design-sprache.md", "0005"],
  ]) {
    test(`AC-10: ${file} is superseded by the existing ADR ${successor}`, () => {
      const status = read(file).match(/\*\*Status:\*\*\s*Abgelöst durch ADR (\d{4})/);

      assert.equal(status?.[1], successor);
      assert.ok(adrNumbers().includes(successor));
    });
  }

  test("AC-10: the ADRs are numbered consecutively from 0000 without gaps", () => {
    const numbers = adrNumbers();
    const expected = numbers.map((_, index) => String(index).padStart(4, "0"));

    assert.ok(numbers.length >= 6);
    assert.deepEqual(numbers, expected);
  });

  test("AC-10: every file in docs/adr follows the NNNN-title.md format", () => {
    const misnamed = readdirSync(join(ROOT, "docs/adr")).filter(
      (file) => !/^\d{4}-[a-z0-9][a-z0-9-]*\.md$/.test(file),
    );

    assert.deepEqual(misnamed, []);
  });

  test("AC-10: every ADR names a status", () => {
    const withoutStatus = adrNumbers()
      .filter((number) => number !== "0000")
      .map((number) => readdirSync(join(ROOT, "docs/adr")).find((f) => f.startsWith(`${number}-`)))
      .filter((file) => !/\*\*Status:\*\*/.test(read(`docs/adr/${file}`)));

    assert.deepEqual(withoutStatus, []);
  });

  test("AC-10: ADR 0003 is not superseded", () => {
    assert.match(read("docs/adr/0003-ha-e2e-layer.md"), /Status:\*\*\s*Akzeptiert/);
  });
});

describe("AC-11: the hint in ADR 0003 is accurate", () => {
  test("AC-11: the hint limits 'unchanged' to the exception of the ADR 0005 reference", () => {
    const text = head("docs/adr/0003-ha-e2e-layer.md", 14).replace(/\s+/g, " ");

    assert.match(text, /bis auf den Verweis auf ADR 0005/);
  });
});

describe("AC-12: ADR 0003 marks ADR 0005 as external", () => {
  test("AC-12: the reference names the external project repo and has no link", () => {
    const paragraphs = read("docs/adr/0003-ha-e2e-layer.md")
      .split(/\n\s*\n/)
      .filter((paragraph) => /ADR 0005/.test(paragraph));

    assert.ok(paragraphs.length > 0);
    for (const paragraph of paragraphs) {
      assert.match(paragraph, /extern/i);
      assert.match(paragraph, /SW-Factory-test/);
      assert.doesNotMatch(paragraph, /\]\(|https?:\/\/|adr\/0005-/);
    }
  });
});

describe("AC-13: setup guide matches this repo", () => {
  const guide = () => read("docs/setup-template-repo.md");

  test("AC-13: the guide names this repo and not the old template", () => {
    assert.match(guide(), /ha-card-factory-template/);
    assert.doesNotMatch(guide(), /software-factory-template/);
  });

  test("AC-13: the guide names no archive or folder of the old template", () => {
    assert.doesNotMatch(guide(), /software-factory/);
  });

  test("AC-13: the guide names every existing workflow", () => {
    const names = list(".github/workflows").map((file) =>
      read(`.github/workflows/${file}`)
        .match(/^name:\s*(.+)$/m)?.[1]
        .trim(),
    );

    assert.deepEqual(
      names.filter((name) => !name || !guide().includes(name)),
      [],
    );
  });

  test("AC-13: workflow files named in the guide exist", () => {
    const named = [...guide().matchAll(/[\w-]+\.yml\b/g)].map((match) => match[0]);
    const missing = named.filter(
      (file) => file !== "dependabot.yml" && !list(".github/workflows").includes(file),
    );

    assert.deepEqual(missing, []);
  });

  test("AC-13: CI jobs named in the guide exist in ci.yml", () => {
    const ci = read(".github/workflows/ci.yml");
    const jobs = [...ci.slice(ci.indexOf("\njobs:")).matchAll(/^ {2}([\w-]+):\s*$/gm)].map(
      (match) => match[1],
    );
    const named = [
      ...guide().matchAll(/(?:Jobs?|Checks?) `([\w-]+)`(?: und `([\w-]+)`)?/gi),
    ].flatMap((match) => match.slice(1).filter(Boolean));

    assert.deepEqual(
      named.filter((job) => !jobs.includes(job)),
      [],
    );
  });

  test("AC-13: the commands in the guide's flow exist", () => {
    const flowLine = guide().slice(guide().indexOf("## 9.")).split("\n")[1] ?? "";
    const commands = [...flowLine.matchAll(/`\/([a-z-]+)`/g)].map((match) => match[1]);

    assert.ok(commands.length > 0);
    assert.deepEqual(
      commands.filter((name) => !list(".claude/commands").includes(`${name}.md`)),
      [],
    );
  });
});

// AC-9 (spec change): after the generator command a renewed `pnpm install` stands before `pnpm check`,
// with the reason (dependencies of the new workspace package).
const GENERATOR = `pnpm new:${"card"}`;
const installStepAfterGenerator = (text) => {
  const results = [];
  let from = text.indexOf(GENERATOR);
  while (from !== -1) {
    const rest = text.slice(from + GENERATOR.length);
    const install = rest.indexOf("pnpm install");
    const check = rest.indexOf("pnpm check");
    const ordered = install !== -1 && (check === -1 || install < check);
    const reason =
      ordered &&
      /Abhängigkeiten und Typen/.test(rest.slice(Math.max(0, install - 300), install + 300));
    results.push(Boolean(ordered && reason));
    from = text.indexOf(GENERATOR, from + 1);
  }
  return results.some(Boolean);
};

describe("AC-9: renewed pnpm install after the generator command", () => {
  test("AC-9: README or the command part of CLAUDE.md names pnpm install after the generator, before pnpm check, with the reason", () => {
    assert.ok(["README.md", "CLAUDE.md"].some((file) => installStepAfterGenerator(read(file))));
  });

  test("AC-9: docs/setup-template-repo.md names pnpm install after the generator, before pnpm check, with the reason", () => {
    assert.ok(installStepAfterGenerator(read("docs/setup-template-repo.md")));
  });
});

describe("CVE-2026-111497: Node.js minimum version in the setup doc", () => {
  const sentences = () => read("docs/setup-template-repo.md").split(/(?<=[.!?])\s+|\n+/);

  test("CVE-2026-111497: one sentence names the CVE and the minimum versions 22.23.4, 24.22.1 and 26.12.1", () => {
    const hit = sentences().some(
      (sentence) =>
        sentence.includes("CVE-2026-111497") &&
        ["22.23.4", "24.22.1", "26.12.1"].every((version) => sentence.includes(version)),
    );

    assert.ok(hit);
  });
});
