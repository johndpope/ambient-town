// What a KORG nanoKONTROL Studio is set to and what its panel and the agent
// read back from it. Plain values so settings persist cleanly in localStorage
// and agent tool responses serialize straight to JSON.

export const NANOKONTROL_MODES = ['mixer', 'perform', 'device', 'theory'] as const
export type NanokontrolMode = (typeof NANOKONTROL_MODES)[number]

export const NANOKONTROL_SCENES = [1, 2, 3, 4, 5] as const
export type NanokontrolScene = (typeof NANOKONTROL_SCENES)[number]

export const NANOKONTROL_BANKS = 8
export const NANOKONTROL_BANK_MIN = 0
export const NANOKONTROL_BANK_MAX = NANOKONTROL_BANKS - 1

export interface NanokontrolSettings {
  /** What Scene 1 controls: the mixer (Main + painted sounds), Perform, or the shown channel's devices. */
  mode: NanokontrolMode
  /** The active scene on the hardware (1–5). Scene 1 uses `mode`; Scenes 2–5 forward to MIDI Map. */
  scene: NanokontrolScene
  /** The active bank (0–7): in Mixer mode 0 is Main and 1–7 are painted sounds 1–56. */
  bank: number
  /** Moving a fader or knob in Mixer mode opens the Mix view in the bottom bar. */
  autoShowMixer: boolean
  /** Fader max lands at 0 dB (unity 1.0) instead of +3.5 dB (STRIP_LEVEL_MAX = 1.5). */
  unityCap: boolean
  /**
   * True when hardware buttons are configured as KORG Toggle (as in
   * AftaKNKSFLStudio.nktrl_st_set), sending 127 then 0 on alternating presses.
   * False for Momentary buttons, where only value >= 64 counts as a press.
   */
  toggleButtons: boolean
  /** Blinks the Marker Set LED on every beat while the piece plays. Nothing is heard. */
  beat: boolean
}

export const DEFAULT_NANOKONTROL_SETTINGS: NanokontrolSettings = {
  mode: 'mixer',
  scene: 1,
  bank: 0,
  autoShowMixer: true,
  unityCap: true,
  toggleButtons: true,
  beat: false,
}

function clampBank(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(NANOKONTROL_BANK_MIN, Math.min(NANOKONTROL_BANK_MAX, Math.round(value)))
}

function asScene(value: unknown): NanokontrolScene {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5) {
    return value as NanokontrolScene
  }
  return 1
}

export function nanokontrolSettingsFrom(raw: unknown): NanokontrolSettings {
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_NANOKONTROL_SETTINGS }
  const input = raw as Partial<Record<keyof NanokontrolSettings, unknown>>
  const mode: NanokontrolMode =
    typeof input.mode === 'string' && (NANOKONTROL_MODES as readonly string[]).includes(input.mode)
      ? (input.mode as NanokontrolMode)
      : DEFAULT_NANOKONTROL_SETTINGS.mode
  return {
    mode,
    scene: asScene(input.scene),
    bank: typeof input.bank === 'number' ? clampBank(input.bank) : DEFAULT_NANOKONTROL_SETTINGS.bank,
    autoShowMixer:
      typeof input.autoShowMixer === 'boolean' ? input.autoShowMixer : DEFAULT_NANOKONTROL_SETTINGS.autoShowMixer,
    unityCap: typeof input.unityCap === 'boolean' ? input.unityCap : DEFAULT_NANOKONTROL_SETTINGS.unityCap,
    toggleButtons:
      typeof input.toggleButtons === 'boolean' ? input.toggleButtons : DEFAULT_NANOKONTROL_SETTINGS.toggleButtons,
    beat: typeof input.beat === 'boolean' ? input.beat : DEFAULT_NANOKONTROL_SETTINGS.beat,
  }
}

export interface NanokontrolStripReading {
  index: number
  label: string
  fader: string | null
  knob: string | null
  mute: boolean
  solo: boolean
  rec: boolean
  select: boolean
}

export interface NanokontrolButtonReading {
  id: string
  name: string
  does: string
  lit: boolean
}
