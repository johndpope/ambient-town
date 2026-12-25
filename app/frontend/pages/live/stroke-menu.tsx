// The menu of a stroke: a right-click on one, a finger that rests on one
// (`STROKE_HOLD_MS` in `timeline.tsx`), or Chords on the selected stroke's row. What a stroke can be told in one press (backwards,
// muted, gone), what is left to chance about it (`randomize.tsx`: again, how far a
// stroke varies from its sound, how often this one sounds), the chords it
// takes in turn (`stroke-chords.ts`): which chords, in what order, and how
// many passes each lasts, and under them the passes it is coming to
// (`stroke-passes.ts`), which is what the chance and the chords come to.
//
// A stroke that is one of several selected (Shift and a click, `stroke-selection.ts`)
// has the menu of them all where a row can be: Reverse, Quantize, Mute and
// Delete are about every selected stroke, and Merge makes one stroke of them
// (`stroke-merge.ts`). Again, how often it sounds and the chords stay the
// pressed stroke's own.
//
// Split cuts the stroke where the menu was asked for: under the pointer, or
// the finger (`stroke-split.ts`). A menu opened from its cell, with no place
// on the stroke, has Split at the playhead, which is what the key does.
//
// A stroke with a part of it selected (`stroke-range.ts`) has the menu of the
// part: Reverse, Mute, Split and Delete are about the part alone, and Crop,
// Duplicate, Copy and Cut are rows of their own. Again, how often the stroke
// sounds and the chords stay the whole stroke's.
//
// Sound has what opens the stroke's whole sound in a window: Clean audio and
// Pull instrument (`sound-rows.tsx`), as the menu of a sample in the list has
// them.
//
// The passes are cells that each say in a word or two what the stroke plays
// there, passes in a row that play the same as one cell, from the pass the
// stroke's lane is on. A press on a cell plays that pass once beside the
// piece and picks it, and Stay keeps the stroke on the picked pass: it then
// plays that on every pass, until Stay is pressed again while it is lit. The
// cells move on with the piece, and the pick stays on its pass while that is
// shown.
//
// The chords are set a turn at a time: the row of turns says the chords in
// order, a press on one picks it, and a press on a chord of the key puts that
// turn there. The menu stays open while they are set, since each press is
// heard: the stroke takes each change as it is made (the audio of a chord is
// rendered first, so a stroke that is sounding plays what it had until the
// other is there). Meanwhile the menu says what was asked for; whenever the
// stroke's chords change (what was asked arrives, an undo, another hand) and
// whenever an ask ends, taken or not, the menu says what the
// stroke has, so a press never builds on chords the stroke does not play.
//
// The way (`stroke-ways.ts`) comes after the chords: None, which plays the
// stroke as written, Another way, and under each family's line the ways that
// have something different to play on this stroke's notes, each a row of its
// own. With a way on there are How far, Order and Holds, and at the part's end
// a row that brings up Randomize in the bottom bar, where every way is listed
// and drawn (`randomize-way.tsx`). What is listed, and
// the sentence that stands in place of the list where no way can be picked,
// is the model's answer, handed over by the page: the menu holds no rule of
// its own. A press is shown at once and the stroke takes it a moment later,
// once the audio of its passes is made, as with the chords.
// The shell is `context-menu.tsx`.

import { useMemo, useState } from 'react'

import { infoText } from '@kieranklaassen/live-mix/react'

import type { VaryAmounts } from '@/audio/factory-sounds'

import ContextMenu, { MenuCell, MenuCells, MenuItem, MenuNote, MenuSection, type MenuAt } from './context-menu'
import { dragFreeLabel, shortcutLabel } from './keymap'
import { RandomizeSection } from './randomize'
import { SoundRows, type SoundTools } from './sound-rows'
import { MERGE_NEEDS_TWO } from './stroke-merge'
import {
  CHORD_PASS_CHOICES,
  DEFAULT_CHORD_PASSES,
  MAX_STROKE_CHORDS,
  chordChoices,
  chordNameOf,
  chordStepWords,
  chordsRefusal,
  chordsShown,
  ownChordStep,
  sameChords,
  type StrokeChords,
} from './stroke-chords'
import { cellLabel, cellLine, cellTitle, keptOn, keptPlays, passCells, stayRefusal } from './stroke-passes'
import { WAY_HOLD_CHOICES, WAY_ORDERS, wayTurnsRefusal, wayHoldsWords, wayName, wayRow, type WayAsk } from './stroke-ways'
import type { SampleRegion } from './timeline-model'
import { useWayDraft, type StrokeWayShown } from './use-way-draft'

