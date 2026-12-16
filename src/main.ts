import "./style.css";

import { destinations } from "./config/destinations";
import { SoundEngine } from "./lib/SoundEngine";
import { createHomeScene } from "./scene/HomeScene";
import { createAboutAppContent, createContactAppContent } from "./ui/apps";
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

const scene = await createHomeScene(
  canvas,
  () => {
    windows.blurAll();
  },
  () => {
    sound.playClick();
  }
);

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

window.addEventListener("pagehide", () => {
  scene.dispose();
  windows.dispose();
  menuBar.destroy();
  sound.dispose();
});
