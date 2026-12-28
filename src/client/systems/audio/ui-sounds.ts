/** Gives every button in the interface a soft press sound. */

import { Sound, SoundEffect } from "../sound";

const PRESSABLE = "button, [role='button'], [role='tab'], select, summary";

/** Install once for the page. Returns a function that removes it. */
export function installUiSounds(root: Document = document): () => void {
  const onClick = (event: Event): void => {
    const target = event.target instanceof Element ? event.target : null;
    const control = target?.closest(PRESSABLE);
    if (control && !control.hasAttribute("disabled"))
      Sound.play(SoundEffect.UI_PRESS);
  };
  root.addEventListener("click", onClick, true);
  return () => root.removeEventListener("click", onClick, true);
}
