/** True on phones and tablets, where a finger is the main way to point. */
export const TOUCH_QUERY = "(hover: none) and (pointer: coarse)";

/** `touch.css` uses the same query, so layout and behavior always agree. */
export function isTouchDevice(): boolean {
  return (
    typeof matchMedia === "function" &&
    matchMedia(TOUCH_QUERY)?.matches === true
  );
}
