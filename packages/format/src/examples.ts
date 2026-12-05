/**
 * Example scores and blank templates. The examples are original music
 * written for musica, used as test fixtures, templates and agent guidance.
 */
export interface Example {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly source: string;
}

const chorale = `musica 0.1
title "Morning Chorale"
composer "musica examples"

part choir "Choir" instrument=choir staves=2 clefs=treble,bass
voice S choir staff=1 "Soprano"
voice A choir staff=1 "Alto"
voice T choir staff=2 "Tenor"
voice B choir staff=2 "Bass"
key g major
time 4/4
tempo q=72 "Andante"
tuning just tonic=g

1 S: d5/4!mf e5/4 fs5/4 g5/4
1 S ly: Now the morn- ing
1 A: b4/4 c5/4 a4/4 b4/4
1 T: g3/4 g3/4 d4/4 d4/4
1 B: g2/4 c3/4 d3/4 g2/4

2 S: e5/4 e5/4 d5/2'ferm
2 S ly: breaks a- gain,
2 A: b4/4 c5/4 a4/2'ferm
2 T: g3/4 g3/4 fs3/2'ferm
2 B: e3/4 c3/4 d3/2'ferm

3 S: d5/4!< a4/4 b4/4 c5/4!.
3 S ly: all the hills now
3 A: b4/4 fs4/4 g4/4 g4/4
3 T: g3/4 d4/4 e4/4 e4/4
3 B: g2/4 fs2/4 e2/4 c3/4

4 S: b4/4 a4/4 g4/2'ferm
4 S ly: sing for joy.
4 A: g4/4 fs4/4 d4/2'ferm
4 T: d4/4 c4/4 b3/2'ferm
4 B: d3/4 d3/4 g2/2'ferm
`;

const prelude = `musica 0.1
title "Little Prelude"
composer "musica examples"
pickup 1/4

part pno "Piano" instrument=piano staves=2 clefs=treble,bass
voice rh pno staff=1 "Right hand"
voice lh pno staff=2 "Left hand"
key c major
time 3/4
tempo q=96 "Allegretto"

0 rh: g4/4(!mp
0 lh: r/4

1 rh: c5/8 d5/8 e5/4 g5/4
1 lh: c3/4 <e3 g3>/4 <e3 g3>/4

2 rh: f5/4 e5/8 d5/8 c5/4)
2 lh: d3/4 <f3 a3>/4 <f3 a3>/4

at 3 rit q=72 until 4
3 rh: {3:2 b4/8 c5/8 d5/8} e5/4!< g5/4!.
3 lh: g2/4 <f3 g3 b3>/4 <f3 g3 b3>/4

4 rh: c5/2.'ferm!p
4 lh: <c3 g3 c4>/2.'ferm
`;

const blankPiano = `musica 0.1
title "Untitled"

part pno "Piano" instrument=piano staves=2 clefs=treble,bass
voice rh pno staff=1
voice lh pno staff=2
key c major
time 4/4
tempo q=80

1 rh: R
1 lh: R
2 rh: R
2 lh: R
3 rh: R
3 lh: R
4 rh: R
4 lh: R
`;

const blankSatb = `musica 0.1
title "Untitled"

part choir "Choir" instrument=choir staves=2 clefs=treble,bass
voice S choir staff=1 "Soprano"
voice A choir staff=1 "Alto"
voice T choir staff=2 "Tenor"
voice B choir staff=2 "Bass"
key c major
time 4/4
tempo q=72

1 S: R
1 T: R
2 S: R
2 T: R
3 S: R
3 T: R
4 S: R
4 T: R
`;

const blankQuartet = `musica 0.1
title "Untitled"

part vn1 "Violin I" instrument=violin
part vn2 "Violin II" instrument=violin
part va "Viola" instrument=viola
part vc "Violoncello" instrument=cello
voice v1 vn1
voice v2 vn2
voice v3 va
voice v4 vc
key c major
time 4/4
tempo q=100

1 v1: R
1 v2: R
1 v3: R
1 v4: R
2 v1: R
2 v2: R
2 v3: R
2 v4: R
`;

export const EXAMPLES: readonly Example[] = [
  { id: "chorale", title: "Morning Chorale", description: "SATB in closed score, just intonation on G, lyrics and fermatas", source: chorale },
  { id: "prelude", title: "Little Prelude", description: "Piano with a pickup, a triplet, a slur, a hairpin and a ritardando", source: prelude },
];

export const TEMPLATES: readonly Example[] = [
  { id: "piano", title: "Piano", description: "Grand staff, 4/4, four empty bars", source: blankPiano },
  { id: "satb", title: "Choir (SATB)", description: "Soprano and alto on one staff, tenor and bass on the other", source: blankSatb },
  { id: "quartet", title: "String quartet", description: "Two violins, viola and cello", source: blankQuartet },
];
