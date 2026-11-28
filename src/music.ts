// Absolute MIDI notes: bass, chord voicing, and one four-bar melody per key.
export const TRACKS = [
  {
    name:'Starship Cadet', bpm:108, scale:[0,2,4,5,7,9,11],
    bars:[
      {root:33, chord:[57,60,64,69], lead:[[0,76,3],[4,79,2],[7,81,4],[13,76,2]]}, // Am
      {root:29, chord:[53,57,60,64], lead:[[1,77,3],[6,76,3],[11,72,4]]}, // Fmaj7
      {root:36, chord:[55,59,60,64], lead:[[0,76,4],[6,79,3],[10,83,2],[13,84,3]]}, // Cmaj7
      {root:31, chord:[55,59,62,69], lead:[[1,83,4],[7,81,3],[12,79,2]]}, // G(add9)
    ],
  },
  {
    name:'Hyperdrive Pulse', bpm:121, scale:[1,2,4,6,8,9,11],
    bars:[
      {root:30, chord:[54,57,61,66], lead:[[0,73,3],[4,78,3],[9,81,3],[13,80,2]]}, // F#m
      {root:26, chord:[54,57,61,62], lead:[[0,78,4],[6,76,2],[10,74,4]]}, // Dmaj7
      {root:33, chord:[57,61,64,69], lead:[[0,76,2],[3,81,3],[8,85,4],[14,81,2]]}, // A
      {root:28, chord:[52,56,59,64], lead:[[2,80,4],[8,83,2],[12,76,3]]}, // E
    ],
  },
] as const
export const TRACK_NAMES = TRACKS.map(t=>t.name)
