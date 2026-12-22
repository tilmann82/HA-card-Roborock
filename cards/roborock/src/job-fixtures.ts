import type { ControlsHass } from "./controls-fixtures";
import { callsOf, hassForMode, type ModeHassOptions, withEntityState } from "./mode-fixtures";

export const JOB_ID = "input_text.robert_auftrag";

export interface JobHassOptions extends ModeHassOptions {
  /** State of the job helper; `null` omits the helper entity. Default "" (empty helper). */
  job?: string | null;
  /** Attributes of the helper; default `{ max: 255 }` (use `{}` for a helper without max). */
  jobAttributes?: Record<string, unknown>;
  /** Answer of input_text.set_value (data of the call); default is an immediate success. */
  setValue?: (data: { entity_id: string; value: string }) => Promise<unknown>;
}

/**
 * hassForMode plus the user's input_text helper (no device, platform input_text). The service
 * input_text.set_value does not change the state: tests do that with withJob (the helper follows
 * only after the test lets it, like the real round trip through HA).
 */
export function hassForJob(options: JobHassOptions = {}): ControlsHass {
  const { job = "", jobAttributes = { max: 255 }, setValue, ...modeOptions } = options;
  const hass = hassForMode(modeOptions);
  const original = hass.callService.getMockImplementation();
  if (!original) throw new Error("fixture: callService has no implementation");
  hass.callService.mockImplementation((...args: unknown[]) => {
    const [domain, service, data] = args;
    if (domain === "input_text" && service === "set_value" && setValue) {
      return setValue(data as { entity_id: string; value: string });
    }
    return original(...args);
  });
  if (job !== null) {
    hass.states = {
      ...hass.states,
      [JOB_ID]: {
        entity_id: JOB_ID,
        state: job,
        attributes: { friendly_name: "Robert Auftrag", ...jobAttributes },
      },
    };
    hass.entities = {
      ...hass.entities,
      [JOB_ID]: { entity_id: JOB_ID, platform: "input_text", device_id: null },
    };
  }
  return hass;
}

/** The helper shows another text (the written value arrived, or something else wrote). */
export const withJob = (hass: ControlsHass, state: string): ControlsHass =>
  withEntityState(hass, JOB_ID, state);

/** The input_text.set_value calls recorded by the callService spy. */
export const setValueCalls = (hass: ControlsHass): unknown[][] =>
  callsOf(hass, "input_text", "set_value");

/** The text of the n-th set_value call, or undefined. */
export const writtenValue = (hass: ControlsHass, index = 0): string | undefined =>
  (setValueCalls(hass)[index]?.[2] as { value?: string } | undefined)?.value;
