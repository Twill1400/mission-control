import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./beat-pulse.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-bp-body" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-bp-display" });

export const metadata: Metadata = {
  title: "Beat Pulse — music visualizer",
  description: "Make an image pulse to a song's beat, with lyrics, and export an MP4.",
};

export default function BeatPulseLayout({ children }: { children: React.ReactNode }) {
  return (
    // Space Grotesk stays loaded: the lyric captions drawn on the video use it.
    <div className={`${inter.variable} ${grotesk.variable} flex flex-1 flex-col bg-[#0d0e10]`}>{children}</div>
  );
}
