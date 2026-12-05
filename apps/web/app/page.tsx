import { OrganDemo } from "@/components/organ-demo";
import styles from "./page.module.css";

const STAFF_LINES = [0, 1, 2, 3, 4];

const PROGRESS = [
  { done: true, text: "Brand, licences and plan" },
  { done: true, text: "Exact musical time and spelled pitch" },
  { done: true, text: "Tuning: temperaments, just intonation, explicit mistuning" },
  { done: true, text: "Synthesis engine: pipe organ" },
  { done: false, text: "Sign in with passkeys" },
  { done: false, text: "The .musica format, edit ops and the MCP server" },
  { done: false, text: "Engraving and the editor" },
];

export default function Home() {
  return (
    <>
      <header className={styles.hero}>
        <div className={styles.staffBand}>
          <svg className={styles.staff} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {STAFF_LINES.map((i) => (
              <line key={i} x1="0" x2="100" y1={14 + i * 18} y2={14 + i * 18} stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <h1 className={styles.wordmark}>musica</h1>
        </div>
        <p className={styles.tagline}>Classical scores, written and edited together with agents. Every sound is synthesized on your own device.</p>
      </header>
      <main className={styles.main}>
        <OrganDemo />
        <section className={styles.card} aria-labelledby="status-heading">
          <h2 id="status-heading">Being built</h2>
          <p className={styles.muted}>musica is in early development. Source: github.com/team-mirae/musica</p>
          <ul className={styles.status}>
            {PROGRESS.map((p) => (
              <li key={p.text}>
                <span className={p.done ? styles.dot : `${styles.dot} ${styles.dotPending}`} aria-hidden="true" />
                <span>
                  {p.text}
                  {p.done ? "" : " (next)"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
