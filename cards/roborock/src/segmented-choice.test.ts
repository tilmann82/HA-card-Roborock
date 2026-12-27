import { render } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { groupName } from "./test-dom";
import { type SegmentedChoiceProps, segmentedChoice } from "./ui/segmented-choice";
import { statusViewStyles } from "./ui/styles";

/*
 * Contract of the shared segment choice (increment 16c; AC-203, AC-193), rendered without the card:
 * - A visible caption element with id `${id}-label` (text = `label`) and a group
 *   `[role="radiogroup"]` whose `aria-labelledby` points at that id (no `aria-label`).
 * - One `[role="radio"]` per option (text = option label) with `aria-checked`; roving tabindex
 *   (chosen segment 0, the others -1; without a chosen segment the first has 0).
 * - Clicks and the arrow keys call `onChange` with the option value; arrows (left/right/up/down) wrap,
 *   Home/End jump; the focus moves with the choice.
 * - `disabled`: every radio has aria-disabled="true", nothing is called, focus stays possible.
 * - CSS (the real layout is measured by the ui-designer/E2E, happy-dom has no layout): `.segmented`
 *   wraps (flex-wrap), `.segmented button` is at least 44 px high and wide, nothing scrolls or is cut off.
 */

const OPTIONS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma" },
] as const;

type Value = (typeof OPTIONS)[number]["value"];

let container: HTMLElement;

function mount(props: Partial<SegmentedChoiceProps<Value>> = {}) {
  const onChange = vi.fn();
  container = document.createElement("div");
  document.body.append(container);
  render(
    segmentedChoice<Value>({
      id: "seg",
      label: "Auswahl",
      options: OPTIONS,
      value: "a",
      onChange,
      ...props,
    }),
    container,
  );
  return { onChange };
}

const group = (): HTMLElement | null => container.querySelector('[role="radiogroup"]');
const radios = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('[role="radio"]')];
const key = (el: HTMLElement | undefined, name: string) =>
  el?.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));

afterEach(() => {
  document.body.innerHTML = "";
});

describe("segment choice markup (AC-203)", () => {
  it("AC-203: names the group by its visible caption", () => {
    mount();
    const caption = container.querySelector("#seg-label");
    expect([
      caption?.textContent?.trim(),
      group()?.getAttribute("aria-labelledby"),
      group() ? groupName(group() as HTMLElement) : "",
      group()?.hasAttribute("aria-label"),
    ]).toEqual(["Auswahl", "seg-label", "Auswahl", false]);
  });

  it("AC-203: shows one radio per option with its label, in order", () => {
    mount();
    expect(radios().map((r) => r.textContent?.trim())).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("AC-203: marks exactly the chosen option as checked", () => {
    mount({ value: "b" });
    expect(radios().map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
  });

  it("AC-203: marks no option as checked when the value is outside the options", () => {
    mount({ value: null });
    expect(radios().map((r) => r.getAttribute("aria-checked"))).toEqual([
      "false",
      "false",
      "false",
    ]);
  });

  it("AC-203: makes only the chosen segment reachable by Tab", () => {
    mount({ value: "b" });
    expect(radios().map((r) => r.getAttribute("tabindex"))).toEqual(["-1", "0", "-1"]);
  });

  it("AC-203: makes the first segment reachable by Tab when none is chosen", () => {
    mount({ value: null });
    expect(radios().map((r) => r.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
  });

  it("AC-193: links the group to its description when one is given", () => {
    mount({ describedBy: "note-1" });
    expect(group()?.getAttribute("aria-describedby")).toBe("note-1");
  });
});

describe("segment choice operation (AC-203)", () => {
  it("AC-203: reports the value of a clicked segment", () => {
    const { onChange } = mount();
    radios()[2]?.click();
    expect(onChange.mock.calls).toEqual([["c"]]);
  });

  it.each([
    ["ArrowRight", "a", "b"],
    ["ArrowDown", "a", "b"],
    ["ArrowLeft", "b", "a"],
    ["ArrowUp", "b", "a"],
    ["ArrowRight", "c", "a"],
    ["ArrowLeft", "a", "c"],
    ["Home", "c", "a"],
    ["End", "a", "c"],
  ] as const)("AC-203: %s from %s chooses %s", (name, from, to) => {
    const { onChange } = mount({ value: from });
    key(
      radios().find((r) => r.getAttribute("aria-checked") === "true"),
      name,
    );
    expect(onChange.mock.calls).toEqual([[to]]);
  });

  it("AC-203: moves the focus together with the choice", () => {
    mount({ value: "a" });
    key(radios()[0], "ArrowRight");
    expect(document.activeElement).toBe(radios()[1]);
  });

  it("AC-203: leaves other keys alone", () => {
    const { onChange } = mount();
    key(radios()[0], "x");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("AC-203: with no chosen segment an arrow chooses a neighbour of the first one", () => {
    const { onChange } = mount({ value: null });
    key(radios()[0], "ArrowRight");
    expect(onChange.mock.calls).toEqual([["a"]]);
  });
});

describe("segment choice while locked (AC-189)", () => {
  it("AC-189: marks every segment aria-disabled", () => {
    mount({ disabled: true });
    expect(radios().map((r) => r.getAttribute("aria-disabled"))).toEqual(["true", "true", "true"]);
  });

  it("AC-189: ignores clicks and arrow keys", () => {
    const { onChange } = mount({ disabled: true });
    radios()[1]?.click();
    key(radios()[0], "ArrowRight");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("AC-189: keeps the segments focusable", () => {
    mount({ disabled: true });
    expect(radios().some((r) => r.hasAttribute("disabled"))).toBe(false);
  });
});

describe("segment choice styles (AC-203)", () => {
  const css = statusViewStyles.cssText;
  const declarationsOf = (selector: string): string =>
    css.match(new RegExp(`(?:^|[},\\s])${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

  it("AC-203: wraps segments into further rows instead of scrolling", () => {
    const rule = declarationsOf("\\.segmented");
    expect([/flex-wrap:\s*wrap/.test(rule), /overflow-x:\s*(auto|scroll)/.test(rule)]).toEqual([
      true,
      false,
    ]);
  });

  it("AC-203: gives every segment a touch target of at least 44 x 44 px", () => {
    const rule = declarationsOf("\\.segmented button");
    expect([
      /min-block-size:\s*(4[4-9]|[5-9]\d|\d{3,})px/.test(rule),
      /min-inline-size:\s*(4[4-9]|[5-9]\d|\d{3,})px/.test(rule),
    ]).toEqual([true, true]);
  });

  it("AC-203: never cuts a segment label off with an ellipsis", () => {
    expect(/text-overflow:\s*ellipsis/.test(declarationsOf("\\.segmented button"))).toBe(false);
  });
});
