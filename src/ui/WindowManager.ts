export type BrowserWindowRequest = {
  kind: "browser";
  id: string;
  title: string;
  url: string;
  subtitle?: string;
};

export type AppWindowRequest = {
  kind: "app";
  id: string;
  title: string;
  compact?: boolean;
  renderContent: () => HTMLElement;
};

export type WindowRequest = BrowserWindowRequest | AppWindowRequest;

export type WindowManagerSnapshot = {
  activeWindowId: string | null;
  activeTitle: string | null;
};

type ManagedWindow = {
  id: string;
  title: string;
  kind: WindowRequest["kind"];
  element: HTMLElement;
  zIndex: number;
  fallbackTimer?: number;
};

export type WindowSoundEvent = "open" | "close" | "click";

const assetUrl = (path: string) => `${import.meta.env.BASE_URL}${path}`;

export class WindowManager {
  private readonly layer: HTMLDivElement;
  private readonly windows = new Map<string, ManagedWindow>();
  private readonly onStateChange?: (snapshot: WindowManagerSnapshot) => void;
  private readonly onSound?: (event: WindowSoundEvent) => void;
  private activeWindowId: string | null = null;
  private topZIndex = 20;
  private windowOffset = 0;

  constructor(
    root: HTMLElement,
    onStateChange?: (snapshot: WindowManagerSnapshot) => void,
    onSound?: (event: WindowSoundEvent) => void
  ) {
    this.onStateChange = onStateChange;
    this.onSound = onSound;
    this.layer = document.createElement("div");
    this.layer.className = "os-layer";
    root.appendChild(this.layer);
  }

  open(request: WindowRequest) {
    const existing = this.windows.get(request.id);

    if (existing) {
      this.focus(request.id);
      return;
    }

    const element = document.createElement("section");
    element.className = "browser-window os-window--opening";
    element.setAttribute("aria-label", `${request.title} window`);

    if (request.kind === "app") {
      element.classList.add("browser-window--app");
      if (request.compact) {
        element.classList.add("browser-window--compact");
      }
      element.style.left = `${Math.min(30 + this.windowOffset, 44)}vw`;
      element.style.top = `${Math.min(14 + this.windowOffset, 26)}vh`;
    } else {
      element.style.left = `${Math.min(12 + this.windowOffset, 24)}vw`;
      element.style.top = `${Math.min(9 + this.windowOffset, 20)}vh`;
    }

    const chrome = document.createElement("header");
    chrome.className = "browser-window__chrome";

    const titlebar = document.createElement("div");
    titlebar.className = "browser-window__titlebar";

    const controls = document.createElement("div");
    controls.className = "browser-window__controls";

    const isCompact = request.kind === "app" && Boolean(request.compact);

    const close = createControlButton("close", "Close window", "button_red.webp");
    const restoreSize = createControlButton(
      "minimize",
      "Restore original size",
      "button_yellow.webp"
    );
    const zoom = isCompact
      ? null
      : createControlButton("zoom", "Zoom window", "button_green.webp");

    const title = document.createElement("h2");
    title.className = "browser-window__title";
    title.textContent = request.title;

    controls.append(close, restoreSize);
    if (zoom) {
      controls.append(zoom);
    }

    const rightSlot = document.createElement("div");
    rightSlot.className = "browser-window__titlebar-right";

    if (request.kind === "browser") {
      const newTab = document.createElement("a");
      newTab.className = "browser-window__tab-add";
      newTab.href = request.url;
      newTab.target = "_blank";
      newTab.rel = "noreferrer";
      newTab.title = "Open in new tab";
      newTab.setAttribute("aria-label", "Open in new tab");
      newTab.textContent = "↗";
      rightSlot.append(newTab);
    }

    titlebar.append(controls, title, rightSlot);
    chrome.append(titlebar);

    const managed: ManagedWindow = {
      id: request.id,
      title: request.title,
      kind: request.kind,
      element,
      zIndex: this.topZIndex,
    };

    if (request.kind === "browser") {
      const { toolbar, body, scheduleFallback } = this.buildBrowserContent(
        request,
        managed
      );
      chrome.append(toolbar);
      element.append(chrome, body);
      scheduleFallback();
    } else {
      const appBody = document.createElement("div");
      appBody.className = "os-window__app-body";
      appBody.append(request.renderContent());
      element.append(chrome, appBody);
    }

    this.layer.append(element);
    this.windows.set(request.id, managed);
    this.windowOffset = (this.windowOffset + 3) % 12;

    this.makeDraggable(element, chrome, () => this.focus(request.id));
    this.focus(request.id);
    this.onSound?.("open");

    window.setTimeout(() => {
      element.classList.remove("os-window--opening");
    }, 240);

    close.addEventListener("click", () => this.close(request.id));
    restoreSize.addEventListener("click", () => {
      element.classList.remove("browser-window--zoomed");
      element.style.width = "";
      element.style.height = "";
      this.focus(request.id);
      this.onSound?.("click");
    });
    if (zoom) {
      zoom.addEventListener("click", () => {
        element.classList.toggle("browser-window--zoomed");
        this.focus(request.id);
        this.onSound?.("click");
      });
    }

    element.addEventListener("pointerdown", () => this.focus(request.id));
  }

