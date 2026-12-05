//! musica-synth: the synthesis stage of musica's audio engine.
//!
//! The engine receives already-interpreted notes (frequency in hertz, not key
//! numbers: tuning is decided earlier, in the interpretation stage) and
//! renders interleaved stereo f32 audio. It has no samples; every sound is
//! computed. The same code runs live in an AudioWorklet and offline for
//! export, so the two always match.
//!
//! The WebAssembly interface is a plain C ABI (no wasm-bindgen), so the
//! module can be instantiated directly inside an AudioWorklet, where
//! bundler-generated glue code is not available.
//! See docs/methodology/audio-engine-architecture.md.

pub mod organ;
mod rng;

use organ::OrganVoice;
use rng::{one_pole, Rng};

/// Largest block rendered in one call.
pub const MAX_FRAMES: usize = 4096;

struct Voice {
    id: u32,
    organ: OrganVoice,
}

pub struct Engine {
    sample_rate: f32,
    voices: Vec<Voice>,
    next_id: u32,
    out: Vec<f32>,
    wind: Vec<f32>,
    wind_state: f32,
    wind_lp: f32,
    rng: Rng,
}

impl Engine {
    pub fn new(sample_rate: f32) -> Self {
        Engine {
            sample_rate,
            voices: Vec::new(),
            next_id: 1,
            out: vec![0.0; MAX_FRAMES * 2],
            wind: vec![0.0; MAX_FRAMES],
            wind_state: 0.0,
            // Wind fluctuation: noise low-passed to a few hertz.
            wind_lp: one_pole(1.0 / (2.0 * std::f32::consts::PI * 4.0), sample_rate),
            rng: Rng::new(0x6d75_7369),
        }
    }

    pub fn note_on(&mut self, frequency: f32, stops: u32, pan: f32, expression: f32) -> u32 {
        if !(frequency > 0.0 && frequency.is_finite() && expression.is_finite()) {
            return 0;
        }
        let id = self.next_id;
        self.next_id = self.next_id.wrapping_add(1).max(1);
        self.voices.push(Voice { id, organ: OrganVoice::new(frequency, stops, pan, expression, self.sample_rate) });
        id
    }

    pub fn note_off(&mut self, id: u32) {
        for v in self.voices.iter_mut().filter(|v| v.id == id) {
            v.organ.release();
        }
    }

    pub fn active_voices(&self) -> usize {
        self.voices.len()
    }

    /// Renders `frames` frames and returns them, interleaved stereo.
    pub fn render(&mut self, frames: usize) -> &[f32] {
        let frames = frames.min(MAX_FRAMES);
        let out = &mut self.out[..frames * 2];
        out.fill(0.0);
        for w in &mut self.wind[..frames] {
            self.wind_state += (self.rng.bipolar() - self.wind_state) * self.wind_lp;
            *w = self.wind_state * 0.05;
        }
        for v in &mut self.voices {
            v.organ.render(out, &self.wind[..frames], &mut self.rng);
        }
        self.voices.retain(|v| !v.organ.finished());
        // Gentle master saturation instead of hard clipping.
        for s in out.iter_mut() {
            *s = s.tanh();
        }
        &self.out[..frames * 2]
    }
}

// ---- C ABI for WebAssembly -------------------------------------------------

#[unsafe(no_mangle)]
pub extern "C" fn musica_engine_new(sample_rate: f32) -> *mut Engine {
    Box::into_raw(Box::new(Engine::new(sample_rate)))
}

/// # Safety
/// `engine` must come from `musica_engine_new` and not have been freed.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn musica_engine_free(engine: *mut Engine) {
    if !engine.is_null() {
        drop(unsafe { Box::from_raw(engine) });
    }
}

/// # Safety
/// As for `musica_engine_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn musica_note_on(engine: *mut Engine, frequency: f32, stops: u32, pan: f32, expression: f32) -> u32 {
    unsafe { &mut *engine }.note_on(frequency, stops, pan, expression)
}

/// # Safety
/// As for `musica_engine_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn musica_note_off(engine: *mut Engine, id: u32) {
    unsafe { &mut *engine }.note_off(id)
}

/// # Safety
/// As for `musica_engine_free`. The returned pointer is valid until the next call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn musica_render(engine: *mut Engine, frames: u32) -> *const f32 {
    unsafe { &mut *engine }.render(frames as usize).as_ptr()
}