/** What the model says of a stroke's way (`wayShown` in `stroke-ways.ts`), as the page hands it to the menu. */
export type StrokeMenuWay = StrokeWayShown

interface StrokeMenuProps {
  at: MenuAt
  stroke: SampleRegion
  /** How far the factory sounds are moved from their own key, in semitones: chords are named in the piece's key. */
  shift: number
  /** The piece's seed: what a stroke left to chance sounds on is read from it. */
  seed: number
  /** The counted pass the stroke's own lane is on now, 0 the first: the passes shown start there. */
  pass: number
  /** How many asks for this stroke's chords have ended, whether the stroke took them, took them as none of its own, or refused them. */
  asksEnded?: number
  /** Why Again is held, where it is: the stroke's sound is one that does not vary. */
  againHeld?: string
  /** How many strokes are selected with this one, itself among them: with two or more, Reverse, Quantize, Mute, Delete and Merge are about them all. */
  several?: number
  /**
   * A part of the stroke is selected, of this length as it is said ("2 s"): Reverse, Mute, Split and Delete are
   * then about the part, and the menu has Crop, Duplicate, Copy and Cut for it.
   */
  part?: { length: string; onCrop: () => void; onDuplicate: () => void; onCopy: () => void; onCut: () => void }
  onAgain: () => void
  /** Vary: how far each new stroke is from its sound, kind by kind, which Again gives this stroke another variant at. */
  vary: VaryAmounts
  onVary: (amounts: Partial<VaryAmounts>) => void
  /** How often this stroke sounds, as it is now to be: its chance per pass, 0 to 1. */
  onChance: (chance: number) => void
  /** A small screen: Vary and how often the stroke sounds are in its bar, and Randomize here is Again alone. */
  brief?: boolean
  onReverse: () => void
  /** Puts the stroke on the grid, its start and its end: with several selected, each of them. */
  onQuantize: () => void
  /** Why Quantize is held, where it is: the stroke stands on the grid already, or all of the selected ones do. */
  quantizeHeld?: string
  /** The piece is read by tempo and has a grid: only then is there a Quantize row. */
  byTempo?: boolean
  onMute: () => void
  onDelete: () => void
  /** Merge the selected strokes into one. Left out, the menu has no Merge. */
  onMerge?: () => void
  /** Cut the stroke, and each stroke selected with it that the place lies on. Left out, the menu has no Split. */
  onSplit?: () => void
  /** The menu was asked for at a place on the stroke, and Split cuts there; otherwise it cuts at the playhead. */
  splitHere?: boolean
  /** Put the loop brace around the stroke, the strokes selected with it, or the selected part (`loop-selection.ts`). Left out, the menu has no Loop. */
  onLoop?: () => void
  /** Why Loop is held, where it is: the loop is on around exactly this already. */
  loopHeld?: string
  /** Plays what the stroke plays on that counted pass of its lane, once, beside the piece. */
  onHearPass: (pass: number) => void
  /** Keeps the stroke on that counted pass of its lane; null lets it move from pass to pass again. */
  onStay: (pass: number | null) => void
  /** The stroke's chords as they now are to be: undefined for none of its own. */
  onChords: (chords: StrokeChords | undefined) => void
  /** Draws a pattern nobody chose and gives it to the stroke; what it drew, or undefined where the sound has too few chords. */
  onRandom: () => StrokeChords | undefined
  /** The stroke's way, as the model has it. */
  way: StrokeMenuWay
  /** The stroke's way as it is now to be: each part that is said is set (`WayAsk`), and `way: null` takes the way off. */
  onWay: (ask: WayAsk) => void
  /** The menu was asked for its Way part (Find): it opens with that part in view, and the keyboard on the part's lit cell. */
  startsOnWay?: boolean
  /** Brings up Randomize in the bottom bar for this stroke, where every way is listed and drawn. Left out, the menu has no row for it. */
  onEveryWay?: () => void
  /** Clean audio and Pull instrument, which open the stroke's whole sound in a window. Left out, the menu has neither: on a remote both are the main station's to work. */
  sound?: SoundTools
  onClose: () => void
}

