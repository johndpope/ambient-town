# PRD: Theory-First Generative DAW for Ambient Town

## 1. Vision
A loop-centric, intent-driven music instrument where Thomas Newman-style modal theory acts as living gravity — not a score. The endgame is evocative music produced through mutation and layer performance, driven directly by raw Astra `direction_*.json` album analysis files, not manual track editing.

## 2. Core Principles
- **The loop is the clock.** Everything — mutation, layer changes, harmonic drift — happens in loop/bar time.
- **Theory is gravity, not a cage.** Modes (e.g. Eb minor, Eb dorian, Eb phrygian), pedals, and common tones pull; the system can drift and recalibrate rather than snap back.
- **One intent, many actions.** `"Mutate me, make it less sparse"` resolves atomically across the seven role layers, `PerformRig` dials, `ScaleLock`, and Lilt `ChordEngine`. The user never has to hunt individual stems.
- **Layers are voices, not tracks.** Toggling, isolating, and mutating roles is composition. The song emerges from which voices are breathing.
- **Single source of truth.** Theory state lives in `ScoreDocument.meta.theory` so `.ambient` save/load, undo/redo, station sync, and MCP tools never drift apart.

## 3. Architecture

### 3.1 Theory State (`ScoreDocument.meta.theory`)
Persisted JSON derived directly from raw Astra `direction_*.json` documents (wrapped `{ album_direction, sample_anchors, ... }` or unwrapped `album_direction`):
- `typical_modes`, `characteristic_progressions`, `harmonic_rhythm_bars`
- `typical_dynamic_arc`, `articulation_feel`, `recommended_elements`, `avoid` list
- `role_guidance` per core layer (`bed`, `keys`, `pluck`, `lead`, `bass`, `perc`), with `atmosphere` synthesized cleanly from `recommended_elements` (`pads_drones_atmosphere`) and producer resonance guidance when not explicitly present
- `music_theory`: `modal_system`, `harmonic_syntax`, `chord_color_palette`, `voicing_and_voice_leading`, `rhythmic_and_metric_grammar`, `counterpoint_and_register_plan`
- `sample_anchors`: optional measured tempo, pitch-class, bass-pedal stability, and flux telemetry from the reference album cues
- Live session cursor: active `mode` (`ScaleLock`), `pedalPc`, `previousMode` (for common-tone readout), `softConstraint`, `density`, `mood`, `motion`, `isolatedRole`, `roleOverrides`, `roleSettings`, `mutationCursor`, `rejectedMutationIds`, `history`, `lastIntentSummary`.

Six Newman album presets are bundled directly from the raw Astra outputs (`road-to-perdition`, `finding-nemo`, `green-mile`, `american-beauty`, `shawshank-redemption`, `wall-e`), and any custom `direction_*.json` can be imported or dropped into the Theory pane.

### 3.2 Hybrid Audio Response
- **Pitch-mutable live voices** (`ScaleLock`, Lilt `ChordEngine`, Note Makers, Factory sounds) respond immediately to mutated modes (including Phrygian), pedal shifts, characteristic progressions, and common-tone voicings.
- **Recorded WAV stems** (e.g. KONTRA Kontakt renders) respond cleanly without destructive pitch-warping via bar-quantized `PerformRig` role morphs (in/out), Energy/Space/Tone dials, per-stroke gain delta, and pass-chance density — while still tracking role assignments and avoid-list warnings.

### 3.3 Seven Role Layers
| Role | Recommended Libraries | Stroke & Performance Behaviour |
| --- | --- | --- |
| `bed` | Spitfire Chamber Strings, Ólafur Arnalds Evolutions, LCO Textures | Sustained, common-tone retention, inner chromatic movement |
| `keys` | Noire Felt, Piano Colors | Sparse, incomplete chords, negative space |
| `pluck` | Heavyocity Scoring Guitars 2, Evolution Flatpick 6, Hearth & Hollow | Broken intervals, offset attacks, dry |
| `lead` | Spitfire Symphonic Woodwinds, Solo Violin | Long cantilena, delayed resolution |
| `bass` | Low Chamber / Symphonic Strings | Single pedal, silence between arrivals |
| `perc` | True Strike, Spitfire HZ02 | Muted, irregular, no backbeat |
| `atmosphere` | eDNA Earth, Stratus, Arkhis, Straylight | Faint, extends acoustic resonance only |

Sounds are auto-classified from filenames/kinds via `inferSoundRole`, and any sound can be reassigned across the seven roles in the Role Detail view (`roleOverrides`).

