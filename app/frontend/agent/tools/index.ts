// Every tool the app gives an agent, in the order a person would learn the
// app: look around, make sounds, paint, mix, shape, play, perform, record.
//
// A model is not handed all of them: the agent window's gets the few most
// work takes and finds the rest with `find_tools` (`../window-tools.ts`).

import type { AgentTool, ToolArea } from '../tool'
import { deviceTools } from './devices'
import { findingTools } from './finding'
import { generatingTools } from './generating'
import { handTools } from './hand'
import { ioTools } from './io'
import { keptExportTools } from './kept-exports'
import { listeningTools } from './listening'
import { previewTools } from './previews'
import { recordTools } from './record'
import { instrumentTools } from './instruments'
import { walkTools } from './walk'
import { recordMoreTools } from './record-more'
import { makingTools } from './making'
import { mappingTools } from './mapping'
import { markerTools } from './markers'
import { mixTools } from './mix'
import { noteMakerTools } from './note-makers'
import { notesTools } from './notes'
import { patchTools } from './patches'
import { performTools } from './perform'
import { playingTools } from './playing'
import { proposalTools } from './proposals'
import { publishTools } from './publish'
import { nanokontrolTools } from './nanokontrol'
import { pushTools } from './push'
import { sessionTools } from './session'
import { sharingTools } from './sharing'
import { sketchTools } from './sketches'
import { stationTools } from './stations'
import { soundcloudTools } from './soundcloud'
import { soundTools } from './sounds'
import { strokeTools } from './strokes'
import { theoryTools } from './theory'
import { transportTools } from './transport'
import { visualTools } from './visuals'

export const AGENT_TOOLS: readonly AgentTool[] = [
  ...sessionTools,
  ...sharingTools,
  ...stationTools,
  ...findingTools(() => ({ tools: AGENT_TOOLS, areas: TOOL_AREAS })),
  ...notesTools,
  ...transportTools,
  ...markerTools,
  ...soundTools,
  ...makingTools,
  ...generatingTools,
  ...patchTools,
  ...strokeTools,
  ...proposalTools,
  ...sketchTools,
  ...handTools,
  ...visualTools,
  ...mixTools,
  ...listeningTools,
  ...previewTools,
  ...deviceTools,
  ...instrumentTools,
  ...walkTools,
  ...playingTools,
  ...noteMakerTools,
  ...performTools,
  ...theoryTools,
  ...ioTools,
  ...recordTools,
  ...recordMoreTools,
  ...soundcloudTools,
  ...publishTools,
  ...keptExportTools,
  ...mappingTools,
  ...pushTools,
  ...nanokontrolTools,
]

const byName = new Map(AGENT_TOOLS.map((tool) => [tool.name, tool]))

export function agentTool(name: string): AgentTool | undefined {
  return byName.get(name)
}

export const TOOL_AREAS: readonly { id: ToolArea; label: string }[] = [
  { id: 'session', label: 'Session' },
  { id: 'transport', label: 'Transport and history' },
  { id: 'sounds', label: 'Sounds' },
  { id: 'making', label: 'Making sounds' },
  { id: 'patches', label: 'Presets and chains' },
  { id: 'strokes', label: 'Painting' },
  { id: 'mix', label: 'Mixing' },
  { id: 'devices', label: 'Instrument and effects' },
  { id: 'playing', label: 'Playing' },
  { id: 'performing', label: 'Performing' },
  { id: 'input', label: 'Input, MIDI and export' },
]
