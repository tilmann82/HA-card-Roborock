import { type Mock, vi } from "vitest";
import { hassForStatusView, type StatusHassOptions } from "./status-fixtures";
import type { Hass } from "./types";

export type ServiceCall = [string, string, ...unknown[]];

/** Fake hass with a spy for hass.callService; the spy is typed for easy inspection. */
export type ControlsHass = Hass & { callService: Mock<(...args: unknown[]) => Promise<unknown>> };

export interface ControlsHassOptions extends StatusHassOptions {
  /** Raw supported_features attribute; `undefined` removes the attribute (AC-13). */
  supported_features?: unknown;
  /** Replaces the default callService implementation (resolves immediately). */
  callService?: (...args: unknown[]) => Promise<unknown>;
}

/** The real robot's supported_features (30524); contains SEND_COMMAND (256). */
export const ROBOT_FEATURES = 30524;
const SEND_COMMAND = 256;

/**
 * Default for the older suites (controls, map picker, map image): the real robot's features
 * without SEND_COMMAND. With SEND_COMMAND the card calls roborock.get_maps on mount (AC-33),
 * which would add a service call to suites that assert on the calls of the controls or on
 * "no service calls" (AC-32). The room suites opt in via `hassForRooms` (full 30524).
 */
export const DEFAULT_FEATURES = ROBOT_FEATURES & ~SEND_COMMAND;

/** Fake hass for the controls: vacuum.robert with configurable features and a callService spy. */
export function hassForControls(options: ControlsHassOptions = {}): ControlsHass {
  const { supported_features: _ignored, callService, ...statusOptions } = options;
  const supportedFeatures =
    "supported_features" in options ? options.supported_features : DEFAULT_FEATURES;
  const hass = hassForStatusView(statusOptions);
  const vacuum = hass.states["vacuum.robert"];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  const attributes = { ...vacuum.attributes };
  if (supportedFeatures === undefined) delete attributes.supported_features;
  else attributes.supported_features = supportedFeatures;
  hass.states = { ...hass.states, "vacuum.robert": { ...vacuum, attributes } };
  const spy = vi.fn(callService ?? (() => Promise.resolve({ context: {} })));
  return Object.assign(hass, { callService: spy });
}

/** Copy of `hass` where only the vacuum state changed; keeps the same callService spy. */
export function withVacuumState(hass: ControlsHass, state: string): ControlsHass {
  const vacuum = hass.states["vacuum.robert"];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return {
    ...hass,
    states: { ...hass.states, "vacuum.robert": { ...vacuum, state } },
  };
}

/** Copy of `hass` where only supported_features changed (`undefined` removes the attribute). */
export function withSupportedFeatures(
  hass: ControlsHass,
  features: number | undefined,
): ControlsHass {
  const vacuum = hass.states["vacuum.robert"];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  const attributes = { ...vacuum.attributes };
  if (features === undefined) delete attributes.supported_features;
  else attributes.supported_features = features;
  return {
    ...hass,
    states: { ...hass.states, "vacuum.robert": { ...vacuum, attributes } },
  };
}

/** A promise that stays pending until `resolve`/`reject` is called (slow service call). */
export function deferred<T = unknown>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Domain, service and the JSON of the remaining arguments (data/target) of a callService call. */
export function describeCall(call: unknown[]): { domain: unknown; service: unknown; rest: string } {
  return { domain: call[0], service: call[1], rest: JSON.stringify(call.slice(2)) };
}
