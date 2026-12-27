import type { RoborockCard } from "./roborock-card";
import type { Hass } from "./types";

/** All elements matching `selector` in `root`, descending into open shadow roots. */
export function queryAllDeep(root: ParentNode, selector: string): Element[] {
  const found = [...root.querySelectorAll(selector)];
  for (const el of root.querySelectorAll("*")) {
    if (el.shadowRoot) found.push(...queryAllDeep(el.shadowRoot, selector));
  }
  return found;
}

/** Visible text of `root` including shadow roots; ignores style and script content. */
export function deepText(root: ParentNode): string {
  const parts: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      parts.push(node.textContent ?? "");
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 11) return;
    const el = node as Element;
    if (el.localName === "style" || el.localName === "script") return;
    if (el.shadowRoot) walk(el.shadowRoot);
    for (const child of node.childNodes) walk(child);
  };
  walk(root as Node);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** Elements with an explicit ARIA role (buttons also match their implicit role). */
export function byRole(root: ParentNode, role: string): Element[] {
  const selector = role === "button" ? `[role="button"], button` : `[role="${role}"]`;
  return queryAllDeep(root, selector);
}

/** Alerts that currently carry text; the always-present empty live region is ignored. */
export function filledAlerts(root: ParentNode): Element[] {
  return byRole(root, "alert").filter((a) => deepText(a) !== "");
}

/**
 * Text of all start messages at the one start button (AC-192): the live regions (alert and status)
 * in `.controls`; the visually hidden "sending" announcement is not a message.
 */
export function startMessages(root: ParentNode): string {
  const regions = queryAllDeep(root, '.controls [role="alert"], .controls [role="status"]');
  return regions
    .map((region) => {
      const copy = region.cloneNode(true) as Element;
      for (const hidden of copy.querySelectorAll(".visually-hidden")) hidden.remove();
      return deepText(copy);
    })
    .filter((text) => text !== "")
    .join(" ");
}

/** The elements that the start button points to with `aria-describedby`, in that order. */
export function describedBy(button: Element | undefined): Element[] {
  const ids = (button?.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter((id) => id !== "");
  const root = button?.getRootNode() as ParentNode | undefined;
  return ids
    .map((id) => root?.querySelector(`[id="${id}"]`))
    .filter((el): el is Element => el !== null && el !== undefined);
}

/**
 * The one start button of the card (v0.4.0, AC-182, AC-183): the primary button in `.controls`.
 * Its text changes with the selection ("Alle Räume reinigen", "Ausgewählte Räume reinigen (n)",
 * "Fortsetzen"), so tests find it by position, not by name.
 */
export function startButton(root: ParentNode): HTMLElement | undefined {
  return queryAllDeep(root, ".controls button.primary")[0] as HTMLElement | undefined;
}

/** Waits until the card and all nested Lit elements finished rendering. */
export async function settle(card: RoborockCard): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await card.updateComplete;
    const nested = queryAllDeep(card.shadowRoot ?? card, "*") as Array<
      Element & { updateComplete?: Promise<unknown> }
    >;
    await Promise.all(nested.map((el) => el.updateComplete));
    await Promise.resolve();
  }
}

/**
 * Accessible name of a group: the text of the elements named by `aria-labelledby` (looked up in the
 * element's own root), else `aria-label`, else "". Segmented choices are labelled by their visible
 * caption (AC-203).
 */
export function groupName(el: Element): string {
  const ids = (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
  const root = el.getRootNode() as Document | ShadowRoot;
  const named = ids
    .map((id) => root.getElementById(id))
    .filter((target): target is HTMLElement => target !== null)
    .map((target) => deepText(target))
    .join(" ");
  return named || (el.getAttribute("aria-label") ?? "");
}

/**
 * Opens the collapsed settings area (AC-128, AC-130, AC-217) like a user: presses the toggle button
 * `.rooms-settings-toggle` (rendered by the card below the room area, not inside `.rooms`) when it
 * reports aria-expanded="false". Does nothing when it is already open. Fails loudly when the toggle
 * does not exist.
 */
export async function openSettings(card: RoborockCard): Promise<void> {
  const root = card.shadowRoot ?? card;
  const toggle = queryAllDeep(root, ".rooms-settings-toggle")[0] as HTMLElement | undefined;
  if (!toggle) throw new Error("test: settings toggle not found");
  if (toggle.getAttribute("aria-expanded") === "true") return;
  toggle.click();
  await settle(card);
}

export interface Mounted {
  card: RoborockCard;
  root: ParentNode;
  update(hass: Hass | undefined): Promise<void>;
}

/** Creates the card, sets config and optional hass, attaches it to the document and renders. */
export async function mountCard(
  hass: Hass | undefined,
  config: Record<string, unknown> = {},
): Promise<Mounted> {
  const card = document.createElement("roborock-card") as RoborockCard;
  card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert", ...config });
  if (hass) card.hass = hass;
  document.body.append(card);
  await settle(card);
  const root = card.shadowRoot ?? card;
  return {
    card,
    root,
    update: async (next) => {
      card.hass = next;
      await settle(card);
    },
  };
}
