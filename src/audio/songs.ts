/** Original tunes for SHORT CORNER. One token is an eighth note: a note, "-" to hold, "." to rest. */
export interface Song {
  bpm: number;
  /** One chord per bar: root note and quality. */
  chords: string[];
  lead: string[];
  /** Eighth-note bass rhythm: 0 is the root, 5 the fifth, 8 the octave, "." a rest. */
  bass: string;
  arp: 'up' | 'pulse' | 'none';
  drums: { kick: string; snare: string; hat: string };
  leadDuty: number;
  leadGain: number;
}

const bars = (s: string): string[] => s.trim().split(/\s*\|\s*/);

export const SONGS: Record<'title' | 'club' | 'match' | 'tense' | 'final', Song> = {
  title: {
    bpm: 118,
    chords: bars('Am | F | C | G | Am | F | Dm | E | F | G | Em | Am | F | G | C | E'),
    lead: bars(`
      A4 . C5 E5 - D5 C5 . | A4 - F4 A4 C5 - A4 . | G4 . C5 E5 - G5 E5 - | D5 - - B4 G4 - . . |
      A4 . C5 E5 - D5 C5 E5 | F5 - E5 C5 A4 - . . | D5 . F5 A5 - G5 F5 D5 | E5 - - - G#4 - B4 - |
      C5 C5 . A4 C5 - F5 - | D5 D5 . B4 D5 - G5 - | E5 - B4 E5 G5 - F#5 E5 | A5 - - E5 C5 - A4 . |
      F5 - E5 C5 A4 - C5 - | D5 - B4 G4 B4 - D5 - | E5 - G5 - C6 - B5 G5 | G#5 - E5 - B4 - . .`),
    bass: '0 . 0 8 . 0 5 8', arp: 'up', drums: { kick: 'x..x.x..', snare: '..x...x.', hat: 'xxxxxxxx' }, leadDuty: 0.25, leadGain: 0.16,
  },
  club: {
    bpm: 92,
    chords: bars('F | Em | Dm | C | F | G | Em | Am | Dm | G | C | Am | F | Fm | C | G'),
    lead: bars(`
      . . A4 C5 - . E5 - | D5 - B4 - G4 - . . | . . F4 A4 - . C5 - | B4 - G4 - E4 - . . |
      . . A4 C5 - . F5 - | E5 - D5 - B4 - . . | . . G4 B4 - . E5 - | C5 - - - . . . . |
      F5 - E5 D5 - . A4 - | . . B4 D5 - . G5 - | E5 - - C5 - . G4 - | . . A4 C5 - . E5 - |
      C5 - A4 - F4 - . . | C5 - G#4 - F4 - . . | E5 - D5 C5 - . G4 - | B4 - D5 - G4 - . .`),
    bass: '0 . . 0 . 5 . .', arp: 'pulse', drums: { kick: 'x...x...', snare: '..x...x.', hat: '.x.x.x.x' }, leadDuty: 0.5, leadGain: 0.1,
  },
  match: {
    bpm: 140,
    chords: bars('Dm | Dm | A# | C | Dm | Dm | Gm | A | A# | C | Dm | F | Gm | A# | A | A'),
    lead: bars(`
      D4 . D4 F4 . D4 A4 . | G4 F4 . D4 - . . . | A#4 . A#4 D5 . A#4 F4 . | E4 G4 . C5 - . . . |
      D5 . D5 F5 . D5 A4 . | C5 A4 . D5 - . . . | G4 . A#4 D5 . G5 F5 . | E5 - C#5 - A4 - . . |
      F5 - D5 - A#4 - D5 - | E5 - C5 - G4 - C5 - | F5 E5 D5 A4 - . . . | A4 C5 F5 - E5 C5 - . |
      D5 - A#4 - G4 - A#4 - | D5 F5 - D5 A#4 - . . | C#5 - E5 - A5 - G5 E5 | C#5 - - - . . . .`),
    bass: '0 0 8 0 0 5 8 0', arp: 'up', drums: { kick: 'x..xx..x', snare: '..x...x.', hat: 'xxxxxxxx' }, leadDuty: 0.125, leadGain: 0.1,
  },
  tense: {
    bpm: 76,
    chords: bars('Dm | A# | Gm | A'),
    lead: bars('. . . . D5 - - - | . . . . F5 - - - | . . . . D5 - A#4 - | . . . . C#5 - - -'),
    bass: '0 . . . 0 . . 0', arp: 'pulse', drums: { kick: 'x..x....', snare: '........', hat: 'x.x.x.x.' }, leadDuty: 0.5, leadGain: 0.08,
  },
  final: {
    bpm: 126,
    chords: bars('C | G | Am | F | C | G | F | G'),
    lead: bars(`
      E5 - G5 - C6 - G5 - | D5 - G5 - B5 - G5 - | C6 - B5 A5 - . E5 - | F5 - A5 - C6 - . . |
      E5 - G5 - C6 - E6 - | D6 - B5 - G5 - . . | A5 - C6 - F5 - A5 - | G5 - - - B5 - D6 -`),
    bass: '0 . 0 8 . 0 5 8', arp: 'up', drums: { kick: 'x..x.x..', snare: '..x...x.', hat: 'xxxxxxxx' }, leadDuty: 0.25, leadGain: 0.15,
  },
};
