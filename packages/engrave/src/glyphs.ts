/**
 * SMuFL code points and Bravura metrics used by the engraver, in staff
 * spaces. Values come from the SMuFL specification and Bravura's
 * engravingDefaults / glyph bounding boxes (bravura_metadata.json).
 */
export const G = {
  gClef: 0xe050,
  gClef8vb: 0xe052,
  fClef: 0xe062,
  cClef: 0xe05c,
  brace: 0xe000,
  noteheadWhole: 0xe0a2,
  noteheadHalf: 0xe0a3,
  noteheadBlack: 0xe0a4,
  restWhole: 0xe4e3,
  restHalf: 0xe4e4,
  restQuarter: 0xe4e5,
  rest8th: 0xe4e6,
  rest16th: 0xe4e7,
  rest32nd: 0xe4e8,
  rest64th: 0xe4e9,
  flagUp: [0xe240, 0xe242, 0xe244, 0xe246] as const, // 8th, 16th, 32nd, 64th
  flagDown: [0xe241, 0xe243, 0xe245, 0xe247] as const,
  flat: 0xe260,
  natural: 0xe261,
  sharp: 0xe262,
  doubleSharp: 0xe263,
  doubleFlat: 0xe264,
  timeSig0: 0xe080,
  timeSigCommon: 0xe08a,
  timeSigCut: 0xe08b,
  timeSigPlus: 0xe08c,
  dot: 0xe1e7,
  staccatoAbove: 0xe4a2,
  staccatoBelow: 0xe4a3,
  tenutoAbove: 0xe4a4,
  tenutoBelow: 0xe4a5,
  accentAbove: 0xe4a0,
  accentBelow: 0xe4a1,
  marcatoAbove: 0xe4ac,
  marcatoBelow: 0xe4ad,
  fermataAbove: 0xe4c0,
  fermataBelow: 0xe4c1,
  trill: 0xe566,
  mordent: 0xe56d,
  turn: 0xe567,
  dynamic: { p: 0xe520, m: 0xe521, f: 0xe522, r: 0xe523, s: 0xe524, z: 0xe525 } as Record<string, number>,
  metNote: { 1: 0xe1d2, 2: 0xe1d3, 4: 0xe1d5, 8: 0xe1d7, 16: 0xe1d9 } as Record<number, number>,
  metDot: 0xe1e7,
  tuplet0: 0xe880,
};

/** Bravura metrics, staff spaces. */
export const M = {
  staffLine: 0.13,
  stem: 0.12,
  ledger: 0.16,
  ledgerExtension: 0.4,
  beam: 0.5,
  beamSpacing: 0.25,
  thinBarline: 0.16,
  thickBarline: 0.5,
  barlineSeparation: 0.4,
  slurEnd: 0.1,
  slurMid: 0.22,
  hairpin: 0.16,
  stemLength: 3.5,
  noteheadBlack: 1.18,
  noteheadHalf: 1.18,
  noteheadWhole: 1.688,
  /** stemUpSE / stemDownNW anchors of noteheadBlack, y in SMuFL (up) coordinates. */
  stemUpY: 0.168,
  accidental: { [-2]: 1.6, [-1]: 0.9, 0: 0.67, 1: 1.0, 2: 1.0 } as Record<number, number>,
};

export const ch = (cp: number) => String.fromCodePoint(cp);
