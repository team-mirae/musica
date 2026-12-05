//! Pipe organ by additive synthesis.
//!
//! A flue pipe is a self-sustained oscillator: the air jet locks every mode of
//! the pipe to exact integer multiples of the fundamental, so its steady tone
//! is a sum of exactly harmonic sine waves. Each stop is therefore a table of
//! harmonic amplitudes. What makes a pipe sound real is the transient and the
//! wind, so each voice also models:
//!
//! - speech: each harmonic rises with its own time constant, upper harmonics
//!   first, and a short band of filtered noise (the "chiff") sounds as the jet
//!   settles;
//! - wind: a slow random wobble of amplitude and pitch, shared by every pipe on
//!   the same wind supply;
//! - release: the pipe dies away quickly but not instantly once the pallet closes.
//!
//! Key velocity is ignored, as on a real tracker or electro-pneumatic organ;
//! dynamics act through the swell box (`expression`).
//! Full derivation and parameter sources: docs/methodology/audio-organ.md.

use crate::rng::{one_pole, Rng};

/// A rank of pipes: harmonic amplitudes relative to the fundamental, at a
/// footage (8' sounds at written pitch, 4' an octave higher, 2' two octaves).
pub struct Stop {
    pub name: &'static str,
    /// Multiplier on the written frequency: 1 for 8', 2 for 4', 4 for 2'.
    pub footage_ratio: f32,
    pub level: f32,
    pub harmonics: &'static [f32],
    /// Time constant of the fundamental's rise, seconds.
    pub speech: f32,
    /// Level of the speech noise relative to the steady tone.
    pub chiff: f32,
}

/// Open diapason: strong, bright, harmonics falling off steadily.
const PRINCIPAL: &[f32] = &[1.0, 0.55, 0.35, 0.22, 0.15, 0.10, 0.07, 0.05, 0.035, 0.025, 0.018, 0.012];
/// Stopped flute: a pipe closed at the top favours odd harmonics.
const STOPPED_FLUTE: &[f32] = &[1.0, 0.06, 0.28, 0.02, 0.08, 0.01, 0.03];

pub const STOPS: [Stop; 4] = [
    Stop { name: "Principal 8'", footage_ratio: 1.0, level: 1.0, harmonics: PRINCIPAL, speech: 0.045, chiff: 0.04 },
    Stop { name: "Stopped Flute 8'", footage_ratio: 1.0, level: 0.9, harmonics: STOPPED_FLUTE, speech: 0.03, chiff: 0.07 },
    Stop { name: "Octave 4'", footage_ratio: 2.0, level: 0.6, harmonics: PRINCIPAL, speech: 0.03, chiff: 0.04 },
    Stop { name: "Fifteenth 2'", footage_ratio: 4.0, level: 0.4, harmonics: PRINCIPAL, speech: 0.02, chiff: 0.03 },
];

const MAX_PARTIALS: usize = 48;
const RELEASE_SECONDS: f32 = 0.04;
const SILENCE: f32 = 1.0e-4;

struct Partial {
    phase: f32,
    /// Phase increment per sample, in cycles.
    step: f32,
    target: f32,
    amp: f32,
    rise: f32,
}

pub struct OrganVoice {
    partials: Vec<Partial>,
    released: bool,
    release: f32,
    gain: f32,
    chiff_level: f32,
    chiff_decay: f32,
    chiff_lp: f32,
    chiff_prev: f32,
    pan_l: f32,
    pan_r: f32,
}

impl OrganVoice {
    /// `stops` is a bit mask over `STOPS` (bit 0 = Principal 8').
    /// `pan` is -1 (left) to 1 (right).
    /// `expression` (0–1.5) is the swell-box level: pipes themselves don't
    /// respond to key velocity, but an enclosed division's shutters do change
    /// its loudness, which is how dynamics reach the organ.
    pub fn new(frequency: f32, stops: u32, pan: f32, expression: f32, sample_rate: f32) -> Self {
        let nyquist_guard = 0.45 * sample_rate;
        let mut partials = Vec::with_capacity(MAX_PARTIALS);
        let mut chiff = 0.0;
        let mut total = 0.0;
        for (i, stop) in STOPS.iter().enumerate() {
            if stops & (1 << i) == 0 {
                continue;
            }
            chiff += stop.chiff * stop.level;
            let f0 = frequency * stop.footage_ratio;
            for (n, &a) in stop.harmonics.iter().enumerate() {
                let f = f0 * (n as f32 + 1.0);
                // Never generate energy at or above Nyquist: it would alias.
                if f >= nyquist_guard || partials.len() == MAX_PARTIALS {
                    break;
                }
                let target = a * stop.level;
                total += target;
                // Upper harmonics speak faster than the fundamental.
                let tau = stop.speech / (1.0 + 0.6 * n as f32);
                partials.push(Partial { phase: 0.0, step: f / sample_rate, target, amp: 0.0, rise: one_pole(tau, sample_rate) });
            }
        }
        // Keep loudness roughly constant across registrations, with some growth
        // as stops are added (sqrt instead of full normalisation).
        let swell = expression.clamp(0.0, 1.5);
        let gain = if total > 0.0 { 0.18 * swell / total.sqrt() } else { 0.0 };
        let angle = (pan.clamp(-1.0, 1.0) + 1.0) * std::f32::consts::FRAC_PI_4;
        // The chiff is band-limited noise centred near the 3rd harmonic.
        let chiff_cut = (2.0 * std::f32::consts::PI * (frequency * 3.0).min(nyquist_guard) / sample_rate).min(1.0);
        OrganVoice {
            partials,
            released: false,
            release: one_pole(RELEASE_SECONDS, sample_rate),
            gain,
            chiff_level: chiff,
            chiff_decay: 1.0 - one_pole(0.035, sample_rate),
            chiff_lp: chiff_cut,
            chiff_prev: 0.0,
            pan_l: angle.cos(),
            pan_r: angle.sin(),
        }
    }

    pub fn release(&mut self) {
        self.released = true;
        for p in &mut self.partials {
            p.target = 0.0;
            p.rise = self.release;
        }
    }

    pub fn finished(&self) -> bool {
        self.released && self.chiff_level < SILENCE && self.partials.iter().all(|p| p.amp < SILENCE)
    }

    /// Adds this voice into an interleaved stereo buffer. `wind` holds one
    /// shared wind value per frame (relative deviation, around ±0.005).
    pub fn render(&mut self, out: &mut [f32], wind: &[f32], rng: &mut Rng) {
        for (frame, w) in out.chunks_exact_mut(2).zip(wind) {
            let pitch = 1.0 + 0.1 * w;
            let mut s = 0.0;
            for p in &mut self.partials {
                p.amp += (p.target - p.amp) * p.rise;
                s += p.amp * (p.phase * std::f32::consts::TAU).sin();
                p.phase += p.step * pitch;
                if p.phase >= 1.0 {
                    p.phase -= 1.0;
                }
            }
            // Speech noise: one-pole low-pass of white noise, decaying away.
            self.chiff_prev += (rng.bipolar() - self.chiff_prev) * self.chiff_lp;
            s += self.chiff_prev * self.chiff_level;
            self.chiff_level *= self.chiff_decay;

            let v = s * self.gain * (1.0 + w);
            frame[0] += v * self.pan_l;
            frame[1] += v * self.pan_r;
        }
    }
}
