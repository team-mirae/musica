"use client";

import { dynamicSpan, encodeMidi, perform } from "@musica/audio";
import { applyOps, OpError } from "@musica/core";
import { engrave } from "@musica/engrave";
import { firstBar, parse, serialize, validate, type Diagnostic, type Score } from "@musica/format";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getScore, putScore, sessionFor, setSessionFor, titleOf, type LocalScore } from "@/lib/client/local-scores";
import { download, Player, renderWav } from "@/lib/client/player";
import * as api from "@/lib/client/session-client";
import styles from "./editor.module.css";

const COMPRESSION_KEY = "musica.compression";
const COMPRESSED_TIP = "Compressed for consistency with music streaming apps for pop music";

type Tab = "agent" | "proposals" | "bar" | "source" | "problems";

const MCP_URL = "https://musica.teammirae.com/mcp";

function check(source: string): { score: Score | null; diagnostics: Diagnostic[] } {
  const { score, diagnostics } = parse(source);
  const all = [...diagnostics, ...validate(score)];
  return { score: all.some((d) => d.severity === "error") ? null : score, diagnostics: all };
}

/** Lines of the source that belong to one bar (its directives, voice lines and lyrics). */
function barLines(source: string, bar: number): string {
  return source
    .split("\n")
    .filter((l) => new RegExp(`^(?:at\\s+)?${bar}(?:[\\s+:])`).test(l))
    .join("\n");
}

