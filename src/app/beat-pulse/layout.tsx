import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";

const inter = Inter({ subsets: ["latin"], variable: "--font-bp-body" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-bp-display" });

export const metadata: Metadata = {
  title: "Beat Pulse — music visualizer",
  description: "Make an image pulse to a song's beat, with lyrics, and export an MP4.",
};

export default function BeatPulseLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${inter.variable} ${grotesk.variable} flex-1 bg-[#0E0F12] text-[#F3F1EC]`}
      style={{ fontFamily: "var(--font-bp-body), system-ui, sans-serif" }}
    >
      {children}
    </div>
  );
}