/// # Safety
/// As for `musica_engine_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn musica_active_voices(engine: *const Engine) -> u32 {
    unsafe { &*engine }.active_voices() as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    const SR: f32 = 48_000.0;

    fn render_seconds(e: &mut Engine, seconds: f32) -> Vec<f32> {
        let mut all = Vec::new();
        let mut left = (seconds * SR) as usize;
        while left > 0 {
            let n = left.min(512);
            all.extend_from_slice(e.render(n));
            left -= n;
        }
        all
    }

    /// Magnitude of one frequency in a mono signal (Goertzel algorithm).
    fn goertzel(signal: &[f32], freq: f32) -> f32 {
        let k = 2.0 * (std::f32::consts::TAU * freq / SR).cos();
        let (mut s1, mut s2) = (0.0f32, 0.0f32);
        for &x in signal {
            let s0 = x + k * s1 - s2;
            s2 = s1;
            s1 = s0;
        }
        (s1 * s1 + s2 * s2 - k * s1 * s2).sqrt() / signal.len() as f32
    }

    #[test]
    fn principal_sounds_at_its_fundamental() {
        let mut e = Engine::new(SR);
        e.note_on(440.0, 0b0001, 0.0, 1.0);
        let out = render_seconds(&mut e, 1.0);
        assert!(out.iter().all(|s| s.is_finite() && s.abs() <= 1.0));
        let left: Vec<f32> = out.chunks(2).skip(9_600).map(|f| f[0]).collect();
        let at = goertzel(&left, 440.0);
        assert!(at > 0.01, "fundamental too weak: {at}");
        assert!(at > 10.0 * goertzel(&left, 470.0), "energy not concentrated at 440 Hz");
        assert!(goertzel(&left, 880.0) > 10.0 * goertzel(&left, 660.0), "missing second harmonic");
    }

    #[test]
    fn stopped_flute_favours_odd_harmonics() {
        let mut e = Engine::new(SR);
        e.note_on(220.0, 0b0010, 0.0, 1.0);
        let left: Vec<f32> = render_seconds(&mut e, 1.0).chunks(2).skip(9_600).map(|f| f[0]).collect();
        assert!(goertzel(&left, 660.0) > 2.0 * goertzel(&left, 440.0));
    }

    #[test]
    fn released_notes_end_and_free_their_voice() {
        let mut e = Engine::new(SR);
        let id = e.note_on(261.63, 0b1111, 0.3, 1.0);
        render_seconds(&mut e, 0.5);
        e.note_off(id);
        let tail = render_seconds(&mut e, 1.0);
        assert_eq!(e.active_voices(), 0);
        assert!(tail[tail.len() - 200..].iter().all(|s| s.abs() < 1e-3));
    }

    #[test]
    fn never_generates_partials_above_nyquist() {
        let mut e = Engine::new(SR);
        e.note_on(9_000.0, 0b0001, 0.0, 1.0);
        let left: Vec<f32> = render_seconds(&mut e, 0.5).chunks(2).skip(4_800).map(|f| f[0]).collect();
        // 3rd harmonic (27 kHz) would alias to 21 kHz if it were generated.
        assert!(goertzel(&left, 21_000.0) < 1e-4);
    }

    #[test]
    fn rendering_is_deterministic() {
        let run = || {
            let mut e = Engine::new(SR);
            e.note_on(330.0, 0b0101, -0.5, 1.0);
            render_seconds(&mut e, 0.2)
        };
        assert_eq!(run(), run());
    }

    #[test]
    fn expression_scales_loudness() {
        let rms = |expr: f32| {
            let mut e = Engine::new(SR);
            e.note_on(440.0, 1, 0.0, expr);
            let out = render_seconds(&mut e, 0.5);
            (out[9_600..].iter().map(|s| s * s).sum::<f32>() / (out.len() - 9_600) as f32).sqrt()
        };
        let (soft, loud) = (rms(0.3), rms(1.0));
        assert!(loud > 2.5 * soft && loud < 4.0 * soft, "soft {soft} loud {loud}");
    }

    #[test]
    fn rejects_invalid_frequencies() {
        let mut e = Engine::new(SR);
        assert_eq!(e.note_on(0.0, 1, 0.0, 1.0), 0);
        assert_eq!(e.note_on(f32::NAN, 1, 0.0, 1.0), 0);
        assert_eq!(e.active_voices(), 0);
    }
}
