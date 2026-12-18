import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { PACKAGE_DIR } from "./support";

// Drift protection (review of increment 6): `ResolvedConfig` is maintained in one place only,
// `src/config.d.mts`. The JSDoc of `src/config.mjs` refers to it instead of repeating the fields:
//   /** @typedef {import("./config.d.mts").ResolvedConfig} ResolvedConfig */
// and has no `@property` lines of its own.

const MJS = readFileSync(`${PACKAGE_DIR}src/config.mjs`, "utf8");
const DTS = readFileSync(`${PACKAGE_DIR}src/config.d.mts`, "utf8");

test("config.mjs takes the ResolvedConfig typedef from config.d.mts", () => {
  expect(MJS).toMatch(
    /@typedef\s*\{\s*import\(\s*["']\.\/config\.d\.mts["']\s*\)\.ResolvedConfig\s*\}\s*ResolvedConfig/,
  );
});

test("config.mjs does not repeat the fields of ResolvedConfig as @property", () => {
  expect(MJS).not.toMatch(/@property/);
});

test("config.d.mts remains the single definition of ResolvedConfig", () => {
  expect(DTS).toMatch(/export interface ResolvedConfig\b/);
});
