import "./style.css";

import { destinations } from "./config/destinations";
import { SoundEngine } from "./lib/SoundEngine";
import { createHomeScene } from "./scene/HomeScene";
import { createAboutAppContent, createContactAppContent } from "./ui/apps";
import { BootScreen, preloadImage } from "./ui/BootScreen";
import { MenuBar } from "./ui/MenuBar";
import {
  WindowManager,
  type BrowserWindowRequest,
  type WindowRequest,
} from "./ui/WindowManager";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("App container not found");
}

const boot = new BootScreen();

const canvas = document.createElement("canvas");
canvas.className = "webgl";
app.appendChild(canvas);

const sound = new SoundEngine();

const windows = new WindowManager(
  app,
  undefined,
  (soundEvent) => {
    if (soundEvent === "open") {
      sound.playWindowOpen();
    } else if (soundEvent === "close") {
      sound.playWindowClose();
    } else {
      sound.playClick();
    }
  }
);

const destinationRequests = new Map<string, BrowserWindowRequest>(
  destinations.map((dest) => [
    dest.id,
    {
      kind: "browser",
      id: dest.id,
      title: dest.title,
      url: dest.url,
      subtitle: dest.subtitle,
    },
  ])
);

const aboutRequest: WindowRequest = {
  kind: "app",
  id: "about",
  title: "About abelOS",
  compact: true,
  renderContent: () => createAboutAppContent(),
};

const contactRequest: WindowRequest = {
  kind: "app",
  id: "contact",
  title: "Contact",
  compact: true,
  renderContent: () => createContactAppContent(() => sound.playClick()),
};

const openDestination = (id: string) => {
  const req = destinationRequests.get(id);
  if (req) {
    windows.open(req);
  }
};

let wallpaperProgress = 0;
let sceneProgress = 0;

const updateBootProgress = () => {
  boot.setProgress(0.08 + wallpaperProgress * 0.15 + sceneProgress * 0.77);
};

const wallpaperPromise = preloadImage(
  `${import.meta.env.BASE_URL}wallpaper.webp`
).finally(() => {
  wallpaperProgress = 1;
  updateBootProgress();
});

const [scene] = await Promise.all([
  createHomeScene(
    canvas,
    () => {
      windows.blurAll();
    },
    () => {
      sound.playClick();
    },
    (fraction) => {
      sceneProgress = fraction;
      updateBootProgress();
    }
  ),
  wallpaperPromise,
]);

const menuBar = new MenuBar({
  items: [
    {
      label: "Thoughts",
      onClick: () => openDestination("thoughts"),
    },
    {
      label: "Blog",
      onClick: () => openDestination("blog"),
    },
  ],
  systemMenu: [
    {
      kind: "item",
      label: "About abelOS...",
      onClick: () => windows.open(aboutRequest),
    },
    {
      kind: "item",
      label: "Contact",
      onClick: () => windows.open(contactRequest),
    },
    { kind: "divider" },
    {
      kind: "item",
      label: "Close All Windows",
      onClick: () => windows.closeAll(),
    },
  ],
  soundToggle: {
    isEnabled: () => sound.isEnabled(),
    onToggle: () => sound.toggle(),
  },
});

scene.start();

// Wait one frame so the scene and MenuBar paint cleanly behind the curtain
await new Promise<void>((resolve) => {
  window.requestAnimationFrame(() => resolve());
});
void boot.finish();

window.addEventListener("pagehide", () => {
  scene.dispose();
  windows.dispose();
  menuBar.destroy();
  sound.dispose();
});
