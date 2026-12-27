import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";

export interface SegmentOption<T extends string | number> {
  value: T;
  /** Visible text of the segment (never truncated, AC-203). */
  label: string;
}

export interface SegmentedChoiceProps<T extends string | number> {
  /** Unique per card instance and choice; the visible caption gets the id `${id}-label`. */
  id: string;
  /** Visible caption; the group is named by it (`aria-labelledby`). */
  label: string;
  options: readonly SegmentOption<T>[];
  /** The chosen option; a value outside the options leaves every segment unchosen. */
  value: T | null;
  /** Locked (AC-189): `aria-disabled`, clicks and keys change nothing, focus stays possible. */
  disabled?: boolean;
  /** Id of an element that describes the group (e.g. a note, AC-193). */
  describedBy?: string;
  /** Text next to the caption (e.g. the label of a value without segment); absent renders nothing. */
  valueText?: string;
  onChange: (value: T) => void;
}

/** Index of the segment an arrow key, Home or End moves to; -1 for other keys. */
function targetIndex(key: string, current: number, count: number): number {
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (current + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (current + count - 1) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return -1;
  }
}

/** The shared segment choice (AC-203): a radio group with roving tabindex, wrapping rows and a visible caption. */
export function segmentedChoice<T extends string | number>(
  props: SegmentedChoiceProps<T>,
): TemplateResult {
  const { id, label, options, value, disabled = false, describedBy, valueText, onChange } = props;
  const labelId = `${id}-label`;
  const chosen = options.findIndex((option) => option.value === value);
  const tabStop = Math.max(chosen, 0);

  const onKeyDown = (event: KeyboardEvent) => {
    if (disabled) return;
    const index = targetIndex(event.key, chosen, options.length);
    const next = options[index];
    if (next === undefined) return;
    event.preventDefault();
    onChange(next.value);
    const radios = event.currentTarget instanceof Element ? event.currentTarget.children : [];
    (radios[index] as HTMLElement | undefined)?.focus();
  };

  return html`<div class="segmented-field">
    <span class="segmented-label" id=${labelId}>${label}</span>
    ${valueText === undefined ? nothing : html`<span class="segmented-value">${valueText}</span>`}
    <div
      class="segmented"
      role="radiogroup"
      aria-labelledby=${labelId}
      aria-describedby=${ifDefined(describedBy)}
      @keydown=${onKeyDown}
    >
      ${options.map(
        (option, index) => html`<button
          type="button"
          role="radio"
          aria-checked=${index === chosen ? "true" : "false"}
          aria-disabled=${ifDefined(disabled ? "true" : undefined)}
          tabindex=${index === tabStop ? "0" : "-1"}
          @click=${() => {
            if (!disabled) onChange(option.value);
          }}
        >${option.label}</button>`,
      )}
    </div>
  </div>`;
}
