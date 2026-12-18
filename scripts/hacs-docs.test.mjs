import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listCards } from "./hacs-rules.mjs";

// Docs of the HA template for HACS (template split, ADR 0004, increment 9): AC-4 (inventory is
// current, no boundary test), AC-9 (HACS part of CLAUDE.md and README), AC-45 (README section and
// setup guide) and the final ADR 0004. Only files of the repo are read; nothing is executed.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const pkg = () => JSON.parse(read("package.json"));
// Terms assembled at runtime so this file does not match the term searches of AC-3 itself.
const WEB_AREA = new RegExp(`Grenztest|check-boundaries|${"Web"}${"app"}|${"app"}s/`, "i");

/** The text of the "## <title>" section up to the next "## " heading (empty if missing). */
function section(text, title) {
  const all = text.split("\n");
  const start = all.findIndex((line) => new RegExp(`^##\\s+${title}\\s*$`).test(line));
  if (start === -1) return "";
  const rest = all.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

describe("AC-4: the inventory of the HA template", () => {
  const inventory = read("docs/ha-bestandsliste.md");
  const rows = inventory
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").map((cell) => cell.trim()));
  const paths = rows
    .map((cells) => /^`([^`]+)`$/.exec(cells[1] ?? "")?.[1])
    .filter((path) => path !== undefined);

  test("AC-4: the inventory still lives at docs/ha-bestandsliste.md and has entries", () => {
    assert.ok(paths.length > 10, "too few inventory entries found");
  });

  for (const path of [
    "hacs.json",
    "LICENSE",
    ".github/workflows/release.yml",
    ".github/workflows/hacs.yml",
    "scripts/check-hacs.mjs",
    "scripts/hacs-rules.mjs",
    "scripts/release-preflight.mjs",
  ]) {
    test(`AC-4: the inventory lists ${path}`, () => {
      assert.ok(paths.includes(path), `${path} is not an inventory entry`);
    });
  }

  test("AC-4: every path named in the inventory exists", () => {
    const missing = paths.filter((path) => !existsSync(join(ROOT, path)));

    assert.deepEqual(missing, []);
  });

  test("AC-4: the inventory mentions neither a boundary test nor the web area", () => {
    const hits = inventory
      .split("\n")
      .filter((line) => WEB_AREA.test(line))
      .map((line) => line.trim().slice(0, 70));

    assert.deepEqual(hits, []);
  });

  test("AC-4: scripts/ holds no boundary test", () => {
    const files = readdirSync(join(ROOT, "scripts")).filter((file) => /boundar/i.test(file));

    assert.deepEqual(files, []);
  });

  test("AC-4: the root package.json calls no boundary test", () => {
    assert.doesNotMatch(JSON.stringify(pkg().scripts), /boundar/i);
  });
});

describe("AC-9: the HACS part of CLAUDE.md and README", () => {
  const claude = read("CLAUDE.md");

  test("AC-9: CLAUDE.md names the rule of exactly one card per repo", () => {
    assert.match(claude, /genau eine Karte/i);
  });

  test("AC-9: CLAUDE.md names hacs.json and LICENSE as HACS duties", () => {
    assert.match(claude, /hacs\.json/);
    assert.match(claude, /LICENSE/);
  });

  test("AC-9: CLAUDE.md describes the release by tag vX.Y.Z", () => {
    assert.match(claude, /vX\.Y\.Z/);
  });

  test("AC-9: CLAUDE.md names the structure check pnpm check:hacs", () => {
    assert.match(claude, /pnpm check:hacs/);
  });

  test("AC-9: the script check:hacs exists in the root package.json", () => {
    assert.ok(pkg().scripts["check:hacs"]);
  });

  for (const file of ["CLAUDE.md", "README.md"]) {
    test(`AC-9: ${file} no longer announces HACS parts for later`, () => {
      assert.doesNotMatch(read(file), /weiteren Inkrementen|schrittweise ergänzt|Rohfassung/);
    });
  }
});

describe("AC-45: README section Installation über HACS", () => {
  const readme = read("README.md");
  const hacsSection = section(readme, "Installation über HACS");

  test("AC-45: the README has the section 'Installation über HACS'", () => {
    assert.notEqual(hacsSection, "", "section is missing");
  });

  test("AC-45: the section names the custom repository", () => {
    assert.match(hacsSection, /benutzerdefiniert/i);
  });

  test('AC-45: the section names the category "Dashboard"', () => {
    assert.match(hacsSection, /Dashboard/);
  });

  test("AC-45: the section says to install the card", () => {
    assert.match(hacsSection, /installier|herunterlad/i);
  });

  // Template state = no card that git does not ignore. With a card (AC-24) the generator has
  // replaced the placeholder, so the filled state is checked instead.
  const hasCard = listCards(ROOT).some((card) => !card.ignored);

  test("AC-45: the card type is the only placeholder, in the format the generator replaces", () => {
    const placeholders = hacsSection.match(/<PLATZHALTER[^>]*>/g) ?? [];

    assert.deepEqual(
      placeholders,
      hasCard ? [] : ["<PLATZHALTER: Kartentyp, setzt pnpm new:card>"],
    );
  });

  test("AC-45: the placeholder sits where the card type custom:<name> is named", () => {
    assert.match(
      hacsSection,
      hasCard ? /`custom:[a-z0-9][a-z0-9-]*-card`/ : /`<PLATZHALTER: Kartentyp[^>]*>`/,
    );
  });

  test("AC-45: no custom: prefix stands directly before the placeholder (the generator adds it)", () => {
    assert.doesNotMatch(hacsSection, /custom:\s*`?<PLATZHALTER/);
  });

  test("AC-45: with a card the card type custom:<name>-card is named exactly once", () => {
    const types = hacsSection.match(/custom:[a-z0-9][a-z0-9-]*-card/g) ?? [];

    assert.equal(types.length, hasCard ? 1 : 0, hacsSection);
  });

  test("AC-45: the section names the minimum Home Assistant version from hacs.json", () => {
    const minimum = JSON.parse(read("hacs.json")).homeassistant;

    assert.match(hacsSection, new RegExp(minimum.replaceAll(".", "\\.")));
  });
});

