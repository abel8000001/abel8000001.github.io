import "./menuBar.css";

export type MenuItem = {
  label: string;
  onClick: () => void;
};

export type MenuDropdownEntry =
  | { kind: "item"; label: string; onClick: () => void }
  | { kind: "divider" };

export type MenuSoundToggle = {
  isEnabled: () => boolean;
  onToggle: () => boolean;
};

export type MenuBarConfig = {
  items?: MenuItem[];
  systemMenu: MenuDropdownEntry[];
  soundToggle?: MenuSoundToggle;
};

export class MenuBar {
  private readonly root: HTMLDivElement;
  private readonly clockInterval: number;
  private readonly starButton: HTMLButtonElement;
  private readonly dropdown: HTMLDivElement;
  private readonly handleDocumentPointerDown: (event: PointerEvent) => void;
  private readonly handleDocumentKeyDown: (event: KeyboardEvent) => void;
  private isMenuOpen = false;

  constructor(config: MenuBarConfig) {
    this.root = document.createElement("div");
    this.root.className = "menu-bar";

    const left = document.createElement("div");
    left.className = "menu-bar-left";

    const starWrap = document.createElement("div");
    starWrap.className = "menu-bar-system";

    this.starButton = document.createElement("button");
    this.starButton.className = "menu-bar-apple";
    this.starButton.type = "button";
    this.starButton.title = "abelOS Menu";
    this.starButton.setAttribute("aria-label", "abelOS Menu");
    this.starButton.setAttribute("aria-haspopup", "menu");
    this.starButton.setAttribute("aria-expanded", "false");
    this.starButton.textContent = "★";

    this.dropdown = document.createElement("div");
    this.dropdown.className = "menu-bar-dropdown";
    this.dropdown.setAttribute("role", "menu");
    this.dropdown.hidden = true;

    for (const entry of config.systemMenu) {
      if (entry.kind === "divider") {
        const divider = document.createElement("div");
        divider.className = "menu-bar-dropdown__divider";
        divider.setAttribute("role", "separator");
        this.dropdown.append(divider);
        continue;
      }

      const menuBtn = document.createElement("button");
      menuBtn.className = "menu-bar-dropdown__item";
      menuBtn.type = "button";
      menuBtn.setAttribute("role", "menuitem");
      menuBtn.textContent = entry.label;
      menuBtn.addEventListener("click", () => {
        this.setMenuOpen(false);
        entry.onClick();
      });
      this.dropdown.append(menuBtn);
    }

    this.starButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.starButton.classList.add("menu-bar-apple--discovered");
      this.setMenuOpen(!this.isMenuOpen);
    });

    starWrap.append(this.starButton, this.dropdown);

    const brandLabel = document.createElement("span");
    brandLabel.className = "menu-bar-active-app";
    brandLabel.textContent = "abelOS";

    left.append(starWrap, brandLabel);

    for (const item of config.items ?? []) {
      const button = document.createElement("button");
      button.className = "menu-bar-item";
      button.type = "button";
      button.textContent = item.label;
      button.addEventListener("click", item.onClick);
      left.appendChild(button);
    }

    const right = document.createElement("div");
    right.className = "menu-bar-right";

    if (config.soundToggle) {
      const toggleConfig = config.soundToggle;
      const soundBtn = document.createElement("button");
      soundBtn.className = "menu-bar-sound";
      soundBtn.type = "button";
      soundBtn.title = "Toggle interface sounds";
      soundBtn.setAttribute("aria-label", "Toggle subtle interface sounds");

      const syncSoundIcon = (enabled: boolean) => {
        soundBtn.setAttribute("aria-pressed", enabled ? "true" : "false");
        soundBtn.replaceChildren(createSpeakerSvg(enabled));
      };

      syncSoundIcon(toggleConfig.isEnabled());
      soundBtn.addEventListener("click", () => {
        const next = toggleConfig.onToggle();
        syncSoundIcon(next);
      });

      right.appendChild(soundBtn);
    }

    const clock = document.createElement("span");
    clock.className = "menu-bar-clock";

    const updateClock = () => {
      const now = new Date();
      clock.textContent = now.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    };

    updateClock();
    this.clockInterval = window.setInterval(updateClock, 1000);

    right.appendChild(clock);

    this.root.appendChild(left);
    this.root.appendChild(right);
    document.body.appendChild(this.root);

    this.handleDocumentPointerDown = (event: PointerEvent) => {
      if (!this.isMenuOpen) {
        return;
      }
      if (!starWrap.contains(event.target as Node)) {
        this.setMenuOpen(false);
      }
    };

    this.handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && this.isMenuOpen) {
        this.setMenuOpen(false);
        this.starButton.focus();
      }
    };

    document.addEventListener("pointerdown", this.handleDocumentPointerDown);
    document.addEventListener("keydown", this.handleDocumentKeyDown);
  }

  destroy() {
    window.clearInterval(this.clockInterval);
    document.removeEventListener("pointerdown", this.handleDocumentPointerDown);
    document.removeEventListener("keydown", this.handleDocumentKeyDown);
    this.root.remove();
  }

  private setMenuOpen(open: boolean) {
    this.isMenuOpen = open;
    this.dropdown.hidden = !open;
    this.starButton.setAttribute("aria-expanded", open ? "true" : "false");
    this.starButton.classList.toggle("menu-bar-apple--open", open);
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

function createSpeakerSvg(enabled: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 18 18");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");

  const cone = document.createElementNS(SVG_NS, "path");
  cone.setAttribute("d", "M3 7.2h2.6L9.4 4.2v9.6L5.6 10.8H3V7.2Z");
  cone.setAttribute("fill", "currentColor");
  svg.append(cone);

  if (enabled) {
    const wave1 = document.createElementNS(SVG_NS, "path");
    wave1.setAttribute("d", "M11.6 6.7a3.2 3.2 0 0 1 0 4.6");
    wave1.setAttribute("stroke", "currentColor");
    wave1.setAttribute("stroke-width", "1.4");
    wave1.setAttribute("stroke-linecap", "round");

    const wave2 = document.createElementNS(SVG_NS, "path");
    wave2.setAttribute("d", "M13.6 4.9a5.8 5.8 0 0 1 0 8.2");
    wave2.setAttribute("stroke", "currentColor");
    wave2.setAttribute("stroke-width", "1.4");
    wave2.setAttribute("stroke-linecap", "round");
    svg.append(wave1, wave2);
  } else {
    const mute = document.createElementNS(SVG_NS, "path");
    mute.setAttribute("d", "M11.8 6.8l3.4 4.4M15.2 6.8l-3.4 4.4");
    mute.setAttribute("stroke", "currentColor");
    mute.setAttribute("stroke-width", "1.4");
    mute.setAttribute("stroke-linecap", "round");
    svg.append(mute);
  }

  return svg;
}
