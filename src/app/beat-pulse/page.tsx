"use client";
import dynamic from "next/dynamic";

// The studio uses the canvas, Web Audio and saved settings from this browser,
// so it renders only on the client.
const Studio = dynamic(() => import("./_components/Studio"), {
  ssr: false,
  loading: () => <p className="m-0 flex min-h-dvh items-center justify-center text-[12px] text-[#6c7079]">Loading Beat Pulse…</p>,
});

export default function BeatPulsePage() {
  return <Studio />;
}
