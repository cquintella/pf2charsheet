/**
 * Decides which user interactions a locked character sheet must swallow.
 *
 * The policy is deny-by-default: every click and every edit inside the sheet is
 * blocked unless the target sits inside an element marked `data-lock-exempt`
 * (tabs, check rolls, exports, read-only detail openers) or inside a modal
 * dialog (which can only have been opened through an exempt control).
 * Forgetting to mark a read-only control merely disables it while locked;
 * forgetting a mutating control can never let an edit through.
 */
export class SheetLockPolicy {
  static readonly EXEMPT_SELECTOR: string = '[data-lock-exempt], [aria-modal="true"]';

  private static readonly FIELD_SELECTOR: string = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

  /** Keys that only move the caret, change focus or copy, never the value. */
  private static readonly SAFE_FIELD_KEYS: ReadonlySet<string> = new Set([
    'Tab', 'Escape', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock',
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown',
  ]);

  /** Keys that step a number input or move a select to another option. */
  private static readonly VALUE_STEP_KEYS: ReadonlySet<string> = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

  /** Ctrl/Cmd shortcuts that edit a field; others (copy, app shortcuts) pass through. */
  private static readonly EDITING_SHORTCUT_KEYS: ReadonlySet<string> = new Set(['x', 'v', 'z', 'y', 'backspace', 'delete']);

  constructor(private readonly container: HTMLElement) {}

  /** True when a click (or a keyboard-synthesized click) must be cancelled. */
  blocksClick(target: EventTarget | null): boolean {
    return this.isGuarded(target);
  }

  /** True when a mousedown must be cancelled: it would open a select or step a number/range input. */
  blocksPointerDown(target: EventTarget | null): boolean {
    if (!this.isGuarded(target)) return false;
    const element: Element = target as Element;
    if (element instanceof HTMLSelectElement) return true;
    return element instanceof HTMLInputElement && ['number', 'range', 'color', 'date', 'time'].includes(element.type);
  }

  /** True when a keydown on a form field could change its value or submit it. */
  blocksKey(target: EventTarget | null, key: string, withShortcutModifier: boolean): boolean {
    if (!this.isGuarded(target) || !this.isField(target as Element)) return false;
    if (withShortcutModifier) return SheetLockPolicy.EDITING_SHORTCUT_KEYS.has(key.toLowerCase());
    if (target instanceof HTMLSelectElement) return key !== 'Tab' && key !== 'Escape' && key !== 'Shift';
    if (target instanceof HTMLInputElement && target.type === 'number' && SheetLockPolicy.VALUE_STEP_KEYS.has(key)) return true;
    return !SheetLockPolicy.SAFE_FIELD_KEYS.has(key);
  }

  /** True when a native `beforeinput` (typing, paste, drop, undo, autocorrect) must be cancelled. */
  blocksInput(target: EventTarget | null): boolean {
    return this.isGuarded(target);
  }

  /**
   * Portal children bubble React events through the sheet even though they live
   * elsewhere in the DOM, so only real descendants of the container are guarded.
   */
  private isGuarded(target: EventTarget | null): boolean {
    if (!(target instanceof Element) || !this.container.contains(target)) return false;
    return target.closest(SheetLockPolicy.EXEMPT_SELECTOR) === null;
  }

  private isField(element: Element): boolean {
    return element.matches(SheetLockPolicy.FIELD_SELECTOR);
  }
}
