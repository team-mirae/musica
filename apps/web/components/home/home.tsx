"use client";

import { EXAMPLES, parse, TEMPLATES, validate } from "@musica/format";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createLocalScore, deleteScore, listScores, setSessionFor, type LocalScore } from "@/lib/client/local-scores";
import { getSession, SessionGone } from "@/lib/client/session-client";
import styles from "./home.module.css";

const MCP_URL = "https://musica.teammirae.com/mcp";

export function Home() {
  const router = useRouter();
  const [scores, setScores] = useState<LocalScore[] | null>(null);
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listScores()
      .then(setScores)
      .catch(() => setScores([]));
  }, []);

  async function open(source: string, passphrase?: string) {
    const s = await createLocalScore(source);
    if (passphrase) setSessionFor(s.id, passphrase);
    router.push(`/edit?id=${s.id}`);
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const p = phrase.trim().toLowerCase().split(/[\s\-_.,]+/).filter(Boolean).join("-");
    try {
      const s = await getSession(p);
      await open(s.source, p);
    } catch (err) {
      setError(err instanceof SessionGone ? "No live session matches that passphrase." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openFile(f: File) {
    setError(null);
    const text = await f.text();
    const { score, diagnostics } = parse(text);
    const errors = [...diagnostics, ...validate(score)].filter((d) => d.severity === "error");
    if (diagnostics.some((d) => d.severity === "error" && /starts with/.test(d.message))) return setError("That file is not a .musica score.");
    if (errors.length) setError(`Opened with ${errors.length} error(s); fix them in Source.`);
    await open(text);
  }

  return (
    <div className={styles.grid}>
      <section className={styles.card} aria-labelledby="new-heading">
        <h2 id="new-heading">Start a score</h2>
        <div className={styles.choices}>
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" className={styles.choice} onClick={() => open(t.source)}>
              <span className={styles.choiceTitle}>{t.title}</span>
              <span className={styles.muted}>{t.description}</span>
            </button>
          ))}
        </div>
        <h3>Examples</h3>
        <div className={styles.choices}>
          {EXAMPLES.map((t) => (
            <button key={t.id} type="button" className={styles.choice} onClick={() => open(t.source)}>
              <span className={styles.choiceTitle}>{t.title}</span>
              <span className={styles.muted}>{t.description}</span>
            </button>
          ))}
        </div>
        <div className={styles.row}>
          <button type="button" className={styles.secondary} onClick={() => file.current?.click()}>
            Open a .musica file
          </button>
          <input
            ref={file}
            type="file"
            accept=".musica,text/plain"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void openFile(f);
              e.target.value = "";
            }}
          />
        </div>
      </section>

      <section className={styles.card} aria-labelledby="scores-heading">
        <h2 id="scores-heading">Your scores</h2>
        <p className={styles.muted}>Saved on this device only. There are no accounts.</p>
        {scores === null ? <p className={styles.muted}>Loading…</p> : null}
        {scores?.length === 0 ? <p className={styles.muted}>Nothing yet. Start one from a template or an example.</p> : null}
        <ul className={styles.list}>
          {scores?.map((s) => (
            <li key={s.id} className={styles.item}>
              <button type="button" className={styles.link} onClick={() => router.push(`/edit?id=${s.id}`)}>
                {s.title}
              </button>
              <span className={styles.muted}>{new Date(s.updatedAt).toLocaleDateString()}</span>
              <button
                type="button"
                className={styles.delete}
                aria-label={`Delete ${s.title}`}
                onClick={async () => {
                  await deleteScore(s.id);
                  setScores((list) => list?.filter((x) => x.id !== s.id) ?? null);
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.card} aria-labelledby="agent-heading">
        <h2 id="agent-heading">Work with an agent</h2>
        <p>
          Open a score and press <strong>Start a session</strong>. musica shows a random seven-word passphrase; your coding agent passes it to
          musica&apos;s MCP tools to read the score and propose edits, which you accept or reject.
        </p>
        <pre className={styles.code}>claude mcp add --transport http musica {MCP_URL}</pre>
        <form className={styles.join} onSubmit={join}>
          <label htmlFor="join">Join a session from another device</label>
          <div className={styles.row}>
            <input id="join" className={styles.input} value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="seven words joined by hyphens" autoComplete="off" spellCheck={false} />
            <button type="submit" className={styles.primary} disabled={busy || !phrase.trim()}>
              Join
            </button>
          </div>
        </form>
        {error ? <p className={styles.error}>{error}</p> : null}
      </section>
    </div>
  );
}
