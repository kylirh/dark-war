/** Critical health warning lifecycle with no visible health overlay. */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Player } from "../../engine/types";
import { UI } from "./ui";

function setup() {
  const announce = vi.fn();
  let text = "";
  const warning = {
    style: { cssText: "" },
    remove: vi.fn(),
    setAttribute: vi.fn(),
    get textContent(): string {
      return text;
    },
    set textContent(value: string) {
      text = value;
      announce(value);
    },
  };
  const insertAdjacentElement = vi.fn();
  vi.stubGlobal("document", {
    createElement: () => warning,
    getElementById: (id: string) =>
      id === "alert-overlay"
        ? { insertAdjacentElement }
        : { hidden: true, style: { setProperty: vi.fn() } },
  });
  const ui = new UI();
  function update(hp: number, hpMax = 100): void {
    ui.updateStats({ hp, hpMax, score: 0, resting: false } as Player);
  }
  return { warning, update, ui, announce, insertAdjacentElement };
}

describe("critical health warning", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("announces a critical interval once even with hidden health", () => {
    const { warning, update, announce, insertAdjacentElement } = setup();
    expect(insertAdjacentElement).toHaveBeenCalledWith("beforebegin", warning);
    expect(warning.setAttribute).toHaveBeenCalledWith("role", "status");
    expect(warning.style.cssText).toContain("pointer-events:none");
    update(26);
    expect(announce).not.toHaveBeenCalled();
    update(25);
    update(24);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(warning.textContent).toBe("⚠ Critical health");
    update(26);
    expect(warning.textContent).toBe("");
  });
  it("clears on death, reset and disposal and handles changed maximum health", () => {
    const { warning, update, ui } = setup();
    update(5, 20);
    expect(warning.textContent).toContain("Critical");
    update(0, 20);
    update(20, 20);
    expect(warning.textContent).toBe("");
    update(1, 0);
    expect(warning.textContent).toBe("");
    update(1);
    ui.clearAlerts();
    expect(warning.textContent).toBe("");
    update(1);
    ui.dispose();
    expect(warning.remove).toHaveBeenCalledOnce();
  });
});
