export type ContactLink = {
  label: string;
  handle: string;
  url: string;
};

export type SiteProfile = {
  osName: string;
  osVersion: string;
  tagline: string;
  copyright: string;
  contact: {
    email: string;
    note: string;
    links: ContactLink[];
  };
};

// Customize your abelOS identity, bio tagline, and contact links here.
export const siteProfile: SiteProfile = {
  osName: "abelOS",
  osVersion: "Version 2.4",
  tagline: "Personal space in orbit.",
  copyright: "© 2026",
  contact: {
    email: "abel22561@gmail.com",
    note: "Talk to me.",
    links: [
      {
        label: "GitHub",
        handle: "@abel8000001",
        url: "https://github.com/abel8000001",
      },
      {
        label: "Instagram",
        handle: "@abel8000000",
        url: "https://instagram.com/abel8000000",
      },
    ],
  },
};