  close(id: string) {
    const win = this.windows.get(id);
    if (!win) {
      return;
    }

    if (win.fallbackTimer !== undefined) {
      window.clearTimeout(win.fallbackTimer);
    }

    this.windows.delete(id);

    if (this.activeWindowId === id) {
      this.activeWindowId = this.findTopmostId();
      if (this.activeWindowId) {
        const next = this.windows.get(this.activeWindowId);
        next?.element.classList.add("os-window--active");
      }
    }

    this.onSound?.("close");
    this.emitState();

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reducedMotion) {
      win.element.remove();
      return;
    }

    win.element.classList.add("os-window--closing");
    win.element.style.pointerEvents = "none";
    window.setTimeout(() => {
      win.element.remove();
    }, 160);
  }

  closeAll() {
    for (const win of this.windows.values()) {
      if (win.fallbackTimer !== undefined) {
        window.clearTimeout(win.fallbackTimer);
      }
      win.element.remove();
    }

    this.windows.clear();
    this.activeWindowId = null;
    this.emitState();
  }

  blurAll() {
    if (this.activeWindowId === null) {
      return;
    }

    for (const win of this.windows.values()) {
      win.element.classList.remove("os-window--active");
    }

    this.activeWindowId = null;
    this.emitState();
  }

  dispose() {
    this.closeAll();
    this.layer.remove();
  }

  private focus(id: string) {
    const target = this.windows.get(id);
    if (!target) {
      return;
    }

    this.topZIndex += 1;
    target.zIndex = this.topZIndex;
    target.element.style.zIndex = `${this.topZIndex}`;

    for (const [winId, win] of this.windows) {
      win.element.classList.toggle("os-window--active", winId === id);
    }

    this.activeWindowId = id;
    this.emitState();
  }

  private findTopmostId(): string | null {
    let bestId: string | null = null;
    let bestZ = -1;

    for (const [id, win] of this.windows) {
      if (win.zIndex > bestZ) {
        bestZ = win.zIndex;
        bestId = id;
      }
    }

    return bestId;
  }

  private emitState() {
    if (!this.onStateChange) {
      return;
    }

    const activeWin = this.activeWindowId
      ? this.windows.get(this.activeWindowId)
      : undefined;

    this.onStateChange({
      activeWindowId: this.activeWindowId,
      activeTitle: activeWin ? activeWin.title : null,
    });
  }

  private buildBrowserContent(
    request: BrowserWindowRequest,
    managed: ManagedWindow
  ) {
    const toolbar = document.createElement("div");
    toolbar.className = "browser-window__toolbar";

    const back = createToolbarButton("Back", "‹");
    const forward = createToolbarButton("Forward", "›");
    const textSmall = createToolbarButton("Decrease text size", "A");
    textSmall.classList.add("safari-button--small-text");
    const textLarge = createToolbarButton("Increase text size", "A");
    textLarge.classList.add("safari-button--large-text");
    const add = createToolbarButton("Add bookmark", "+");
    add.classList.add("safari-button--add");

    const addressBar = document.createElement("div");
    addressBar.className = "browser-window__address";

    const addressLink = document.createElement("a");
    addressLink.className = "browser-window__address-link";
    addressLink.href = request.url;
    addressLink.target = "_blank";
    addressLink.rel = "noreferrer";
    addressLink.title = `Open ${request.url} in a new tab`;

    const pageIcon = document.createElement("span");
    pageIcon.className = "browser-window__page-icon";

    const addressText = document.createElement("span");
    addressText.className = "browser-window__address-text";
    addressText.textContent = request.url;

    const rss = document.createElement("span");
    rss.className = "browser-window__rss";
    rss.textContent = "RSS";

    addressLink.append(pageIcon, addressText, rss);

    const reload = document.createElement("button");
    reload.className = "browser-window__reload";
    reload.type = "button";
    reload.title = "Reload page";
    reload.setAttribute("aria-label", "Reload page");
    reload.textContent = "↻";

    addressBar.append(addressLink, reload);

    const search = document.createElement("div");
    search.className = "browser-window__search";
    search.textContent = request.subtitle ?? request.title;

    const searchGo = document.createElement("span");
    searchGo.className = "browser-window__search-go";
    searchGo.textContent = "›";
    search.append(searchGo);

    const external = document.createElement("a");
    external.className = "safari-button browser-window__external";
    external.href = request.url;
    external.target = "_blank";
    external.rel = "noreferrer";
    external.title = "Open in a new tab";
    external.setAttribute("aria-label", "Open in a new tab");
    external.textContent = "↗";

    toolbar.append(
      back,
      forward,
      textSmall,
      textLarge,
      add,
      addressBar,
      search,
      external
    );

    const body = document.createElement("div");
    body.className = "browser-window__body";

    const iframe = document.createElement("iframe");
    iframe.className = "browser-window__frame";
    iframe.title = request.title;
    iframe.referrerPolicy = "no-referrer";
    iframe.loading = "eager";
    iframe.src = request.url;
    iframe.addEventListener("load", () => {
      iframe.dataset.loaded = "true";
    });

    const fallback = document.createElement("div");
    fallback.className = "browser-window__fallback";
    fallback.hidden = true;

    const fallbackText = document.createElement("p");
    fallbackText.textContent =
      "External site may block embedded windows.";

    const fallbackLink = document.createElement("a");
    fallbackLink.href = request.url;
    fallbackLink.target = "_blank";
    fallbackLink.rel = "noreferrer";
    fallbackLink.textContent = "Open in new tab ↗";

    fallback.append(fallbackText, fallbackLink);
    body.append(iframe, fallback);

    const scheduleFallback = () => {
      if (managed.fallbackTimer !== undefined) {
        window.clearTimeout(managed.fallbackTimer);
      }
      managed.fallbackTimer = window.setTimeout(() => {
        if (iframe.dataset.loaded !== "true") {
          fallback.hidden = false;
        }
      }, 3500);
    };

    reload.addEventListener("click", (event) => {
      event.stopPropagation();
      iframe.dataset.loaded = "false";
      fallback.hidden = true;
      iframe.src = request.url;
      scheduleFallback();
      this.onSound?.("click");
    });

    return { toolbar, body, scheduleFallback };
  }

  private makeDraggable(
    element: HTMLElement,
    handle: HTMLElement,
    onFocus: () => void
  ) {
    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let initialX = 0;
    let initialY = 0;

    handle.addEventListener("pointerdown", (event) => {
      if (window.innerWidth <= 720) {
        return;
      }

      if ((event.target as HTMLElement).closest("button, a")) {
        return;
      }

      if (element.classList.contains("browser-window--zoomed")) {
        return;
      }

      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      initialX = element.offsetLeft;
      initialY = element.offsetTop;
      handle.setPointerCapture(pointerId);
      onFocus();
    });

    handle.addEventListener("pointermove", (event) => {
      if (pointerId !== event.pointerId) {
        return;
      }

      const maxX = window.innerWidth - element.offsetWidth;
      const maxY = window.innerHeight - element.offsetHeight;
      const nextX = initialX + event.clientX - startX;
      const nextY = initialY + event.clientY - startY;

      element.style.left = `${Math.max(8, Math.min(nextX, Math.max(8, maxX - 8)))}px`;
      element.style.top = `${Math.max(28, Math.min(nextY, Math.max(28, maxY - 8)))}px`;
    });

    const stopDrag = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) {
        return;
      }

      if (handle.hasPointerCapture(pointerId)) {
        handle.releasePointerCapture(pointerId);
      }
      pointerId = null;
    };

    handle.addEventListener("pointerup", stopDrag);
    handle.addEventListener("pointercancel", stopDrag);
  }
}

function createToolbarButton(label: string, text: string) {
  const button = document.createElement("button");
  button.className = "safari-button";
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.textContent = text;

  return button;
}

function createControlButton(
  variant: string,
  label: string,
  assetPath: string
) {
  const button = document.createElement("button");
  button.className = `browser-window__control browser-window__control--${variant}`;
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);

  const colorImg = document.createElement("img");
  colorImg.className = "browser-window__control-img--color";
  colorImg.src = assetUrl(assetPath);
  colorImg.alt = "";
  colorImg.draggable = false;

  const greyImg = document.createElement("img");
  greyImg.className = "browser-window__control-img--grey";
  greyImg.src = assetUrl("button_grey.webp");
  greyImg.alt = "";
  greyImg.draggable = false;

  button.append(colorImg, greyImg);

  return button;
}
