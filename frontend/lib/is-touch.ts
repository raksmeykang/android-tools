"use client";

/**
 * Touch gate shared by dialogs and update flows.
 * Centralises the `pointer: coarse` / touch-point check so no component
 * inlines raw `matchMedia` queries. Used to suppress programmatic focus
 * on touch (popping the on-screen keyboard) while keeping autofocus on
 * desktop.
 */
export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0) return true;
    if (typeof window.matchMedia === "function") {
      return window.matchMedia("(pointer: coarse)").matches;
    }
  } catch {
    return false;
  }
  return false;
}