/**
 * The chord a new turn starts on: the nearest of the usual moves that the
 * sound can take and the turns do not have yet (a fourth up, a third down, a
 * third up, a fourth down, a step either way, its own), and never the chord
 * of the turn before it.
 */
export function chordToAdd(steps: readonly number[], choices: readonly number[]): number {
  const last = steps[steps.length - 1]
  const order = [3, -2, 2, -3, 1, -1, 0].filter((step) => choices.includes(step) && step !== last)
  return order.find((step) => !steps.includes(step)) ?? order[0] ?? last ?? 0
}

const PASS_NOTE = 'A pass is one time round the loop, or round the sound\'s own lane where Repeats gave it one. Passes are counted from Stop.'

/** The part of the menu Find opens it on, and the cell there that is lit. */
const WAY_PART = '[data-testid="stroke-menu-way"]'
const WAY_LIT = `${WAY_PART} [aria-checked="true"]`

export default function StrokeMenu({ at, stroke, shift, seed, pass, asksEnded = 0, againHeld, several = 1, part, onAgain, vary, onVary, onChance, brief, onReverse, onQuantize, quantizeHeld, byTempo = false, onMute, onDelete, onMerge, onSplit, splitHere = false, onLoop, loopHeld, onHearPass, onStay, onChords, onRandom, way, onWay, startsOnWay = false, onEveryWay, sound, onClose }: StrokeMenuProps) {
  // The rows that are about every selected stroke say how many that is. With a part selected they are about the part.
  const all = several > 1 && !part
  const these = all ? `${several} strokes` : ''
  const ofPart = part ? `the selected part, ${part.length}${several > 1 ? ` of each of ${several} strokes` : ' of this stroke'}` : ''
  // What the menu shows is what was last asked for here: the stroke takes it a moment later, once its audio is made.
  const has = chordsShown(stroke)
  const [draft, setDraft] = useState<StrokeChords>(has)
  const [turn, setTurn] = useState(0)
  // The stroke's chords changed under the menu, or an ask for them ended: it says what the stroke has again.
  const [seen, setSeen] = useState({ has, asksEnded })
  if (!sameChords(seen.has, has) || seen.asksEnded !== asksEnded) {
    setSeen({ has, asksEnded })
    setDraft(has)
  }
  const choices = chordChoices(stroke.sampleId)
  const refusal = chordsRefusal(stroke)
  const picked = Math.min(turn, draft.steps.length - 1)
  const name = (step: number): string => chordNameOf(stroke.sampleId, step, shift) ?? chordStepWords(step)

  const set = (next: StrokeChords) => {
    setDraft(next)
    onChords(next)
  }
  // What the stroke plays, said beside the heading: its chords in order, and how long each lasts.
  const aside = draft.steps.length === 1 ? name(draft.steps[0]) : `${draft.steps.map(name).join(' ')} · every ${draft.every}`
  const everyChoices = CHORD_PASS_CHOICES.includes(draft.every) ? CHORD_PASS_CHOICES : [...CHORD_PASS_CHOICES, draft.every].sort((a, b) => a - b)
  // A stroke with a way has it where chords in turn would be: a second chord and Random are held, and say so.
  const turnsHeld = wayTurnsRefusal(stroke) ?? undefined

  // The way the menu shows is what was last asked for here, as with the chords: the stroke takes it once the audio
  // of its passes is made. The stroke's way changed under the menu, or an ask for it ended: it says what the stroke has.
  const hasWay = stroke.way
  const { wayId, ownShown, order: wayOrder, holds: wayHolds, askedFar, next, unlisted, aside: wayAside, ask: askWay } = useWayDraft(stroke, way, seed, onWay)
  // The passes the stroke is coming to, from the one its lane is on: they move on as the piece does.
  const passes = useMemo(() => passCells(stroke, pass, seed), [stroke, pass, seed])
  // The pass that was pressed here. With none, or once the piece has moved on past it, the picked cell is what the
  // stroke stays on, or else the pass that sounds now.
  const [pressed, setPressed] = useState<number | null>(null)
  const pressedCell = passes.find((cell) => pressed !== null && pressed >= cell.pass && pressed < cell.pass + cell.count)
  const pickedCell = pressedCell ?? passes.find((cell) => cell.kept) ?? passes[0]
  // Said beside the heading: what the stroke stays on, or the pass that sounds now. A stroke that plays the same on every pass has neither.
  const kept = keptPlays(stroke)
  // What a stroke left to chance stays on is not always among the passes it is coming to. With no cell pressed
  // Stay is then about what it stays on all the same: it is lit, no cell is, and a press lets the stroke move.
  const keptUnseen = kept !== null && !pressedCell && !pickedCell.kept
  const lets = pickedCell.kept || keptUnseen
  const keptWords = kept && keptOn(kept, stroke.sampleId, shift)
  const passesAside = kept
    ? keptWords === null
      ? 'stays'
      : `stays on ${keptWords}`
    : passes[0].every
      ? undefined
      : `pass ${passes[0].pass + 1}`

  return (
    <ContextMenu at={at} label={`Stroke ${stroke.name}`} onClose={onClose} testId="stroke-menu" start={startsOnWay ? { part: WAY_PART, control: WAY_LIT } : undefined}>
      {part && (
        <>
          <MenuItem
            label="Crop to the part"
            keys={shortcutLabel('stroke.crop')}
            info={{
              title: 'Crop',
              text: `Keeps ${ofPart}, and takes the rest away: what lies before it and after it goes. The stroke keeps its place, its row and its level, and plays the part of its sound it played there. One undo step.`,
            }}
            onPick={part.onCrop}
            testId="stroke-menu-crop"
          />
          <MenuItem
            label="Duplicate the part"
            keys={shortcutLabel('stroke.duplicate')}
            info={{
              title: 'Duplicate',
              text: `Lays ${ofPart}, down again right after itself, in place of what the stroke had there; the copy is then the part selected, so picked again it goes on. One undo step.`,
            }}
            onPick={part.onDuplicate}
            testId="stroke-menu-duplicate-part"
          />
          <MenuItem
            label="Copy the part"
            keys={shortcutLabel('stroke.copy')}
            info={{
              title: 'Copy',
              text: `Takes ${ofPart}, to paste at the playhead (${shortcutLabel('stroke.paste')}), on the rows it came from. The stroke stays whole.`,
            }}
            onPick={part.onCopy}
            testId="stroke-menu-copy-part"
          />
          <MenuItem
            label="Cut the part"
            keys={shortcutLabel('stroke.cut')}
            info={{
              title: 'Cut',
              text: `Copies ${ofPart}, and takes it off the field: the stroke is left with a gap where it was. One undo step.`,
            }}
            onPick={part.onCut}
            testId="stroke-menu-cut-part"
          />
        </>
      )}
      <MenuItem
        label={part ? 'Reverse the part' : all ? `Reverse ${these}` : stroke.reversed ? 'Play forwards' : 'Reverse'}
        keys={shortcutLabel('stroke.reverse')}
        info={{
          title: 'Reverse',
          text: part
            ? `Turns ${ofPart}, round: it plays the same part of the sound the other way, and the rest of the stroke plays as it did. One undo step.`
            : all
            ? `Turns each of the ${these} selected round: one that plays forwards plays backwards, and one that plays backwards plays forwards again. One undo step.`
            : stroke.reversed
              ? 'Plays this stroke forwards again.'
              : 'Plays this stroke backwards.',
        }}
        onPick={onReverse}
        testId="stroke-menu-reverse"
      />
      {byTempo && (
        <MenuItem
          label={all ? `Quantize ${these}` : 'Quantize'}
          keys={shortcutLabel('stroke.quantize')}
          held={quantizeHeld}
          info={{
            title: 'Quantize',
            text: all
              ? `Puts each of the ${these} selected on the grid as it now stands: its start on the nearest line, and its end on the nearest after that. A sound that plays once keeps its length, and only its start moves. One undo step.`
              : 'Puts this stroke on the grid as it now stands: its start on the nearest line, and its end on the nearest after that. A sound that plays once keeps its length, and only its start moves. One undo step.',
          }}
          onPick={onQuantize}
          testId="stroke-menu-quantize"
        />
      )}
      <MenuItem
        label={part ? 'Mute the part' : `${stroke.muted ? 'Unmute' : 'Mute'}${all ? ` ${these}` : ''}`}
        keys={shortcutLabel('stroke.mute')}
        info={{
          title: part ? 'Mute' : stroke.muted ? 'Unmute' : 'Mute',
          text: part
            ? `Leaves ${ofPart}, out of playback, or lets it sound again where it is muted: the rest of the stroke plays as it did. One undo step.`
            : all
            ? stroke.muted
              ? `Lets the ${these} selected sound again. One undo step.`
              : `Leaves the ${these} selected out of playback. They stay on the field. One undo step.`
            : stroke.muted
              ? 'Lets this stroke sound again.'
              : 'Leaves this stroke out of playback. It stays on the field.',
        }}
        onPick={onMute}
        testId="stroke-menu-mute"
      />
      {onSplit && (
        <MenuItem
          label={part ? 'Split at the ends of the part' : splitHere ? 'Split here' : 'Split at the playhead'}
          // The key cuts at the playhead: it is not said beside a row that cuts somewhere else.
          keys={splitHere && !part ? undefined : shortcutLabel('stroke.split')}
          info={{
            title: 'Split',
            text: part
              ? `Cuts at the two ends of ${ofPart}. Nothing is taken off: the pieces lie end to end and each plays the part of the sound it had, to be moved, faded, muted or deleted by itself. One undo step.`
              : infoText(
              `${all ? `Cuts each of the ${these} selected that lies` : 'Cuts this stroke in two'} ${
                splitHere
                  ? `${all ? 'under' : 'at'} the place the menu was asked for${byTempo ? `, on the nearest grid line (right under the pointer with ${dragFreeLabel()} held or the snap off)` : ''}.`
                  : `${all ? 'under' : 'at'} the playhead.`
              } The pieces lie end to end and each plays the part of the sound it had, to be moved, faded, muted or deleted by itself. One undo step.`,
              splitHere ? `At the playhead: ${shortcutLabel('stroke.split')}.` : undefined,
            ),
          }}
          onPick={onSplit}
          testId="stroke-menu-split"
        />
      )}
      {onLoop && (
        <MenuItem
          label={part ? 'Loop the part' : all ? `Loop ${these}` : 'Loop this stroke'}
          keys={shortcutLabel('loop.toggle')}
          held={loopHeld}
          info={{
            title: 'Loop selection',
            text: infoText(
              part
                ? `Puts the loop brace around ${ofPart}, and switches the loop on: the timeline comes round on that stretch alone.`
                : all
                  ? `Puts the loop brace around the ${these} selected, from where the first starts to where the last ends, and switches the loop on: the timeline comes round on that stretch alone.`
                  : 'Puts the loop brace around this stroke, from its start to its end, and switches the loop on: the timeline comes round on that stretch alone.',
              'Nothing is taken off the field: what lies outside the brace stays where it is and is not heard while the loop is on. A click on the brace, on the ruler, loops the whole piece again. One undo step.',
            ),
          }}
          onPick={onLoop}
          testId="stroke-menu-loop"
        />
      )}
      {onMerge && (
        <MenuItem
          label={all ? `Merge ${these}` : 'Merge'}
          keys={shortcutLabel('stroke.merge')}
          held={all ? undefined : MERGE_NEEDS_TWO}
          info={{
            title: 'Merge',
            text: 'Makes one stroke of the selected strokes: they are rendered to one piece of audio, kept as a take, and one stroke of it stands where they were, sounding as they did. What they share stays live (a line of the field, a channel of the mix); the rest is in the audio. A muted stroke stays. One undo step.',
          }}
          onPick={onMerge}
          testId="stroke-menu-merge"
        />
      )}
      <MenuItem
        label={part ? 'Delete the part' : all ? `Delete ${these}` : 'Delete'}
        keys={shortcutLabel('stroke.delete')}
        info={{
          title: 'Delete',
          text: part
            ? `Takes ${ofPart}, off the field, and leaves a gap where it was. Undo brings it back.`
            : all
              ? `Takes the ${these} selected off the field. Undo brings them back.`
              : 'Takes this stroke off the field. Undo brings it back.',
        }}
        onPick={onDelete}
        testId="stroke-menu-delete"
      />
      {sound && (
        // Of the stroke's whole sound, whatever part of it the stroke plays and however many are selected: the window opens one sound.
        <MenuSection title="Sound" aside={stroke.name} testId="stroke-menu-sound">
          <SoundRows tools={sound} of="stroke" testId="stroke-menu" />
        </MenuSection>
      )}
      <RandomizeSection
        amounts={vary}
        onChange={onVary}
        held={againHeld}
        again={{ onPick: onAgain, testId: 'stroke-menu-again' }}
        chance={{ value: stroke.chance, onChange: onChance }}
        brief={brief}
        testId="stroke-menu-randomize"
      />
      <MenuSection title="Chords" aside={refusal ? undefined : aside} testId="stroke-menu-chords">
        {refusal ? (
          <MenuNote testId="stroke-menu-chords-held">{refusal}</MenuNote>
        ) : (
          <>
            <MenuCells testId="stroke-menu-turns">
              {draft.steps.map((step, index) => (
                <MenuCell
                  key={index}
                  label={name(step)}
                  on={index === picked}
                  info={{
                    title: `Turn ${index + 1}`,
                    text: `The chord this stroke plays ${draft.steps.length === 1 ? 'on every pass' : `on turn ${index + 1} of ${draft.steps.length}`}: ${name(step)}, ${chordStepWords(step)}${step === 0 ? '' : ' from the sound\'s own'}. A press picks this turn, and a chord below then puts it somewhere else.${choices.includes(step) ? '' : ` ${name(step)} is not among the chords this sound is offered: the turn stays there until it is put on one of the chords below.`}`,
                  }}
                  onPick={() => setTurn(index)}
                  testId={`stroke-menu-turn-${index}`}
                />
              ))}
              <MenuCell
                label="+"
                width="w-5"
                held={turnsHeld ?? (draft.steps.length >= MAX_STROKE_CHORDS ? `A stroke takes ${MAX_STROKE_CHORDS} chords in turn at the most.` : choices.length < 2 ? 'This sound has one chord it can be put on.' : undefined)}
                info={{ title: 'Add a turn', text: `Adds a chord after the last: the stroke then plays its chords in turn, one after another, and round again. ${PASS_NOTE}` }}
                onPick={() => {
                  const steps = [...draft.steps, chordToAdd(draft.steps, choices)]
                  setTurn(steps.length - 1)
                  set({ steps, every: draft.steps.length === 1 ? DEFAULT_CHORD_PASSES : draft.every })
                }}
                testId="stroke-menu-turn-add"
              />
              <MenuCell
                label="−"
                width="w-5"
                held={draft.steps.length < 2 ? 'There is one chord: it has no turn to take away.' : undefined}
                info={{ title: 'Take a turn away', text: 'Takes the picked turn out of the list. With one chord left the stroke stays on it.' }}
                onPick={() => {
                  const steps = draft.steps.filter((_, index) => index !== picked)
                  setTurn(Math.max(0, picked - 1))
                  set({ steps, every: steps.length === 1 ? 1 : draft.every })
                }}
                testId="stroke-menu-turn-remove"
              />
            </MenuCells>
            <MenuCells testId="stroke-menu-chord">
              {choices.map((step) => (
                <MenuCell
                  key={step}
                  label={name(step)}
                  on={draft.steps[picked] === step}
                  info={{
                    title: name(step),
                    text: `Puts ${draft.steps.length === 1 ? 'this stroke' : `turn ${picked + 1}`} on ${name(step)}: ${step === 0 ? 'the chord its sound is written on' : `${chordStepWords(step)} from the chord its sound is written on`}, in the key of the piece. The sound is played again on that chord; nothing else about it changes.`,
                  }}
                  onPick={() => set({ ...draft, steps: draft.steps.map((was, index) => (index === picked ? step : was)) })}
                  testId={`stroke-menu-chord-${step}`}
                />
              ))}
            </MenuCells>
            {draft.steps.length > 1 && (
              <MenuCells label="Every" testId="stroke-menu-every">
                {everyChoices.map((every) => (
                  <MenuCell
                    key={every}
                    label={String(every)}
                    on={draft.every === every}
                    info={{ title: `Every ${every === 1 ? 'pass' : `${every} passes`}`, text: `The stroke moves to its next chord every ${every === 1 ? 'pass' : `${every} passes`}. ${PASS_NOTE}` }}
                    onPick={() => set({ ...draft, every })}
                    testId={`stroke-menu-every-${every}`}
                  />
                ))}
                <span className="flex h-5 w-[52px] shrink-0 items-center justify-end px-1.5 text-[10px] text-al-muted">{draft.every === 1 ? 'pass' : 'passes'}</span>
              </MenuCells>
            )}
            <MenuCells testId="stroke-menu-chord-actions">
              <MenuCell
                label="Random"
                held={turnsHeld ?? (choices.length < 2 ? 'This sound has one chord it can be put on.' : undefined)}
                info={{ title: 'Random chords', text: `Draws four chords of the key nobody chose, starting on the sound's own, changing every ${DEFAULT_CHORD_PASSES} passes. Each press draws others; undo goes back to the ones before.` }}
                onPick={() => {
                  const drawn = onRandom()
                  if (!drawn) return
                  setDraft(drawn)
                  setTurn(0)
                }}
                testId="stroke-menu-chords-random"
              />
              <MenuCell
                label="Reset"
                held={stroke.chords || draft.steps.length > 1 || draft.steps[0] !== ownChordStep(stroke) ? undefined : 'This stroke has no chords of its own to take off.'}
                info={{ title: 'Reset chords', text: 'Takes the chords off: the stroke plays the one chord its sound, or its variant, is on, on every pass.' }}
                onPick={() => {
                  const { chords: _chords, ...plain } = stroke
                  setDraft(chordsShown(plain))
                  setTurn(0)
                  onChords(undefined)
                }}
                testId="stroke-menu-chords-reset"
              />
            </MenuCells>
          </>
        )}
      </MenuSection>
      <MenuSection title="Way" aside={wayAside} testId="stroke-menu-way">
        {way.offered.why !== null && <MenuNote testId="stroke-menu-way-held">{way.offered.why}</MenuNote>}
        {(way.offered.why === null || wayId !== null || hasWay !== undefined) && (
          <MenuCells testId="stroke-menu-way-top">
            <MenuCell
              label="None"
              on={wayId === null}
              info={{ title: 'No way', text: 'Plays this stroke as written: the same notes on every pass of its lane. One undo step.' }}
              onPick={() => {
                if (wayId !== null) askWay({ id: null })
              }}
              testId="stroke-menu-way-none"
            />
            {way.offered.why === null && (
              <MenuCell
                label="Another way"
                held={next === undefined ? 'This stroke has no other way to be played: one way alone has two different passes on it.' : undefined}
                info={{
                  title: 'Another way',
                  text: 'Sets the next of the ways listed here, in an order drawn from the seed of the piece, and never the one that is on: pressed again and again it goes through them all. One undo step each.',
                }}
                onPick={() => {
                  if (next !== undefined) askWay({ id: next })
                }}
                testId="stroke-menu-way-another"
              />
            )}
          </MenuCells>
        )}
        {unlisted !== null && (
          <MenuCells testId="stroke-menu-way-own">
            <MenuCell
              label={wayName(unlisted)}
              on
              info={{
                title: wayName(unlisted),
                // The way has nothing different to play on the sound as it is now, or the sound's notes are not here to be read.
                text: way.now?.why ?? 'The way this stroke is played. The notes of its sound are not read here, so the stroke plays the passes the way gave when it was set.',
              }}
              onPick={() => {}}
              testId={`stroke-menu-way-${unlisted}`}
            />
          </MenuCells>
        )}
        {way.offered.families.map((family) => (
          <div key={family.id} role="group" aria-label={family.name} data-testid={`stroke-menu-way-family-${family.id}`}>
            <MenuNote>{family.name}</MenuNote>
            {family.ways.map((each) => (
              <MenuCells key={each.id}>
                <MenuCell
                  label={each.name}
                  on={wayId === each.id}
                  info={{ title: each.name, text: each.words }}
                  onPick={() => {
                    if (wayId !== each.id) askWay({ id: each.id })
                  }}
                  testId={`stroke-menu-way-${each.id}`}
                />
              </MenuCells>
            ))}
          </div>
        ))}
        {wayId !== null && ownShown && way.far.length >= 2 && (
          <MenuCells label="How far" testId="stroke-menu-way-far">
            {way.far.map((cell) => (
              <MenuCell
                key={cell.far}
                label={`${cell.far}%`}
                on={askedFar === undefined ? cell.lit : askedFar === cell.far}
                info={{ title: `How far: ${cell.far}%`, text: `${wayRow(wayId)?.far.words ?? 'How far the way goes.'} The passes are counted anew there. One undo step.` }}
                onPick={() => askWay({ far: cell.far })}
                testId={`stroke-menu-way-far-${cell.far}`}
              />
            ))}
          </MenuCells>
        )}
        {wayId !== null && (
          <>
            {[WAY_ORDERS.slice(0, 2), WAY_ORDERS.slice(2)].map((orders, row) => (
              // Two rows of two: the names of the orders are whole in a menu this wide.
              <MenuCells key={row} label={row === 0 ? 'Order' : '\u00a0'} testId={row === 0 ? 'stroke-menu-way-order' : 'stroke-menu-way-order-more'}>
                {orders.map((order) => (
                  <MenuCell
                    key={order.id}
                    label={order.name}
                    on={wayOrder === order.id}
                    info={{ title: order.name, text: `${order.words} ${PASS_NOTE}` }}
                    onPick={() => {
                      if (wayOrder !== order.id) askWay({ order: order.id })
                    }}
                    testId={`stroke-menu-way-order-${order.id}`}
                  />
                ))}
              </MenuCells>
            ))}
            <MenuCells label="Holds" testId="stroke-menu-way-holds">
              {WAY_HOLD_CHOICES.map((holds) => (
                <MenuCell
                  key={holds}
                  label={String(holds)}
                  on={wayHolds === holds}
                  info={{ title: `Holds ${holds === 1 ? 'one pass' : `${holds} passes`}`, text: wayHoldsWords(holds) }}
                  onPick={() => {
                    if (wayHolds !== holds) askWay({ holds })
                  }}
                  testId={`stroke-menu-way-holds-${holds}`}
                />
              ))}
              <span className="flex h-5 w-[52px] shrink-0 items-center justify-end px-1.5 text-[10px] text-al-muted">{wayHolds === 1 ? 'pass' : 'passes'}</span>
            </MenuCells>
          </>
        )}
        {onEveryWay && (
          <MenuItem
            label="Every way, drawn"
            info={{
              title: 'Every way, drawn',
              text: 'Opens this stroke\'s sound in the bottom bar. Randomize there lists every way of playing with a picture of what it does, also the ways that have nothing to play on this stroke, each saying what it needs.',
            }}
            onPick={onEveryWay}
            testId="stroke-menu-way-every"
          />
        )}
      </MenuSection>
      <MenuSection title="Passes" aside={passesAside} testId="stroke-menu-passes">
        <MenuCells testId="stroke-menu-pass-cells">
          {passes.map((cell, index) => (
            <MenuCell
              // By its place: the cells move on with the piece, and the one a key is on stays the one a key is on.
              key={index}
              label={cellLabel(cell, stroke.sampleId, shift)}
              width="w-20"
              on={cell === pickedCell && !keptUnseen}
              info={{
                title: cellTitle(cell),
                text: `${cellLine(cell, stroke.sampleId, shift)}${cell.kept ? ' It is what the stroke stays on.' : ''} ${
                  !cell.sounds
                    ? 'A press picks it, and there is nothing to hear.'
                    : cell.every
                      ? 'A press plays it once beside the piece, at the preview volume.'
                      : 'A press plays it once beside the piece, at the preview volume, and picks it for Stay.'
                }`,
              }}
              onPick={() => {
                // The last pass of the cell: the pick then holds for as long as any of the cell is still to come.
                setPressed(cell.pass + cell.count - 1)
                if (cell.sounds) onHearPass(cell.pass)
              }}
              testId={`stroke-menu-pass-${cell.pass + 1}`}
            />
          ))}
        </MenuCells>
        <MenuCells testId="stroke-menu-pass-actions">
          <MenuCell
            label="Stay"
            on={lets}
            held={lets ? undefined : (stayRefusal(stroke, pickedCell.pass, seed) ?? undefined)}
            info={{
              title: 'Stay',
              text: 'Keeps this stroke on the picked pass: it then plays what that pass plays on every pass, and sounds on every pass. Pressed again while lit, the stroke moves from pass to pass as before; its chords and how often it sounds are kept for then. One undo step.',
            }}
            onPick={() => onStay(lets ? null : pickedCell.pass)}
            testId="stroke-menu-pass-stay"
          />
        </MenuCells>
      </MenuSection>
    </ContextMenu>
  )
}
