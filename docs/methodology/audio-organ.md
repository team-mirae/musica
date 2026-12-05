# Audio: pipe organ (additive synthesis)

Implemented in `packages/audio/synth/src/organ.rs`. This is the first instrument because organs are close to additive by nature, so the model is accurate for little cost.

## Physical basis

A flue pipe is a self-sustained oscillator: the air jet locks all the pipe's resonances to exact integer multiples of the fundamental. Its steady tone is therefore a sum of exactly harmonic sine waves; unlike piano strings, there is no inharmonicity. What makes a pipe sound real is the onset (speech), the wind supply and the release, so those are modelled explicitly.

## Stops

Each stop is a table of harmonic amplitudes (relative to the fundamental) at a footage. Footage sets the pitch: 8′ sounds at written pitch, 4′ an octave higher (×2), 2′ two octaves higher (×4).

| Stop | Footage | Level | Harmonics 1…n | Speech τ | Chiff |
|---|---|---|---|---|---|
| Principal 8′ | ×1 | 1.0 | 1, .55, .35, .22, .15, .10, .07, .05, .035, .025, .018, .012 | 45 ms | 0.04 |
| Stopped Flute 8′ | ×1 | 0.9 | 1, .06, .28, .02, .08, .01, .03 | 30 ms | 0.07 |
| Octave 4′ | ×2 | 0.6 | as Principal | 30 ms | 0.04 |
| Fifteenth 2′ | ×4 | 0.4 | as Principal | 20 ms | 0.03 |

- The principal's steady fall-off (about 1/n^1.1, slightly brighter in the low harmonics) is the open diapason character.
- The stopped flute favours odd harmonics because a pipe closed at the top supports mainly odd modes.
- These starting values are set by ear and by the physics. They will be calibrated against analysed recordings of real ranks (analysis only; the recordings never ship).

The registration is a bit mask over the stops (bit 0 = Principal 8′). Voices from several stops sum into one voice of at most 48 partials.

## Anti-aliasing

No partial at or above 0.45 × sample rate is generated, so nothing folds back below Nyquist. A test plays 9 kHz at 48 kHz and checks there is no energy at 21 kHz, where the 27 kHz third harmonic would alias.

## Speech (onset)

- Each partial rises towards its amplitude with a one-pole envelope. Time constant: `τ_n = τ_stop / (1 + 0.6·(n−1))`, so upper harmonics speak before the fundamental, as in real flue pipes.
- **Chiff:** white noise through a one-pole low-pass at about 3 × the fundamental (capped below Nyquist), starting at the stop's chiff level and decaying with a 35 ms time constant.

## Wind

One shared wind signal per engine: white noise low-passed at about 4 Hz, scaled to ±0.5% (a deviation `w` of about ±0.005). Every pipe on the same wind supply moves together:

- amplitude × `(1 + w)`;
- pitch × `(1 + 0.1·w)`.

## Release

When the key is released, every partial falls towards zero with a 40 ms time constant. The voice is freed once all partials and the chiff are below 10⁻⁴ (−80 dB).

## Velocity and expression

Key velocity is ignored: on a mechanical-action or electro-pneumatic organ it does not change the sound. Dynamics reach the organ the way they do on a real instrument, through the **swell box**: each voice takes an `expression` value (0–1.5) that scales its gain, like the shutters of an enclosed division. The interpretation stage sets it from dynamics and accents (audio-interpretation.md). A test checks that expression 1.0 is 2.5–4× louder in RMS than 0.3 (3.33× when linear, less any master saturation).

## Loudness across registrations

Voice gain is `0.18 × expression / √(Σ partial amplitudes)`. Adding stops makes the sound fuller and somewhat louder, as on a real organ, without full normalisation. The master `tanh` stage keeps the sum within ±1.

## Stereo: pipe layout

`pipePan(key)` in `engine.ts` copies how organ builders lay out a rank: alternate semitones go to the "C side" and the "C♯ side" of the case, and larger (lower) pipes sit further out.

```
pan = side · (0.15 + 0.55 · size)
side = −1 for even keys, +1 for odd
size = 1 − clamp((key − 36) / 60, 0, 1)
```

The pan is applied with an equal-power law (cos/sin over 0…π/2).

## Tests

All in `synth/src/lib.rs`:

- a 440 Hz principal is finite, bounded, concentrated at 440 Hz, and has its second harmonic (Goertzel algorithm);
- the stopped flute's third harmonic is stronger than its second;
- released voices free themselves and fall silent;
- no aliasing;
- renders are deterministic;
- invalid frequencies are rejected.

## Planned

More stops (reeds via a different model, mixtures, mutations, celestes), multiple manuals and pedal, tremulant (periodic wind modulation), and room position.
