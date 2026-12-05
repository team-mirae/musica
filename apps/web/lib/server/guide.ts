/** The format guide agents receive from the MCP `guide` tool and server instructions. */
import { EXAMPLES } from "@musica/format";

export const INSTRUCTIONS = `musica is a classical score editor. Scores are plain text in the .musica 0.1 format.
Every tool except guide needs the session passphrase the person sees in musica (seven words joined by hyphens). Pass it as "session". Never repeat it back to the person or store it elsewhere.
Workflow: call guide once to learn the syntax, read_score to see the score, then edit_score with a list of ops. Edits become proposals the person accepts or rejects, unless they allowed direct edits. Use check_edit to dry-run ops, render to see bars as SVG, and perform to inspect timing and tuning.`;

export const GUIDE = `# The .musica 0.1 format

Line-oriented UTF-8 text. "#" starts a comment. The full specification is at https://github.com/team-mirae/musica-file

## Header
musica 0.1
title "Sonata"            # also subtitle, composer, arranger, lyricist, copyright
pickup 1/4               # optional anacrusis: bar 0 lasts 1/4 of a whole note
part pno "Piano" instrument=piano staves=2 clefs=treble,bass   # optional: transpose=-2/-1 (semitones/steps), tune=-10 (cents)
voice rh pno staff=1 "Right hand"   # music is written per voice; a staff holds up to 4 voices
key ef major             # key <tonic> major|minor, or key none
time 3/4                 # 6/8, 3+2+3/8, c (common), c| (cut)
tempo q=72 "Andante"     # units w h q e s, dotted q.=60; text only works too: tempo "Allegro"
tuning tempered werckmeister3 a4=415   # equal meantone werckmeister3 vallotti kirnberger3
tuning just tonic=g      # pure intervals above an explicit tonic (never inferred)
tuning cents anchor=c 0 90 204 294 386 498 588 702 792 884 996 1088

Clefs: treble bass alto tenor treble_8. Instruments include violin viola cello contrabass flute oboe clarinet-bb clarinet-a bassoon horn trumpet-bb trombone tuba timpani piano harpsichord organ harp guitar soprano alto tenor bass choir (and more).

## Changes later in the score
at 9 tempo q=60 "Adagio"   # at <bar>[+<offset>] <directive>, offset in whole notes: at 9+1/2
at 12 rit q=50 until 14    # gradual change reaching q=50 at the start of bar 14; also accel
at 17 key d major
at 17 time 6/8
at 21 tuning just tonic=d

## Bars: one line per voice per bar
<bar> <voice>: <events>
12 rh: c5/4 d5/8 e5/8 <c5 e5 g5>/2
12 rh ly: Glo- ri- a_      # lyrics for voice rh in bar 12 (ly2 for verse 2); "-" continues a word, "_" holds a melisma

Events (separated by spaces; each bar must add up exactly to the time signature):
- note: pitch/duration. Pitch = letter a–g, accidental s (sharp), ss, f (flat), ff, then octave (c4 = middle C): c4/4, fs5/8, bf3/2, eff2/1
- duration: /1 /2 /4 /8 /16 /32 /64, dots for dotted values: /4. /8..
- chord: <c4 e4 g4>/2
- rest: r/4 · whole-bar rest: R · invisible spacer: s/4
- tie: c4/2~ (ties every chord note) or <c4~ e4 g4>/2 (one note)
- tuplet: {3:2 c5/8 d5/8 e5/8} (3 in the time of 2)
- grace note: ^d5/16 placed before the main note

Modifiers, written right after the duration, in any order:
- slur: ( starts, ) ends: c4/8( d4/8 e4/8)
- dynamics: !pp !p !mp !mf !f !ff (also !ppp !fff !sf !sfz !fp !rfz)
- hairpins: !< starts a crescendo, !> a diminuendo, !. ends it
- articulations: 'stacc 'ten 'acc 'marc 'ferm 'trill 'mord 'turn 'arp
- tuning offset for this note, in cents: @-14
- expression text: "dolce"

## Editing with ops (edit_score)
- write: {"op":"write","text":"12 rh: c5/1\\n12 lh: <c3 g3>/1"}  upserts bar lines, lyric lines and "at" directives; "12 rh:" with nothing after the colon deletes that line
- header: {"op":"header","text":"title \\"New\\"\\ntempo q=90"}   upserts title/parts/voices/opening key, time, tempo, tuning
- clear: {"op":"clear","from":5,"to":8,"voices":["rh"]}
- insert_bars: {"op":"insert_bars","before":9,"count":4}
- remove_bars: {"op":"remove_bars","from":9,"to":12}
- transpose: {"op":"transpose","from":1,"to":8,"interval":"M2","voices":["rh"]}  intervals: P1 m2 M2 m3 M3 P4 A4 d5 P5 m6 M6 m7 M7 P8, "-" for down; key signatures are not changed
- remove_voice / remove_part: {"op":"remove_voice","voice":"A"}
- replace: {"op":"replace","source":"musica 0.1\\n..."}  the whole score

Ops in one edit apply together or not at all. If a bar doesn't add up, the edit is rejected with the reason.

## Example
${EXAMPLES[0]!.source}`;
