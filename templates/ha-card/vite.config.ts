/// <reference types="vitest/config" />
import { defineConfig } from "vite";

// Ergebnis: eine einzelne ES-Moduldatei (dist/__NAME__-card.js), die in HA als Dashboard-Ressource
// (Typ "JavaScript-Modul") geladen wird. Lit wird bewusst mitgebündelt.
export default defineConfig({
  build: {
    lib: {
      entry: "src/index.ts",
      formats: ["es"],
      fileName: () => "__NAME__-card.js",
    },
    minify: true,
    sourcemap: false,
    emptyOutDir: true,
  },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts"],
    // Knappe Ausgabe: Punkte für bestandene Tests, Details nur bei Fehlern (spart Kontext für Agenten).
    reporters: ["dot"],
  },
});
