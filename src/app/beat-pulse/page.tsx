"use client";
import dynamic from "next/dynamic";

// The studio uses the canvas, Web Audio and saved settings from this browser,
// so it renders only on the client.
const Studio = dynamic(() => import("./_components/Studio"), {
  ssr: false,
  loading: () => <p className="px-6 py-16 text-[#A3A7B0]">Loading Beat Pulse…</p>,
});

export default function BeatPulsePage() {
  return <Studio />;
}
