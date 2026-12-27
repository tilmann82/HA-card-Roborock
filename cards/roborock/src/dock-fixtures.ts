import type { ControlsHass } from "./controls-fixtures";
import type { DockRole } from "./core/dock";
import { HELPER_ID, hassForMode, type ModeHassOptions, withEntityState } from "./mode-fixtures";
import type { RoborockCard } from "./roborock-card";
import { deepText, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Fixtures for the dock section tests (increment 17f, v0.4.1): the robot "Robert" with its dock device
 * and the four dock switches under the real names of the reference installation (the mop switches carry
 * the room prefix "gastezimmer", the child lock does not). Registry: platform roborock, device
 * `dev_robert_dock` (identifier `duid_robert_dock`, found through the vacuum device `duid_robert`),
 * translation keys mop_drying, mop_washing, dust_emptying, child_lock.
 */

export const DOCK_IDS: Record<DockRole, string> = {
  dock_mop_drying: "switch.gastezimmer_robert_dock_mopp_trocknung",
  dock_mop_washing: "switch.gastezimmer_robert_dock_moppwasche",
  dock_dust_emptying: "switch.gastezimmer_robert_dock_staubentleerung",
  dock_child_lock: "switch.robert_dock_kindersicherung",
};

export const DOCK_ORDER: readonly DockRole[] = [
  "dock_mop_drying",
  "dock_mop_washing",
  "dock_dust_emptying",
  "dock_child_lock",
];

const TRANSLATION_KEYS: Record<DockRole, string> = {
  dock_mop_drying: "mop_drying",
  dock_mop_washing: "mop_washing",
  dock_dust_emptying: "dust_emptying",
  dock_child_lock: "child_lock",
};

export interface DockHassOptions extends ModeHassOptions {
  /** State per dock role (default "off" each); `null` leaves the entity out of states and registry. */
  dock?: Partial<Record<DockRole, string | null>>;
  /** Answer of switch.turn_on / switch.turn_off (service, entity id); default an immediate success. */
  switchCall?: (service: string, entityId: string) => Promise<unknown>;
  /** Switch states without registry entry (target of an `entities.dock_*` override). */
  extraStates?: Record<string, string>;
}

/** hassForMode (rooms, mode helper, vacuum docked) plus dock device, device registry and dock switches. */
export function hassForDock(options: DockHassOptions = {}): ControlsHass {
  const { dock = {}, switchCall, extraStates = {}, ...rest } = options;
  const base = hassForMode({ helper: "vac_and_mop", ...rest });
  const original = base.callService.getMockImplementation();
  base.callService.mockImplementation((...args: unknown[]) => {
    if (args[0] === "switch" && switchCall) {
      const data = args[2] as { entity_id: string };
      return switchCall(String(args[1]), data.entity_id);
    }
    return original?.(...args) ?? Promise.resolve({ context: {} });
  });
  const states = { ...base.states };
  const entities = { ...base.entities };
  for (const [id, state] of Object.entries(extraStates)) {
    states[id] = { entity_id: id, state, attributes: {} };
  }
  for (const role of DOCK_ORDER) {
    const state = role in dock ? dock[role] : "off";
    if (state === null || state === undefined) continue;
    const id = DOCK_IDS[role];
    states[id] = { entity_id: id, state, attributes: { friendly_name: id } };
    entities[id] = {
      entity_id: id,
      platform: "roborock",
      device_id: "dev_robert_dock",
      translation_key: TRANSLATION_KEYS[role],
    };
  }
  return {
    ...base,
    states,
    entities,
    devices: {
      dev_robert: {
        id: "dev_robert",
        name: "Robert",
        identifiers: [["roborock", "duid_robert"]],
        via_device_id: null,
        config_entries: ["entry_1"],
      },
      dev_robert_dock: {
        id: "dev_robert_dock",
        name: "Robert Dock",
        identifiers: [["roborock", "duid_robert_dock"]],
        via_device_id: null,
        config_entries: ["entry_1"],
      },
    },
  };
}

/** Copy of `hass` where one dock switch changed its state (keeps the callService spy). */
export const withDockState = (hass: ControlsHass, role: DockRole, state: string): ControlsHass =>
  withEntityState(hass, DOCK_IDS[role], state);

/** Copy of `hass` without the state of one entity (the registry keeps it). */
export function withoutState(hass: ControlsHass, id: string): ControlsHass {
  const states = { ...hass.states };
  delete states[id];
  return { ...hass, states };
}

/** switch.turn_on / switch.turn_off calls as `[service, entity_id]` in call order. */
export const switchCalls = (hass: ControlsHass): Array<[string, string]> =>
  hass.callService.mock.calls
    .filter((c) => c[0] === "switch")
    .map((c) => [String(c[1]), (c[2] as { entity_id: string }).entity_id]);

/** German labels of the tiles (i18n dock_*). */
export const DOCK_LABELS: Record<DockRole, string> = {
  dock_mop_drying: "Mopp-Trocknung",
  dock_mop_washing: "Moppwäsche",
  dock_dust_emptying: "Staubentleerung",
  dock_child_lock: "Kindersicherung",
};

/** Lets pending promises and the card render (real timers). */
export async function flush(card: RoborockCard): Promise<void> {
  await settle(card);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await settle(card);
}

/** Mounts the card with dock switches and the mode helper (so the settings area exists). */
export async function mountDock(
  options: DockHassOptions = {},
  config: Record<string, unknown> = {},
) {
  const hass = hassForDock(options);
  const mounted = await mountCard(hass, { cleaning_mode_helper: HELPER_ID, ...config });
  await flush(mounted.card);
  return { ...mounted, hass };
}

export const dockSection = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, "section.dock")[0] as HTMLElement | undefined;

export const dockTileEls = (root: ParentNode): HTMLElement[] =>
  queryAllDeep(root, "section.dock button.dock-tile") as HTMLElement[];

/** The tile of a role, found by its visible label `.dock-label`. */
export const dockTile = (root: ParentNode, role: DockRole): HTMLElement | undefined =>
  dockTileEls(root).find((t) => textOf(t, ".dock-label") === DOCK_LABELS[role]);

/** Visible text of the first match of `selector` inside `root`, or null. */
export function textOf(root: ParentNode, selector: string): string | null {
  const el = queryAllDeep(root, selector)[0];
  return el ? deepText(el) : null;
}

/** The error message under a tile (inside the same `.dock-item`), or undefined. */
export const dockErrorOf = (tile: HTMLElement | undefined): HTMLElement | undefined =>
  tile?.closest(".dock-item")?.querySelector<HTMLElement>("p.dock-error") ?? undefined;

export const dockLive = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, "section.dock .dock-live")[0] as HTMLElement | undefined;

/** Text of the elements a node points to with the given ARIA id-list attribute (own root). */
export function referencedText(el: Element | undefined | null, attribute: string): string {
  const root = el?.getRootNode() as Document | ShadowRoot | undefined;
  return (el?.getAttribute(attribute) ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => root?.getElementById(id))
    .map((target) => (target ? deepText(target) : ""))
    .join(" ")
    .trim();
}
