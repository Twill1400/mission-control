import Image from "next/image";
import Link from "next/link";
import t3Logo from "./beat-pulse/logo.png";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Mission Control</h1>
      <Link
        href="/habla"
        className="rounded-2xl border border-border bg-surface p-6 transition hover:border-accent"
      >
        <div className="text-lg font-medium">Habla — Spanish conversation coach</div>
        <p className="mt-1 text-muted">Daily spoken practice with corrections and review.</p>
      </Link>
      <Link
        href="/beat-pulse"
        className="rounded-2xl border border-border bg-surface p-6 transition hover:border-accent"
      >
        <div className="flex items-center gap-2.5 text-lg font-medium">
          <Image src={t3Logo} alt="" width={28} height={28} />
          T3 — music visualizer
        </div>
        <p className="mt-1 text-muted">Make an image pulse to a song, add lyrics automatically, export an MP4.</p>
      </Link>
    </main>
  );
}