### 3.4 Intent Command Layer (v1)
Deterministic, offline, seed-reproducible TypeScript grammar (`app/frontend/audio/theory-engine.ts`) resolving phrases and buttons to atomic parameter bundles:
- **Density:** `sparse` / `normal` / `thick`
- **Mood:** `darker` / `warmer` / `unease` / `tenderness`
- **Motion:** `swell` / `fade` / `hold` / `drift`
- **Focus:** isolate one role (or release isolation)
- **Role actions:** e.g. `"thicken the bed"`, `"pull the pluck"`, `"bring in keys"`, `"soften perc"`

Each intent writes `THEORY_META`, `KEY_META`, `CHORDS_META`, and stroke gain/chance edits in a single undoable `ScoreDocument` transaction, and dispatches role in/out and dial changes through `PerformRig`.

### 3.5 Mutation Engine
Seed-reproducible proposal engine (`transport.seed`) generating ranked legal moves grounded in the active Astra direction:
- `mode_shift`: move to a sibling mode in `typical_modes`, favoring maximum common-tone retention.
- `pedal_shift`: shift bass pedal across candidates from `sample_anchors`, slash basses, and tonic/5th/mediant.
- `progression_shift`: apply one of `characteristic_progressions` directly to Lilt `ChordEngine`.
- `ostinato_drift`: adjust pluck/bed pass chance and enable chord drift.
- `density_swell` / `density_thin`: step density along `typical_dynamic_arc`.

Every proposal reports retained common tones, avoid-list clearance, and exact bundle diff.

### 3.6 UI: Theory Strip + Right-Hand Push-Pop Navigation Pane
- **Theory Strip** (`theory-strip.tsx`): compact single-row strip above the paint field showing active album direction, mode selector, pedal badge/cycle, common-tone pills, harmonic rhythm readout, quick intent chips (`Sparse`, `Normal`, `Thick`, `Darker`, `Warmer`, `Drift`), **Mutate**, and **Theory ›**.
- **Right-Hand Push-Pop Navigation Pane** (`theory-nav-pane.tsx`, toggled with `Shift+T` or **Theory**): adopts the sliding `.navpage` navigation stack pattern from `neuron-explorer` (`root` → `role:<id>` / `direction` / `mutations`, with `‹ Theory` back button and `Esc` to pop):
  - **Root:** Direction preset/import, Modal Gravity controls, 7 Role Layers (toggle/isolate/drill in), Intent command input + chips, Mutation card (Accept/Next/Reject/All moves), and Astra Direction link with avoid-warning badge.
  - **Role Detail:** Astra `role_guidance`, `counterpoint_and_register_plan`, recommended libraries, role gain/chance controls, and mapped sounds with per-sound role reassignment.
  - **Astra Direction:** `producer_direction`, `articulation_feel`, clickable `characteristic_progressions`, `roman_grammar`, `voicing_and_voice_leading`, live `avoid` compliance list, and `sample_anchors` telemetry table.
  - **Mutations:** Full ranked proposal queue with Accept/Reject and accepted mutation history.

### 3.7 Agent / MCP Surface
Six discoverable tools (registered in `AGENT_TOOLS` and `find_tools`, keeping `DIRECT_TOOLS` within the 40-tool / 70 KB budget):
- `get_theory_state`
- `set_theory_direction`
- `set_theory_gravity`
- `assign_theory_role`
- `apply_theory_intent`
- `mutate_theory`

All controls carry `infoProps` entries, and all tools/shortcuts/commands have rows in `coverage.ts` and `station-routes.ts`.

## 4. What Stays Unchanged
Painting gesture, loops, Age/Seed drift, Vibe, Repeats, export, 24-row spatial depth within roles, MIDI/Push/nanoKONTROL/Link hardware input, and existing `.ambient` sessions with no `meta.theory`.

## 5. Non-Goals
- No traditional timeline or sheet-music structure view.
- No per-stem manual toggling as the primary interaction.
- No rigid dominant-to-tonic cadences or trailer-style impacts (monitored via the `avoid` list).

## 6. Milestones (All Shipped on Branch `theory-first-generative-daw`)
1. Phrygian mode added to `SCALES` and `CHORD_SCALES` + raw Astra JSON preset bundle (6 Newman albums).
2. Pure theory direction normalizer (`theory-direction.ts`) + deterministic intent & mutation engine (`theory-engine.ts`).
3. `THEORY_META` persistence + single-transaction `applyTheoryBundle` in `Arrangement`.
4. Compact Theory Strip + Right-Hand Push-Pop Navigation Pane (`neuron-explorer` stack pattern).
5. Discoverable Agent/MCP tools (`tools/theory.ts`), `coverage.ts`, `station-routes.ts`, and generated `docs/agent-native.md`.
6. Unit, tool, and jsdom UI tests (including `undescribedControls`), `npm run check`, `npm test`, and `npm run standalone`.
