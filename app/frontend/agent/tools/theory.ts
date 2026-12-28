// Discoverable agent/MCP tools for the Theory-First Generative DAW.
// Intentionally NOT added to DIRECT_TOOLS (reached via find_tools + use_tool).

import { SCALES, type ScaleId } from '@/audio/play-tools'
import { THEORY_ROLES, type TheoryRole } from '@/audio/theory-direction'
import type { MutationKind, TheoryIntent } from '@/audio/theory-engine'
import { THEORY_PRESETS } from '@/audio/theory-presets'

import { boolean, choice, fail, integer, number, object, string, type AgentTool } from '../tool'

function asResult(value: unknown): unknown {
  if (
    value &&
    typeof value === 'object' &&
    'error' in value &&
    typeof (value as { error: unknown }).error === 'string'
  ) {
    fail((value as { error: string }).error)
  }
  return value
}

export const theoryTools: readonly AgentTool[] = [
  {
    name: 'get_theory_state',
    title: 'Read theory direction and modal gravity',
    description:
      'Returns the active Astra album direction summary, modal gravity (mode, pedal, common tones, harmonic rhythm), the 7 role layers and mapped sounds, avoid-list checks, pending legal mutation proposals, and whether the right-hand Theory push-pop pane is open.',
    area: 'performing',
    readOnly: true,
    input: object({}),
    run: (_args, host) => asResult(host.getTheoryState()),
  },
  {
    name: 'set_theory_direction',
    title: 'Load or clear an Astra album direction',
    description: `Loads one of the bundled Thomas Newman Astra direction_*.json presets (${THEORY_PRESETS.map((p) => p.id).join(', ')}), imports a raw Astra direction JSON object, clears theory state (clear: true), or opens/closes the right-hand Theory push-pop navigation pane (openPane).`,
    area: 'performing',
    input: object({
      preset: string(`Bundled preset id or album name: ${THEORY_PRESETS.map((p) => p.id).join(', ')}.`),
      direction: {
        type: 'object',
        description:
          'Raw Astra direction_*.json object (wrapped { album_direction, sample_anchors } or unwrapped album_direction).',
      },
      clear: boolean('True to clear the active theory direction.'),
      openPane: boolean(
        'True to open the right-hand Theory push-pop navigation pane, false to close it.',
      ),
    }),
    run: (args: { preset?: string; direction?: unknown; clear?: boolean; openPane?: boolean }, host) => {
      if (args.clear && (args.preset !== undefined || args.direction !== undefined)) {
        fail('Pass clear: true alone, or pass preset / direction instead.')
      }
      if (args.preset !== undefined && args.direction !== undefined) {
        fail('Pass either preset or direction, not both.')
      }
      return asResult(host.setTheoryDirection(args))
    },
  },
  {
    name: 'set_theory_gravity',
    title: 'Shift mode, bass pedal, or soft constraint',
    description:
      'Changes the active modal gravity (mode label such as "Eb phrygian" or root + scale), bass pedal (note name such as "Eb" or pitch class 0-11), or softConstraint flag. Updates ScaleLock and persists in ScoreDocument.meta.theory as one undo step.',
    area: 'performing',
    input: object({
      mode: string('Mode label like "Eb minor", "Eb dorian", or "Eb phrygian".'),
      root: integer('Pitch class 0 (C) to 11 (B).', { minimum: 0, maximum: 11 }),
      scale: choice(
        'Scale id.',
        SCALES.map((s) => s.id),
      ),
      pedal: {
        anyOf: [
          { type: 'string', description: 'Bass pedal note name (e.g. "Eb", "Bb", "F#").' },
          { type: 'integer', minimum: 0, maximum: 11, description: 'Bass pedal pitch class 0-11.' },
        ],
      },
      softConstraint: boolean('True keeps theory as soft gravity; false allows free overrides.'),
    }),
    run: (
      args: {
        mode?: string
        root?: number
        scale?: ScaleId
        pedal?: string | number
        softConstraint?: boolean
      },
      host,
    ) => asResult(host.setTheoryGravity(args)),
  },
  {
    name: 'assign_theory_role',
    title: 'Assign a sound to one of the 7 role layers',
    description:
      'Overrides which of the 7 role layers (bed, keys, pluck, lead, bass, perc, atmosphere) a sound belongs to, or pass null to restore auto-detection.',
    area: 'performing',
    input: object(
      {
        soundId: integer('The sound id (sampleId) to assign.'),
        role: {
          anyOf: [{ type: 'string', enum: [...THEORY_ROLES] }, { type: 'null' }],
          description: 'Target role layer, or null to restore auto-inference.',
        },
      },
      ['soundId', 'role'],
    ),
    run: (args: { soundId: number; role: TheoryRole | null }, host) =>
      asResult(host.assignTheoryRole(args)),
  },
  {
    name: 'apply_theory_intent',
    title: 'Apply an intent across the 7 role layers',
    description:
      'Resolves a natural-language phrase (such as "thicken the bed", "mutate me, make it less sparse", "go darker", "pull the pluck", "isolate lead") or structured density/mood/motion/isolateRole intent atomically across all 7 role layers, PerformRig dials, ScaleLock, and ChordSetup.',
    area: 'performing',
    input: object({
      phrase: string('Natural-language intent phrase.'),
      density: choice('Ensemble density.', ['sparse', 'normal', 'thick']),
      mood: choice('Modal and tonal mood.', ['darker', 'warmer', 'unease', 'tenderness']),
      motion: choice('Loop motion behavior.', ['swell', 'fade', 'hold', 'drift']),
      isolateRole: {
        anyOf: [{ type: 'string', enum: [...THEORY_ROLES] }, { type: 'null' }],
        description: 'Isolate one role layer, or null to restore all roles.',
      },
    }),
    run: (args: TheoryIntent, host) => asResult(host.applyTheoryIntent(args)),
  },
  {
    name: 'mutate_theory',
    title: 'Propose, accept, reject, or cycle legal mutations',
    description:
      'Runs the seed-reproducible Mutation Engine against the active Astra direction. Action "propose" lists ranked legal moves; "accept" applies the top move (or moveId/kind) in one undo step; "reject" dismisses a move; "next" advances the cursor.',
    area: 'performing',
    input: object({
      action: choice('Mutation action (default "propose").', [
        'propose',
        'accept',
        'reject',
        'next',
      ]),
      moveId: string('Specific proposal id to accept or reject.'),
      kind: choice('Pick a proposal by mutation kind when accepting.', [
        'mode_shift',
        'pedal_shift',
        'progression_shift',
        'ostinato_drift',
        'density_swell',
        'density_thin',
      ]),
    }),
    run: (
      args: {
        action?: 'propose' | 'accept' | 'reject' | 'next'
        moveId?: string
        kind?: MutationKind
      },
      host,
    ) => asResult(host.mutateTheory(args)),
  },
  {
    name: 'propose_theory_ghost',
    title: 'Propose a ghost stroke for a theory role layer',
    description:
      'Picks the best matching sound for one of the 7 role layers (preferring local album-kit stems, then loaded sounds, then factory sounds) and places a ghost stroke proposal in that role\'s depth band on the paint field.',
    area: 'performing',
    input: object(
      {
        role: choice('Target role layer.', [...THEORY_ROLES]),
        note: string('Optional one-line note shown on the ghost stroke.'),
        startSec: number('Optional start time in seconds.', { minimum: 0 }),
      },
      ['role'],
    ),
    run: (args: { role: TheoryRole; note?: string; startSec?: number }, host) =>
      asResult(host.proposeTheoryGhost(args)),
  },
]
