import type { Metadata } from "next";
import { fontVariables } from "./fonts";
import "./beat-pulse.css";

export const metadata: Metadata = {
  title: "T3 — music visualizer",
  keywords: ["music visualizer", "Beat Pulse"], // the old name; Mac launchers built before the change look for it
  description: "Make an image pulse to a song's beat, with lyrics, and export an MP4.",
};

export default function BeatPulseLayout({ children }: { children: React.ReactNode }) {
  return (
    // The font variables are read by the lyric captions drawn on the video (see lib/beat-pulse/lyric-style.ts).
    <div id="beat-pulse-root" className={`${fontVariables} flex flex-1 flex-col bg-[#0d0e10]`}>
      {children}
    </div>
  );
}
