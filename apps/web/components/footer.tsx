import styles from "./footer.module.css";

/** Watermark on every page. Lowercase, quiet; the team name turns Mirae red on hover. */
export function Footer() {
  return (
    <footer className={styles.footer}>
      built by{" "}
      <a className={styles.link} href="https://teammirae.com">
        team-mirae
      </a>
    </footer>
  );
}
