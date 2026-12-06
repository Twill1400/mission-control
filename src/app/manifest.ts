import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Habla — Spanish conversation coach",
    short_name: "Habla",
    description: "Ten minutes a day of spoken conversation practice.",
    start_url: "/habla",
    scope: "/",
    display: "standalone",
    background_color: "#f6f5f1",
    theme_color: "#0f6f66",
    icons: [{ src: "/habla/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
    shortcuts: [
      { name: "Start lesson", short_name: "Start", url: "/habla?start=1", description: "Start today's conversation" },
      { name: "Practice my mistakes", short_name: "Review", url: "/habla/history" },
    ],
  };
}
