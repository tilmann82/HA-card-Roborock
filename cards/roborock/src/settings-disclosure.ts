import { readSettingsOpen, writeSettingsOpen } from "./settings-disclosure-store";

export interface SettingsDisclosureHost {
  requestUpdate(): void;
  readonly updateComplete: Promise<unknown>;
  /** The panel element of the settings area, if it is rendered. */
  settingsPanel(): HTMLElement | null;
}

/** What the view needs: the toggle state and whether the panel is taken out of the page (hidden). */
export interface SettingsDisclosureView {
  open: boolean;
  /** `hidden` is only set once the closing animation has run. */
  hidden: boolean;
}

const OPEN_MS = 200;
const CLOSE_MS = 180;

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Open state of the settings area (AC-128 to AC-133): restored from the storage when the card
 * knows its vacuum, written only on a user action, animated only on a user action.
 */
export class SettingsDisclosure {
  private open = false;
  private closing = false;
  private entityId: string | null = null;
  private running: Animation | null = null;

  constructor(private readonly host: SettingsDisclosureHost) {}

  /** Reads the remembered state when the vacuum changes (and for the first time); never writes. */
  sync(entityId: string): void {
    if (entityId === this.entityId) return;
    this.entityId = entityId;
    this.cancelRunning();
    this.closing = false;
    this.open = readSettingsOpen(entityId);
  }

  get view(): SettingsDisclosureView {
    return { open: this.open, hidden: !this.open && !this.closing };
  }

  toggle(): void {
    if (this.entityId === null) return;
    this.open = !this.open;
    writeSettingsOpen(this.entityId, this.open);
    this.cancelRunning();
    const panel = this.host.settingsPanel();
    const animated =
      panel !== null && typeof panel.animate === "function" && !prefersReducedMotion();
    // Only a panel with a layout box (visible on the page) can run a closing animation.
    this.closing = animated && !this.open && panel.scrollHeight > 0;
    this.host.requestUpdate();
    if (!animated) return;
    // The panel is visible (not hidden) after the render, so its height can be measured.
    void this.host.updateComplete.then(() => this.animate(this.open));
  }

  private animate(opening: boolean): void {
    const panel = this.host.settingsPanel();
    if (!panel || opening !== this.open || panel.scrollHeight === 0) {
      this.finishClosing();
      return;
    }
    const full = `${panel.scrollHeight}px`;
    const frames: Keyframe[] = opening
      ? [
          { blockSize: "0px", opacity: 0 },
          { blockSize: full, opacity: 1 },
        ]
      : [
          { blockSize: full, opacity: 1 },
          { blockSize: "0px", opacity: 0 },
        ];
    const animation = panel.animate(frames, {
      duration: opening ? OPEN_MS : CLOSE_MS,
      easing: opening ? "cubic-bezier(.2,.8,.2,1)" : "ease-in",
      fill: opening ? "none" : "forwards",
    });
    this.running = animation;
    // Canceling (a new toggle, a vacuum change) rejects `finished`; that is no error here.
    animation.finished.catch(() => undefined);
    animation.onfinish = () => {
      if (this.running !== animation) return;
      this.running = null;
      if (!this.finishClosing()) return;
      // Keep the end frame until the panel is hidden, then drop the animation.
      void this.host.updateComplete.then(() => animation.cancel());
    };
  }

  /** Ends the closing phase so the panel gets `hidden`; true when a re-render was requested. */
  private finishClosing(): boolean {
    if (!this.closing) return false;
    this.closing = false;
    this.host.requestUpdate();
    return true;
  }

  private cancelRunning(): void {
    this.running?.cancel();
    this.running = null;
  }
}
