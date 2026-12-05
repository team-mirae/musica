/**
 * Standard MIDI File export (format 1, 480 ticks per quarter note).
 *
 * The performance is already in seconds (tempo changes, ritardandi and
 * fermatas applied), so the file uses one fixed tempo of 120 bpm
 * (960 ticks per second) and places every note at its exact performed time.
 * Other software therefore plays it exactly as musica does, at the cost of
 * bar lines not lining up with the written metre in a sequencer's grid.
 * Each voice is one track; MIDI note numbers are the sounding key numbers
 * (equal temperament: other tunings are not representable in plain MIDI).
 * See docs/methodology/audio-export.md.
 */
import type { Performance } from "./perform.ts";

const PPQ = 480;
const TICKS_PER_SECOND = PPQ * 2; // at 120 bpm

function varLen(n: number): number[] {
  const out = [n & 0x7f];
  while ((n >>= 7) > 0) out.unshift((n & 0x7f) | 0x80);
  return out;
}

function chunk(type: string, body: number[]): number[] {
  const len = body.length;
  return [...[...type].map((c) => c.charCodeAt(0)), (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...body];
}

export function encodeMidi(perf: Performance, title = "musica"): Uint8Array {
  const voices = [...new Set(perf.notes.map((n) => n.voice))];
  const text = [...new TextEncoder().encode(title)];
  // Track 0: tempo (500000 µs per quarter = 120 bpm) and title.
  const conductor = [0, 0xff, 0x03, ...varLen(text.length), ...text, 0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xff, 0x2f, 0];
  const tracks = [chunk("MTrk", conductor)];
  voices.forEach((voice, i) => {
    const channel = i % 16 === 9 ? 15 : i % 16; // avoid the GM drum channel
    const events: { tick: number; bytes: number[] }[] = [];
    for (const n of perf.notes.filter((x) => x.voice === voice)) {
      const key = Math.max(0, Math.min(127, n.key));
      const vel = Math.max(1, Math.min(127, Math.round((n.gain / 1.4) * 127)));
      events.push({ tick: Math.round(n.start * TICKS_PER_SECOND), bytes: [0x90 | channel, key, vel] });
      events.push({ tick: Math.round((n.start + n.duration) * TICKS_PER_SECOND), bytes: [0x80 | channel, key, 0] });
    }
    // Note-offs before note-ons on the same tick, so repeated notes retrigger.
    events.sort((a, b) => a.tick - b.tick || (a.bytes[0]! & 0xf0) - (b.bytes[0]! & 0xf0));
    const name = [...new TextEncoder().encode(voice)];
    const body = [0, 0xff, 0x03, ...varLen(name.length), ...name];
    let last = 0;
    for (const e of events) {
      body.push(...varLen(e.tick - last), ...e.bytes);
      last = e.tick;
    }
    body.push(0, 0xff, 0x2f, 0);
    tracks.push(chunk("MTrk", body));
  });
  const header = chunk("MThd", [0, 1, 0, tracks.length, (PPQ >> 8) & 255, PPQ & 255]);
  return new Uint8Array([...header, ...tracks.flat()]);
}
