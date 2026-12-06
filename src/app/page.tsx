import Link from "next/link";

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
        <div className="text-lg font-medium">Beat Pulse — music visualizer</div>
        <p className="mt-1 text-muted">Make an image pulse to a song, add lyrics automatically, export an MP4.</p>
      </Link>
    </main>
  );
}
