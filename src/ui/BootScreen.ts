/**
 * Controls the first-paint Mac-style boot screen overlay while assets load.
 */
export class BootScreen {
  private readonly root: HTMLElement | null;
  private readonly fill: HTMLElement | null;
  private readonly createdAt: number;
  private progress = 0.08;
  private finished = false;

  constructor() {
    this.root = document.getElementById("boot-screen");
    this.fill = document.getElementById("boot-progress-fill");
    this.createdAt = performance.now();
  }

  setProgress(fraction: number) {
    if (this.finished) {
      return;
    }

    const clamped = Math.max(0.08, Math.min(1, fraction));
    if (clamped <= this.progress) {
      return;
    }

    this.progress = clamped;
    const pct = Math.round(this.progress * 100);

    if (this.fill) {
      this.fill.style.width = `${pct}%`;
    }
    if (this.root) {
      this.root.setAttribute("aria-valuenow", `${pct}`);
    }
  }

  async finish() {
    if (this.finished) {
      return;
    }

    this.setProgress(1);
    this.finished = true;

    const root = this.root;
    if (!root) {
      return;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (!reducedMotion) {
      const elapsed = performance.now() - this.createdAt;
      const delayMs = Math.max(360, 650 - elapsed);
      await wait(delayMs);
      await nextFrame();
    }

    root.classList.add("boot-screen--hidden");

    if (reducedMotion) {
      root.remove();
      return;
    }

    await new Promise<void>((resolve) => {
      let done = false;
      let timeoutId = 0;

      const cleanup = () => {
        if (done) {
          return;
        }
        done = true;
        window.clearTimeout(timeoutId);
        root.removeEventListener("transitionend", onTransitionEnd);
        root.remove();
        resolve();
      };

      const onTransitionEnd = (event: TransitionEvent) => {
        if (event.target !== root || event.propertyName !== "opacity") {
          return;
        }
        cleanup();
      };

      root.addEventListener("transitionend", onTransitionEnd);
      timeoutId = window.setTimeout(cleanup, 950);
    });
  }
}

/**
 * Preloads and decodes an image asset without ever rejecting so boot cannot hang.
 */
export function preloadImage(url: string): Promise<void> {
  return new Promise<void>((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (typeof img.decode === "function") {
        void img.decode().catch(() => undefined).finally(resolve);
      } else {
        resolve();
      }
    };
    img.onerror = (error) => {
      console.error(`[preload] failed: ${url}`, error);
      resolve();
    };
    img.src = url;
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}
