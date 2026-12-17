"use client";
// The project button in the top bar, and the panel it opens: name and save the
// current work, start fresh, or open and delete saved projects.
import { useEffect, useRef, useState } from "react";
import type { ProjectSummary } from "@/lib/beat-pulse/project-types";
import { listProjects } from "./projects-client";
import { Hint, Icon } from "./ui";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: { id: string; name: string } | null;
  suggestedName: string;
  dirty: boolean;
  /** What's happening right now, such as "Saving…". Empty when idle. */
  busy: string;
  /** Why nothing can be changed right now (recording), or empty. */
  locked: string;
  /** Each returns an error message, or empty when it worked. */
  onSave: (name: string, asNew: boolean) => Promise<string>;
  onOpen: (id: string) => Promise<string>;
  onDelete: (id: string) => Promise<string>;
  onNew: () => void;
};

export default function ProjectMenu(props: Props) {
  const { open, onOpenChange, current, dirty, busy } = props;
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onOpenChange(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className="bp-btn max-w-[190px]"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => onOpenChange(!open)}
        data-tip={open ? undefined : current ? "Save, or open another project (⌘S saves)" : "Save your work as a project (⌘S)"}
      >
        <Icon name="folder" size={13} className="shrink-0 text-[var(--bp-text-2)]" />
        <span className="min-w-0 truncate">{busy || current?.name || "Projects"}</span>
        {dirty && !busy && <span role="img" aria-label="Unsaved changes" className="size-1.5 shrink-0 rounded-full bg-[var(--bp-warn)]" />}
        <Icon name="chevronDown" size={11} className="shrink-0 text-[var(--bp-text-3)]" />
      </button>
      {open && <Panel {...props} />}
    </div>
  );
}

type Ask = { kind: "open" | "delete"; id: string } | { kind: "new" } | null;

function Panel({ onOpenChange, current, suggestedName, dirty, busy, locked, onSave, onOpen, onDelete, onNew }: Props) {
  const [name, setName] = useState(current?.name ?? suggestedName);
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean }>({ text: "" });
  const disabled = !!busy || !!locked;

  async function refresh() {
    try {
      setList(await listProjects());
    } catch (err) {
      setList([]);
      setMsg({ text: err instanceof Error ? err.message : "Couldn't read your projects.", bad: true });
    }
  }
  useEffect(() => {
    let live = true;
    listProjects().then(
      (l) => live && setList(l),
      (err: Error) => {
        if (!live) return;
        setList([]);
        setMsg({ text: err.message, bad: true });
      },
    );
    return () => {
      live = false;
    };
  }, []);

  async function save(asNew: boolean) {
    if (!name.trim()) return setMsg({ text: "Type a name for this project first.", bad: true });
    setMsg({ text: "" });
    const bad = await onSave(name, asNew);
    setMsg(bad ? { text: bad, bad: true } : { text: "Saved on this Mac." });
    if (!bad) await refresh();
  }
  async function openOne(id: string) {
    setAsk(null);
    const bad = await onOpen(id);
    if (bad) setMsg({ text: bad, bad: true });
    else onOpenChange(false);
  }
  async function remove(id: string) {
    setAsk(null);
    const bad = await onDelete(id);
    setMsg(bad ? { text: bad, bad: true } : { text: "Deleted." });
    await refresh();
  }
  function startNew() {
    onNew();
    onOpenChange(false);
  }

  const confirm = (text: string, yes: string, act: () => void) => (
    <div role="alertdialog" aria-label={text} className="flex flex-col gap-1.5 rounded-[var(--bp-r)] bg-[var(--bp-raised)] p-2">
      <span>{text}</span>
      <span className="flex gap-1.5">
        <button type="button" autoFocus className="bp-btn h-6" onClick={() => setAsk(null)}>
          Cancel
        </button>
        <button type="button" className="bp-btn bp-btn-rec h-6" onClick={act}>
          {yes}
        </button>
      </span>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-label="Projects"
      className="fixed inset-x-2 top-11 z-[70] flex flex-col gap-2 rounded-[var(--bp-r-lg)] border border-[var(--bp-border-strong)] bg-[var(--bp-panel)] p-2.5 shadow-[0_16px_48px_rgba(0,0,0,0.6)] lg:absolute lg:inset-x-auto lg:left-0 lg:top-[calc(100%+6px)] lg:w-[320px]"
    >
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <label className="sr-only" htmlFor="project-name">
          Project name
        </label>
        <input
          id="project-name"
          autoFocus
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name this project"
          className="bp-field h-7 min-w-0 flex-1"
        />
        <button type="submit" disabled={disabled} className="bp-btn bp-btn-primary">
          Save
        </button>
      </form>
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" disabled={disabled || !current} onClick={() => save(true)} className="bp-btn">
          <Icon name="copy" size={13} />
          Save as new
        </button>
        <button type="button" disabled={disabled} onClick={() => (dirty ? setAsk({ kind: "new" }) : startNew())} className="bp-btn">
          <Icon name="plus" size={13} />
          New project
        </button>
      </div>
      {ask?.kind === "new" && confirm("Your unsaved changes will be lost.", "Start new", startNew)}
      {locked ? <Hint>{locked}</Hint> : <Hint>Saves your clips, song, lyrics, look, titles and export settings.</Hint>}
      <p className={`m-0 text-[11.5px] empty:hidden ${msg.bad ? "text-[var(--bp-error)]" : "text-[var(--bp-text-2)]"}`} aria-live="polite">
        {busy || msg.text}
      </p>

      <div className="bp-label-caps border-t border-[var(--bp-border)] pt-2">Saved projects</div>
      {list === null && <Hint>Loading…</Hint>}
      {list?.length === 0 && !msg.bad && <Hint>Nothing saved yet.</Hint>}
      <ul className="bp-scroll m-0 flex max-h-[300px] list-none flex-col gap-px overflow-y-auto p-0" role="list">
        {list?.map((p) => {
          const on = p.id === current?.id;
          const asking = ask && "id" in ask && ask.id === p.id ? ask.kind : null;
          return (
            <li key={p.id}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={disabled}
                  aria-current={on || undefined}
                  onClick={() => (dirty ? setAsk({ kind: "open", id: p.id }) : void openOne(p.id))}
                  className={`flex min-w-0 flex-1 cursor-pointer flex-col rounded-[var(--bp-r)] border-0 px-2 py-1 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    on ? "bg-[var(--bp-accent-soft)] text-[var(--bp-strong)]" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
                  }`}
                >
                  <span className="w-full truncate font-medium">{p.name}</span>
                  <span className="w-full truncate text-[11px] text-[var(--bp-text-3)]">
                    {when(p.savedAt)} · {p.song ?? "no song"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Delete ${p.name}`}
                  onClick={() => setAsk({ kind: "delete", id: p.id })}
                  className="bp-btn bp-btn-ghost bp-icon-btn shrink-0"
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
              {asking === "open" && confirm("Your unsaved changes will be lost.", "Open anyway", () => void openOne(p.id))}
              {asking === "delete" && confirm("Delete this project for good? Your original files aren't touched.", "Delete", () => void remove(p.id))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function when(t: number) {
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return `Today, ${time}`;
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}