describe("AC-45: setup guide names the HACS steps of the user", () => {
  const guide = read("docs/setup-template-repo.md");
  const hacsGuide = section(guide, "[^\\n]*HACS[^\\n]*");

  test("AC-45: the guide has an own section about HACS", () => {
    assert.match(guide, /^##\s+.*HACS/m);
    assert.notEqual(hacsGuide, "", "section text is empty");
  });

  test("AC-9: the guide says the HACS check and the generator need a git repository", () => {
    assert.match(
      guide,
      /check:hacs[\s\S]{0,300}Git-Repository|Git-Repository[\s\S]{0,300}check:hacs/,
    );
    assert.match(
      guide,
      /Generator[\s\S]{0,300}Git-Repository|Git-Repository[\s\S]{0,300}Generator/,
    );
  });

  test("AC-9: the guide warns that a ZIP export without .git shows the missing-repository message", () => {
    assert.match(guide, /ZIP/);
    assert.match(guide, /Kein Git-Repository gefunden/);
  });

  test("AC-9: the guide tells to run git init after unpacking the ZIP", () => {
    assert.match(guide, /ZIP[\s\S]{0,400}git init|git init[\s\S]{0,400}ZIP/);
  });

  test("AC-45: the guide says to make the repo public", () => {
    assert.match(hacsGuide, /öffentlich/i);
  });

  test("AC-45: the guide names the description", () => {
    assert.match(hacsGuide, /Beschreibung/);
  });

  test("AC-45: the guide names topics and suggests some", () => {
    assert.match(hacsGuide, /Topics/);
    assert.match(hacsGuide, /home-assistant/);
    assert.match(hacsGuide, /hacs/);
  });

  test("AC-45: the guide says to enable issues", () => {
    assert.match(hacsGuide, /Issues/);
  });

  test("AC-45: the guide says to enter the rights holder in LICENSE", () => {
    assert.match(hacsGuide, /LICENSE/);
    assert.match(hacsGuide, /Rechteinhaber/);
  });

  test("AC-45: the guide says to replace the placeholders", () => {
    assert.match(hacsGuide, /Platzhalter/);
  });

  test("AC-45: the guide describes the first release by tag vX.Y.Z", () => {
    assert.match(hacsGuide, /vX\.Y\.Z/);
    assert.match(hacsGuide, /git tag/);
  });

  test("AC-45: the guide names the validation workflow hacs.yml", () => {
    assert.match(guide, /hacs\.yml/);
  });
});

describe("AC-10, AC-4: ADR 0004 is final", () => {
  const adr = read("docs/adr/0004-stack-ha-karten-template.md");

  test("AC-10: the status is Akzeptiert", () => {
    assert.match(adr, /\*\*Status:\*\*\s*Akzeptiert/);
  });

  test("AC-10: no hint on a draft is left", () => {
    assert.doesNotMatch(adr, /Rohfassung|Entwurf|folgen mit\s+der Umsetzung/i);
  });

  test("ADR 0004: it decides one card per repo", () => {
    assert.match(adr, /Eine Karte pro Repo|genau eine Karte/i);
  });

  test("ADR 0004: it decides the structure check", () => {
    assert.match(adr, /check-hacs/);
    assert.match(adr, /hacs-rules/);
  });

  test("ADR 0004: it decides the release by tag vX.Y.Z", () => {
    assert.match(adr, /vX\.Y\.Z/);
    assert.match(adr, /release\.yml/);
  });

  test("ADR 0004: it decides the validation in CI, skipping where it cannot run", () => {
    assert.match(adr, /hacs\.yml/);
    assert.match(adr, /hacs\/action/);
    assert.match(adr, /übersprungen|überspringt/i);
  });

  test("ADR 0004: it records the hardening (pinned actions, minimal rights)", () => {
    assert.match(adr, /SHA/);
    assert.match(adr, /permissions/);
  });
});
