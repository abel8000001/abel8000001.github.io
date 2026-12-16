import { siteProfile } from "../config/profile";

/**
 * Builds the "About This Mac"-inspired abelOS card.
 */
export function createAboutAppContent(): HTMLElement {
  const root = document.createElement("div");
  root.className = "about-app";

  const hero = document.createElement("div");
  hero.className = "about-app__hero";

  const emblem = document.createElement("div");
  emblem.className = "about-app__emblem";
  emblem.setAttribute("aria-hidden", "true");
  emblem.textContent = "★";

  const heading = document.createElement("h3");
  heading.className = "about-app__name";
  heading.textContent = siteProfile.osName;

  const version = document.createElement("p");
  version.className = "about-app__version";
  version.textContent = siteProfile.osVersion;

  const tagline = document.createElement("p");
  tagline.className = "about-app__tagline";
  tagline.textContent = siteProfile.tagline;

  hero.append(emblem, heading, version, tagline);

  const specsList = document.createElement("dl");
  specsList.className = "about-app__specs";

  for (const spec of siteProfile.specs) {
    const row = document.createElement("div");
    row.className = "about-app__spec-row";

    const dt = document.createElement("dt");
    dt.textContent = spec.label;

    const dd = document.createElement("dd");
    dd.textContent = spec.value;

    row.append(dt, dd);
    specsList.append(row);
  }

  root.append(hero, specsList);
  return root;
}

/**
 * Builds the Contact card with one-click email copy and external links.
 */
export function createContactAppContent(onCopy?: () => void): HTMLElement {
  const root = document.createElement("div");
  root.className = "contact-app";

  const header = document.createElement("div");
  header.className = "contact-app__header";

  const title = document.createElement("h3");
  title.className = "contact-app__title";
  title.textContent = "Contact";

  const note = document.createElement("p");
  note.className = "contact-app__note";
  note.textContent = siteProfile.contact.note;

  header.append(title, note);

  const emailBox = document.createElement("div");
  emailBox.className = "contact-app__email-box";

  const emailLink = document.createElement("a");
  emailLink.className = "contact-app__email";
  emailLink.href = `mailto:${siteProfile.contact.email}`;
  emailLink.textContent = siteProfile.contact.email;

  const copyBtn = createAquaPillButton("Copy", () => {
    onCopy?.();
    void copyText(siteProfile.contact.email).then((ok) => {
      copyBtn.textContent = ok ? "Copied!" : "Select";
      window.setTimeout(() => {
        copyBtn.textContent = "Copy";
      }, 1800);
    });
  });

  emailBox.append(emailLink, copyBtn);

  const linksList = document.createElement("div");
  linksList.className = "contact-app__links";

  for (const item of siteProfile.contact.links) {
    const anchor = document.createElement("a");
    anchor.className = "contact-app__link";
    anchor.href = item.url;
    anchor.target = "_blank";
    anchor.rel = "noreferrer";

    const label = document.createElement("span");
    label.className = "contact-app__link-label";
    label.textContent = item.label;

    const handle = document.createElement("span");
    handle.className = "contact-app__link-handle";
    handle.textContent = `${item.handle} ↗`;

    anchor.append(label, handle);
    linksList.append(anchor);
  }

  root.append(header, emailBox, linksList);
  return root;
}

function createAquaPillButton(label: string, onClick: () => void) {
  const button = document.createElement("button");
  button.className = "aqua-pill";
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

async function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) {
    return false;
  }

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
