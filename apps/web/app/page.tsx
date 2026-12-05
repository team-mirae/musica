import { Home } from "@/components/home/home";
import styles from "./page.module.css";

const STAFF_LINES = [0, 1, 2, 3, 4];

export default function Page() {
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
      <main>
        <Home />
      </main>
    </>
  );
}