export function Editor({ id }: { id: string }) {
  const [local, setLocal] = useState<LocalScore | null>(null);
  const [missing, setMissing] = useState(false);
  const [source, setSource] = useState("");
  const [draft, setDraft] = useState("");
  const [barDraft, setBarDraft] = useState("");
  const [tab, setTab] = useState<Tab>("agent");
  const [selectedBar, setSelectedBar] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [passphrase, setPassphrase] = useState<string | null>(null);
  const [session, setSession] = useState<api.SessionState | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const [playingBar, setPlayingBar] = useState<number | null>(null);
  const [tempo, setTempo] = useState(1);
  // Dynamic range: 0 = Classical (as written), 1 = Compressed. Kept on this device.
  const [compression, setCompression] = useState(0);
  useEffect(() => {
    const v = Number(localStorage.getItem(COMPRESSION_KEY));
    if (Number.isFinite(v) && v >= 0 && v <= 1) setCompression(v);
  }, []);
  const changeCompression = (v: number) => {
    setCompression(v);
    localStorage.setItem(COMPRESSION_KEY, String(v));
  };
  const [exporting, setExporting] = useState(false);
  const player = useRef<Player | null>(null);
  const scoreBox = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);

  // Load the score from this device.
  useEffect(() => {
    void getScore(id).then((s) => {
      if (!s) return setMissing(true);
      setLocal(s);
      setSource(s.source);
      setDraft(s.source);
      const p = sessionFor(id);
      if (p) setPassphrase(p);
    });
  }, [id]);

  // Measure the score area.
  useEffect(() => {
    const el = scoreBox.current;
    if (!el) return;
    // clientWidth includes the padding; the page is drawn inside it.
    const measure = () => {
      const cs = getComputedStyle(el);
      const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setWidth(Math.max(360, Math.floor(inner)));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [local]);

  // Keep the bar that is playing in view.
  useEffect(() => {
    if (playingBar === null) return;
    scoreBox.current?.querySelector(`[data-bar="${playingBar}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [playingBar]);

  const parsed = useMemo(() => check(source), [source]);
  const score = parsed.score;
  const draftCheck = useMemo(() => (draft === source ? parsed : check(draft)), [draft, source, parsed]);

  const proposal = session?.proposals.find((p) => p.id === preview) ?? null;
  const shown = useMemo(() => {
    if (!score) return null;
    if (proposal) {
      try {
        const r = applyOps(score, proposal.ops);
        return { score: r.score, highlight: new Set(r.changedBars) };
      } catch {
        return { score, highlight: new Set<number>() };
      }
    }
    return { score, highlight: new Set<number>() };
  }, [score, proposal]);

  const engraved = useMemo(() => {
    if (!shown) return null;
    const hl = new Set(shown.highlight);
    return engrave(shown.score, { width, sp: width < 560 ? 6.5 : 8, highlightBars: hl });
  }, [shown, width]);

  /** Saves a new source locally and, in a session, to the server. */
  const commit = useCallback(
    async (next: string) => {
      setSource(next);
      setDraft(next);
      const updated = { id, title: titleOf(next), source: next, updatedAt: Date.now() };
      setLocal(updated);
      await putScore(updated);
      if (passphrase && session) {
        try {
          const r = await api.saveSource(passphrase, next, session.version);
          setSession((s) => (s ? { ...s, source: next, version: r.version, rev: r.rev } : s));
        } catch (e) {
          if (e instanceof api.Conflict) {
            const fresh = await api.getSession(passphrase);
            setSession(fresh);
            setSource(fresh.source);
            setDraft(fresh.source);
            await putScore({ ...updated, source: fresh.source });
            setNotice("The score changed in the session while you were editing, so your change was not saved. It now shows the session's version.");
          } else if (e instanceof api.SessionGone) endLocally("The session has expired or was ended. Your score is still saved on this device.");
          else setError((e as Error).message);
        }
      }
    },
    [id, passphrase, session],
  );

  const endLocally = useCallback(
    (message?: string) => {
      setSessionFor(id, null);
      setPassphrase(null);
      setSession(null);
      setPreview(null);
      if (message) setNotice(message);
    },
    [id],
  );

  // Session sync: poll the cheap revision number; fetch the state when it moves.
  useEffect(() => {
    if (!passphrase) return;
    let stopped = false;
    let known = -1;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (stopped) return;
      try {
        if (document.visibilityState === "visible") {
          const { rev } = await api.getRev(passphrase);
          if (rev !== known) {
            const s = await api.getSession(passphrase);
            known = s.rev;
            setSession((prev) => {
              if (!prev || s.version !== prev.version) {
                setSource(s.source);
                setDraft(s.source);
                void putScore({ id, title: titleOf(s.source), source: s.source, updatedAt: Date.now() });
              }
              return s;
            });
          }
        }
      } catch (e) {
        if (e instanceof api.SessionGone) {
          endLocally("The session has expired or was ended. Your score is still saved on this device.");
          return;
        }
      }
      timer = setTimeout(loop, document.visibilityState === "visible" ? 2000 : 6000);
    };
    void loop();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [passphrase, id, endLocally]);

  async function connect() {
    setError(null);
    try {
      const r = await api.createSession(source);
      setSessionFor(id, r.passphrase);
      setPassphrase(r.passphrase);
      setTab("agent");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setError("Copy failed; select the text and copy it yourself.");
    }
  }

  function applyDraft() {
    if (!draftCheck.score) return;
    void commit(serialize(draftCheck.score));
  }

  function applyBar() {
    if (!score || selectedBar === null) return;
    const current = barLines(source, selectedBar);
    const removed = current
      .split("\n")
      .filter((l) => /^\d+\s+\S+(\s+ly\d*)?\s*:/.test(l))
      .map((l) => l.slice(0, l.indexOf(":") + 1))
      .filter((head) => !barDraft.split("\n").some((l) => l.startsWith(head)));
    try {
      const r = applyOps(score, [{ op: "write", text: [...removed, barDraft].join("\n") }]);
      setError(null);
      void commit(r.source);
    } catch (e) {
      setError(e instanceof OpError ? e.message : (e as Error).message);
    }
  }

  async function decide(pid: string, accept: boolean) {
    if (!passphrase) return;
    try {
      await api.resolveProposal(passphrase, pid, accept);
      const s = await api.getSession(passphrase);
      setSession(s);
      setSource(s.source);
      setDraft(s.source);
      await putScore({ id, title: titleOf(s.source), source: s.source, updatedAt: Date.now() });
      if (preview === pid) setPreview(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function togglePlay() {
    if (!score) return;
    player.current ??= new Player();
    if (playingBar !== null) return player.current.stop(setPlayingBar);
    try {
      await player.current.play(score, selectedBar ?? firstBar(score), tempo, setPlayingBar, compression);
    } catch (e) {
      setError(`Audio could not start: ${(e as Error).message}`);
    }
  }

  async function exportAs(kind: "musica" | "midi" | "wav") {
    if (!score) return;
    const name = (local?.title ?? "score").replace(/[^\w\- ]+/g, "").trim() || "score";
    if (kind === "musica") download(new Blob([source], { type: "text/plain" }), `${name}.musica`);
    if (kind === "midi") download(new Blob([encodeMidi(perform(score, { tempoScale: tempo, compression }), local?.title) as BlobPart], { type: "audio/midi" }), `${name}.mid`);
    if (kind === "wav") {
      setExporting(true);
      try {
        download(await renderWav(score, tempo, compression), `${name}.wav`);
      } catch (e) {
        setError(`WAV export failed: ${(e as Error).message}`);
      } finally {
        setExporting(false);
      }
    }
  }

  function selectBar(bar: number) {
    setSelectedBar(bar);
    setBarDraft(barLines(source, bar));
    setTab("bar");
  }

  if (missing)
    return (
      <div className={styles.empty}>
        <p>This score is not on this device.</p>
        <Link href="/">Back to your scores</Link>
      </div>
    );
  if (!local) return <div className={styles.empty}>Loading…</div>;

  const problems = parsed.diagnostics;
  const pending = session?.proposals.length ?? 0;

  return (
    <div className={styles.shell}>
      <header className={styles.bar}>
        <Link href="/" className={styles.brand} aria-label="musica home">
          musica
        </Link>
        <h1 className={styles.title}>{local.title}</h1>
        <div className={styles.controls}>
          <button type="button" className={styles.primary} onClick={togglePlay} disabled={!score}>
            {playingBar !== null ? "Stop" : selectedBar ? `Play from bar ${selectedBar}` : "Play"}
          </button>
          <label className={styles.tempo}>
            <span>Tempo {Math.round(tempo * 100)}%</span>
            <input type="range" min={0.5} max={1.5} step={0.05} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} />
          </label>
          <div className={styles.dynamics}>
            <span id="dynamics-label">
              Dynamics {dynamicSpan(compression).join("–")}
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={compression}
              aria-labelledby="dynamics-label"
              aria-valuetext={compression === 0 ? "Classical" : compression === 1 ? "Compressed" : `${Math.round(compression * 100)}% compressed`}
              onChange={(e) => changeCompression(Number(e.target.value))}
            />
            <span className={styles.ends}>
              <button type="button" onClick={() => changeCompression(0)}>
                Classical
              </button>
              <button type="button" onClick={() => changeCompression(1)} title={COMPRESSED_TIP}>
                Compressed
              </button>
            </span>
          </div>
          <select
            className={styles.select}
            aria-label="Export"
            value=""
            disabled={!score || exporting}
            onChange={(e) => {
              void exportAs(e.target.value as "musica" | "midi" | "wav");
              e.target.value = "";
            }}
          >
            <option value="" disabled>
              {exporting ? "Rendering…" : "Export"}
            </option>
            <option value="musica">.musica file</option>
            <option value="midi">MIDI</option>
            <option value="wav">WAV audio (rendered here)</option>
          </select>
        </div>
      </header>

      {notice ? (
        <p className={styles.notice} role="status">
          {notice}{" "}
          <button type="button" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </p>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}{" "}
          <button type="button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </p>
      ) : null}

      <div className={styles.main}>
        <section className={styles.score} ref={scoreBox} aria-label="Score">
          {proposal ? (
            <p className={styles.previewing}>
              Previewing proposal: {proposal.summary || "agent edit"} (changed bars in orange){" "}
              <button type="button" onClick={() => setPreview(null)}>
                Back to the score
              </button>
            </p>
          ) : null}
          {engraved ? (
            <div className={styles.page}>
              <div dangerouslySetInnerHTML={{ __html: engraved.svg }} />
              {engraved.bars.map((b) => (
                <button
                  key={b.bar}
                  type="button"
                  className={`${styles.barHit} ${selectedBar === b.bar ? styles.barSelected : ""} ${playingBar === b.bar ? styles.barPlaying : ""}`}
                  data-bar={b.bar}
                  // Proportional, so the boxes stay on the music if the SVG is scaled to fit.
                  style={{
                    left: `${(b.x / engraved.width) * 100}%`,
                    top: `${(b.y / engraved.height) * 100}%`,
                    width: `${(b.width / engraved.width) * 100}%`,
                    height: `${(b.height / engraved.height) * 100}%`,
                  }}
                  aria-label={`Bar ${b.bar}`}
                  onClick={() => selectBar(b.bar)}
                />
              ))}
            </div>
          ) : (
            <div className={styles.broken}>
              <p>The score has errors, so it can&apos;t be drawn. Fix them in Source.</p>
            </div>
          )}
        </section>

        <aside className={styles.panel}>
          <nav className={styles.tabs} aria-label="Panels">
            {(
              [
                ["agent", "Agent"],
                ["proposals", `Proposals${pending ? ` (${pending})` : ""}`],
                ["bar", selectedBar ? `Bar ${selectedBar}` : "Bar"],
                ["source", "Source"],
                ["problems", `Problems${problems.length ? ` (${problems.length})` : ""}`],
              ] as [Tab, string][]
            ).map(([t, label]) => (
              <button key={t} type="button" className={tab === t ? styles.tabOn : styles.tab} onClick={() => setTab(t)}>
                {label}
              </button>
            ))}
          </nav>

          {tab === "agent" ? (
            <div className={styles.body}>
              {!passphrase ? (
                <>
                  <p>Let a coding agent read and edit this score through musica&apos;s MCP server. No account is needed: a session gets its own random passphrase.</p>
                  <button type="button" className={styles.primary} onClick={connect} disabled={!score}>
                    Start a session
                  </button>
                  <p className={styles.muted}>The server keeps a copy of this score only while the session is live: 12 hours after the last activity, or until you end it.</p>
                </>
              ) : (
                <>
                  <p className={styles.label}>Session passphrase</p>
                  <p className={styles.passphrase}>{passphrase}</p>
                  <p className={styles.muted}>Anyone with this passphrase can read this score and propose edits. Share it only with your agent.</p>
                  <div className={styles.row}>
                    <button type="button" className={styles.primary} onClick={() => copy(`Use the musica MCP server (${MCP_URL}) with session ${passphrase}. Start with the guide tool.`, "line")}>
                      {copied === "line" ? "Copied" : "Copy line for your agent"}
                    </button>
                    <button type="button" className={styles.secondary} onClick={() => copy(passphrase, "pass")}>
                      {copied === "pass" ? "Copied" : "Copy passphrase"}
                    </button>
                  </div>
                  <p className={styles.label}>Connect the MCP server once</p>
                  <pre className={styles.code}>claude mcp add --transport http musica {MCP_URL}</pre>
                  <p className={styles.muted}>Other agents: add {MCP_URL} as a Streamable HTTP MCP server.</p>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={session?.agentDirect ?? false}
                      onChange={async (e) => {
                        const v = e.target.checked;
                        try {
                          await api.setAgentDirect(passphrase, v);
                          setSession((s) => (s ? { ...s, agentDirect: v } : s));
                        } catch (err) {
                          setError((err as Error).message);
                        }
                      }}
                    />
                    Let the agent apply edits directly (otherwise they arrive as proposals)
                  </label>
                  <div className={styles.row}>
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={async () => {
                        try {
                          const r = await api.rotate(passphrase);
                          setSessionFor(id, r.passphrase);
                          setPassphrase(r.passphrase);
                          setNotice("New passphrase issued. The old one no longer works.");
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      New passphrase
                    </button>
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={async () => {
                        await api.endSession(passphrase).catch(() => undefined);
                        endLocally("Session ended. The server copy was deleted; your score is still on this device.");
                      }}
                    >
                      End session
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {tab === "proposals" ? (
            <div className={styles.body}>
              {!passphrase ? <p className={styles.muted}>Start a session to receive proposals from an agent.</p> : null}
              {passphrase && pending === 0 ? <p className={styles.muted}>No proposals yet. Edits from your agent appear here.</p> : null}
              {session?.proposals.map((p) => (
                <article key={p.id} className={styles.proposal}>
                  <p className={styles.proposalTitle}>{p.summary || "Agent edit"}</p>
                  <p className={styles.muted}>
                    Bars {p.changedBars.join(", ") || "none"} · {p.ops.length} op{p.ops.length === 1 ? "" : "s"}
                  </p>
                  <div className={styles.row}>
                    <button type="button" className={styles.primary} onClick={() => decide(p.id, true)}>
                      Accept
                    </button>
                    <button type="button" className={styles.secondary} onClick={() => decide(p.id, false)}>
                      Reject
                    </button>
                    <button type="button" className={styles.secondary} onClick={() => setPreview(preview === p.id ? null : p.id)}>
                      {preview === p.id ? "Hide" : "Preview"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : null}

          {tab === "bar" ? (
            <div className={styles.body}>
              {selectedBar === null ? (
                <p className={styles.muted}>Click a bar in the score to edit it here.</p>
              ) : (
                <>
                  <p className={styles.muted}>One line per voice. Each line must add up to the bar&apos;s length.</p>
                  <textarea className={styles.editor} value={barDraft} onChange={(e) => setBarDraft(e.target.value)} spellCheck={false} rows={8} aria-label={`Bar ${selectedBar} source`} />
                  <div className={styles.row}>
                    <button type="button" className={styles.primary} onClick={applyBar}>
                      Apply to bar {selectedBar}
                    </button>
                    <button type="button" className={styles.secondary} onClick={() => setSelectedBar(null)}>
                      Deselect
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {tab === "source" ? (
            <div className={styles.body}>
              <textarea
                className={styles.editor}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) applyDraft();
                }}
                spellCheck={false}
                rows={24}
                aria-label="Score source"
              />
              <div className={styles.row}>
                <button type="button" className={styles.primary} onClick={applyDraft} disabled={!draftCheck.score || draft === source}>
                  Apply
                </button>
                <button type="button" className={styles.secondary} onClick={() => setDraft(source)} disabled={draft === source}>
                  Revert
                </button>
                <span className={styles.muted}>{draftCheck.score ? (draft === source ? "Saved" : "Valid, not applied") : `${draftCheck.diagnostics.filter((d) => d.severity === "error").length} error(s)`}</span>
              </div>
              {draft !== source
                ? draftCheck.diagnostics
                    .filter((d) => d.severity === "error")
                    .slice(0, 6)
                    .map((d, k) => (
                      <p key={k} className={styles.diag}>
                        {d.line ? `Line ${d.line}: ` : ""}
                        {d.message}
                      </p>
                    ))
                : null}
            </div>
          ) : null}

          {tab === "problems" ? (
            <div className={styles.body}>
              {problems.length === 0 ? <p className={styles.muted}>No problems.</p> : null}
              {problems.map((d, k) => (
                <p key={k} className={d.severity === "error" ? styles.diag : styles.warn}>
                  {d.severity === "error" ? "Error" : "Warning"}: {d.message}
                </p>
              ))}
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
