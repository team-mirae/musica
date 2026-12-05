"use client";

import { keyFrequency, ORGAN_STOPS, Synth, type TemperamentId, type Tuning } from "@musica/audio";
import { useRef, useState } from "react";
import { AUDIO_ASSETS } from "@/lib/audio-assets.generated";
import styles from "./organ-demo.module.css";

const TUNINGS: { id: string; label: string; tuning: Tuning }[] = [
  { id: "equal", label: "Equal temperament", tuning: { referenceA4: 440, system: "tempered", temperament: "equal" } },
  ...(["meantone", "werckmeister3", "vallotti", "kirnberger3"] as TemperamentId[]).map((t) => ({
    id: t,
    label: { meantone: "Quarter-comma meantone", werckmeister3: "Werckmeister III", vallotti: "Vallotti", kirnberger3: "Kirnberger III", equal: "" }[t],
    tuning: { referenceA4: 415, system: "tempered", temperament: t } as Tuning,
  })),
  { id: "just", label: "Just intonation, tonic C", tuning: { referenceA4: 440, system: "just", tonic: 0 } },
  { id: "just-wrong", label: "Just intonation, tonic E♭ (deliberately wrong)", tuning: { referenceA4: 440, system: "just", tonic: 3 } },
];

const STOPS = [
  { bit: ORGAN_STOPS.principal8, label: "Principal 8′" },
  { bit: ORGAN_STOPS.stoppedFlute8, label: "Stopped Flute 8′" },
  { bit: ORGAN_STOPS.octave4, label: "Octave 4′" },
  { bit: ORGAN_STOPS.fifteenth2, label: "Fifteenth 2′" },
];

/** I–IV–V–I in C major, as key numbers. */
const CADENCE = [
  [48, 64, 67, 72],
  [53, 65, 69, 72],
  [55, 62, 67, 71],
  [48, 64, 67, 72],
];

export function OrganDemo() {
  const [tuningId, setTuningId] = useState("equal");
  const [stops, setStops] = useState(ORGAN_STOPS.principal8 | ORGAN_STOPS.octave4);
  const [error, setError] = useState<string | null>(null);
  const synth = useRef<Promise<Synth> | null>(null);

  async function play() {
    setError(null);
    try {
      if (!synth.current) {
        const context = new AudioContext({ latencyHint: "interactive" });
        synth.current = Synth.create(context, AUDIO_ASSETS);
      }
      const s = await synth.current;
      if (s.context instanceof AudioContext) await s.context.resume();
      const tuning = TUNINGS.find((t) => t.id === tuningId)!.tuning;
      const start = s.context.currentTime + 0.1;
      CADENCE.forEach((chord, i) => {
        for (const key of chord) s.play(keyFrequency(key, tuning), key, 1.15, { at: start + i * 1.25, stops });
      });
    } catch (e) {
      synth.current = null;
      setError(e instanceof Error ? e.message : "Audio could not start on this device.");
    }
  }

  async function stop() {
    (await synth.current)?.panic();
  }

  return (
    <section className={styles.card} aria-labelledby="organ-heading">
      <h2 id="organ-heading">Hear the engine</h2>
      <p className={styles.muted}>
        A pipe organ computed from scratch on your device: no recordings. Play a cadence in different tunings to hear how historical
        temperaments colour the same chords.
      </p>
      <div className={styles.field}>
        <label className={styles.label} htmlFor="tuning">
          Tuning
        </label>
        <select id="tuning" className={styles.select} value={tuningId} onChange={(e) => setTuningId(e.target.value)}>
          {TUNINGS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
              {t.tuning.system === "tempered" && t.tuning.referenceA4 === 415 ? " (A = 415)" : ""}
            </option>
          ))}
        </select>
      </div>
      <fieldset className={styles.stops}>
        <legend className={styles.label}>Stops</legend>
        {STOPS.map((s) => (
          <label key={s.bit} className={styles.stop}>
            <input type="checkbox" checked={(stops & s.bit) !== 0} onChange={(e) => setStops((v) => (e.target.checked ? v | s.bit : v & ~s.bit))} />
            {s.label}
          </label>
        ))}
      </fieldset>
      <div className={styles.actions}>
        <button type="button" className={styles.play} onClick={play} disabled={stops === 0}>
          Play cadence
        </button>
        <button type="button" className={styles.stopButton} onClick={stop}>
          Stop
        </button>
      </div>
      {error ? <p className={styles.error}>{error}</p> : null}
    </section>
  );
}
