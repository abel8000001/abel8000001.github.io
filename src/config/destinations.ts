export type Destination = {
  id: string;
  title: string;
  subtitle: string;
  url: string;
};

export const destinations: Destination[] = [
  {
    id: "thoughts",
    title: "Thoughts",
    subtitle: "Albums & Movies",
    url: "https://example.com/project1",
  },
  {
    id: "blog",
    title: "Blog",
    subtitle: "Blog",
    url: "https://example.com/project2",
  },
];
