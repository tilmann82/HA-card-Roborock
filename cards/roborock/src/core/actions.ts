import { parseFeatures } from "./features";

export type ActionId = "start" | "pause" | "stop" | "return_home";

export interface ControlAction {
  id: ActionId;
  enabled: boolean;
}

export interface ControlsModel {
  actions: ControlAction[];
  /** The action that makes the most sense right now (highlighted), or null. */
  emphasis: ActionId | null;
  /** Start resumes a paused run. */
  resume: boolean;
  notice: "no_features" | null;
}

export interface ControlsInput {
  supported_features: unknown;
  /** State of the vacuum entity; null while unknown. */
  state: string | null;
  /** The start is under way (sign of life): Pause, Stop and Dock work although the robot is docked. */
  start_expected?: boolean;
}

const ORDER: readonly ActionId[] = ["start", "pause", "stop", "return_home"];

/** Vacuum states in which an action is meaningful; anything else (incl. unavailable) disables it. */
const ACTIVE_IN: Record<ActionId, readonly string[]> = {
  start: ["docked", "idle", "paused", "error", "returning"],
  pause: ["cleaning", "returning"],
  stop: ["cleaning", "paused", "returning"],
  return_home: ["cleaning", "paused", "idle", "error"],
};

export function buildControls({
  supported_features,
  state,
  start_expected = false,
}: ControlsInput): ControlsModel {
  const features = parseFeatures(supported_features);
  const early = start_expected && (state === "docked" || state === "idle");
  const actions = ORDER.filter((id) => features[id]).map((id) => ({
    id,
    enabled:
      state !== null &&
      (ACTIVE_IN[id].includes(state) || (early && (id === "pause" || id === "stop"))),
  }));
  const isEnabled = (id: ActionId): boolean => actions.some((a) => a.id === id && a.enabled);
  const emphasis = isEnabled("pause") ? "pause" : isEnabled("start") ? "start" : null;
  return {
    actions,
    emphasis,
    resume: state === "paused",
    notice: features.available ? null : "no_features",
  };
}
