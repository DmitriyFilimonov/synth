/**
 * Проверяет provenance и stationary/modulated pairs после carrier search.
 * Метрики считает общий structural gate; этот audit читает только compact
 * histories и canonical savedCandidate keys.
 */
import type { NativeStructuralProposalOrigin } from './native-structural-beam';
import type { QuadratureEnvelopeConfig } from '../synth';
import {
  structuralAtomShapeKey,
  type StructuralAtomShape,
} from './structural-atom';

interface CarrierHistoryEntry {
  candidateKey: string;
  parentKey: string;
  depth: number;
  origin: NativeStructuralProposalOrigin | null;
  slot: number;
  shape: StructuralAtomShape;
}

/** Одна сохранённая compact history и identity фактического saved winner. */
export interface CarrierModulationBranchInput {
  branch: 'beam' | 'width1';
  history: unknown;
  savedCandidateKey: string | null;
}

/** Вход дополнительного gate четырёх сидов. */
export interface CarrierModulationAuditInput {
  baseGatePass: boolean;
  baseGateWarnings: number;
  runs: Array<{
    seed: number;
    beam: CarrierModulationBranchInput;
    width1: CarrierModulationBranchInput;
  }>;
}

/** Результат проверки одной ветви. */
export interface CarrierModulationBranchAudit {
  branch: 'beam' | 'width1';
  pass: boolean;
  exactCandidates: number;
  stationaryControls: number;
  modulatedCandidates: number;
  pairedCarriers: number;
  savedModulated: boolean;
  reasons: string[];
}

/** Итог provenance gate, отдельный от численного structural gate. */
export interface CarrierModulationAudit {
  pass: boolean;
  modulatedSavedBeamSeeds: number;
  runs: Array<{
    seed: number;
    beam: CarrierModulationBranchAudit;
    width1: CarrierModulationBranchAudit;
  }>;
  reasons: string[];
}

type UnknownRecord = Record<string, unknown>;

/** Читает object без null и массивов. */
function record(value: unknown, label: string): UnknownRecord {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new Error(`${label} must be an object`);
  }
  return value as UnknownRecord;
}

/** Читает строку compact history. */
function text(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string`);
  }
  return value;
}

/** Читает конечное число. */
function numberField(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be finite`);
  }
  return value;
}

/** Читает целое число в заданных границах. */
function integer(
  value: unknown,
  label: string,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new Error(
      `${label} must be an integer in ${minimum}..${maximum}`,
    );
  }
  return value;
}

/** Читает один числовой массив квадратур. */
function numberArray(value: unknown, label: string): number[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array`);
  }
  return value.map((entry, index) =>
    numberField(entry, `${label}[${index}]`),
  );
}

/** Читает optional quadrature и оставляет нормы общему validator. */
function quadrature(
  value: unknown,
  label: string,
): QuadratureEnvelopeConfig | undefined {
  if (value === undefined) {
    return undefined;
  }
  const raw = record(value, label);
  return {
    times: numberArray(raw.times, `${label}.times`),
    sine: numberArray(raw.sine, `${label}.sine`),
    cosine: numberArray(raw.cosine, `${label}.cosine`),
  };
}

/** Читает полную K1-форму вместе с optional modulation. */
function shape(value: unknown, label: string): StructuralAtomShape {
  const raw = record(value, label);
  if (typeof raw.hardStop !== 'boolean') {
    throw new Error(`${label}.hardStop must be boolean`);
  }
  const modulation = quadrature(
    raw.quadrature,
    `${label}.quadrature`,
  );
  const parsed: StructuralAtomShape = {
    freqBase: numberField(raw.freqBase, `${label}.freqBase`),
    freqStart: numberField(raw.freqStart, `${label}.freqStart`),
    oscDuration: numberField(raw.oscDuration, `${label}.oscDuration`),
    oscSlope: numberField(raw.oscSlope, `${label}.oscSlope`),
    ampDuration: numberField(raw.ampDuration, `${label}.ampDuration`),
    ampEndLevel: numberField(raw.ampEndLevel, `${label}.ampEndLevel`),
    ampSlope: numberField(raw.ampSlope, `${label}.ampSlope`),
    delaySamples: integer(
      raw.delaySamples,
      `${label}.delaySamples`,
      0,
      22050,
    ),
    attackSamples: integer(
      raw.attackSamples,
      `${label}.attackSamples`,
      0,
      22050,
    ),
    hardStop: raw.hardStop,
    ...(modulation === undefined ? {} : { quadrature: modulation }),
  };
  structuralAtomShapeKey(parsed);
  return parsed;
}

/** Читает строго один depth-1 K1 history entry. */
function historyEntry(
  value: unknown,
  label: string,
): CarrierHistoryEntry {
  const raw = record(value, label);
  const proposal = record(raw.proposal, `${label}.proposal`);
  if (
    !Array.isArray(proposal.slots) ||
    !Array.isArray(proposal.shapes) ||
    integer(raw.groupSize, `${label}.groupSize`, 1, 1) !== 1 ||
    proposal.slots.length !== 1 ||
    proposal.shapes.length !== 1
  ) {
    throw new Error(`${label} must contain exactly one K1 proposal`);
  }
  const origin = text(
    proposal.origin,
    `${label}.proposal.origin`,
  ) as NativeStructuralProposalOrigin;
  return {
    candidateKey: text(raw.candidateKey, `${label}.candidateKey`),
    parentKey: text(raw.parentKey, `${label}.parentKey`),
    depth: integer(raw.depth, `${label}.depth`, 1, 1),
    origin,
    slot: integer(
      proposal.slots[0],
      `${label}.proposal.slots[0]`,
      0,
      49,
    ),
    shape: shape(proposal.shapes[0], `${label}.proposal.shapes[0]`),
  };
}

/** Возвращает identity stationary control без fitted коэффициентов. */
function controlIdentity(entry: CarrierHistoryEntry): string {
  return JSON.stringify([
    entry.parentKey,
    entry.slot,
    structuralAtomShapeKey({
      ...entry.shape,
      quadrature: undefined,
    }),
  ]);
}

/** Добавляет причину отказа один раз. */
function addReason(reasons: string[], reason: string): void {
  if (!reasons.includes(reason)) {
    reasons.push(reason);
  }
}

/** Возвращает пустой failed audit после повреждённой history. */
function malformedBranch(
  branch: 'beam' | 'width1',
  error: unknown,
): CarrierModulationBranchAudit {
  return {
    branch,
    pass: false,
    exactCandidates: 0,
    stationaryControls: 0,
    modulatedCandidates: 0,
    pairedCarriers: 0,
    savedModulated: false,
    reasons: [error instanceof Error ? error.message : String(error)],
  };
}

/**
 * Проверяет лимит восьми K1 и полные stationary/modulated pairs.
 *
 * @param input - Compact history и canonical savedCandidate key
 * @returns Число пар, saved modulation и все причины отказа
 * @remarks Каждая форма без quadrature обязана иметь ровно одну форму с
 *   quadrature при том же parent, slot и остальных полях, и наоборот.
 *   Повреждённая history не пробрасывает ошибку парсинга наружу: ветвь
 *   получает `pass: false`, нулевые счётчики и причину отказа. Пустой
 *   savedCandidateKey допустим и означает, что saved winner не модулирован.
 */
export function auditCarrierModulationBranch(
  input: CarrierModulationBranchInput,
): CarrierModulationBranchAudit {
  let entries: CarrierHistoryEntry[];
  try {
    if (!Array.isArray(input.history)) {
      throw new Error('history must be an array');
    }
    entries = input.history.map((entry, index) =>
      historyEntry(entry, `history[${index}]`),
    );
  } catch (error) {
    return malformedBranch(input.branch, error);
  }
  const reasons: string[] = [];
  const controls = entries.filter(
    (entry) => entry.shape.quadrature === undefined,
  );
  const modulated = entries.filter(
    (entry) => entry.shape.quadrature !== undefined,
  );
  if (entries.length > 8) {
    addReason(reasons, 'exact candidate count exceeds 8');
  }
  if (
    entries.some((entry) => entry.origin !== 'carrier-modulation')
  ) {
    addReason(
      reasons,
      'history contains missing or non-carrier proposal origin',
    );
  }
  if (
    new Set(entries.map((entry) => entry.candidateKey)).size !==
    entries.length
  ) {
    addReason(reasons, 'history contains duplicate candidate keys');
  }
  const identities = new Set(entries.map(controlIdentity));
  let pairedCarriers = 0;
  for (const identity of identities) {
    const controlCount = controls.filter(
      (entry) => controlIdentity(entry) === identity,
    ).length;
    const modulatedCount = modulated.filter(
      (entry) => controlIdentity(entry) === identity,
    ).length;
    if (controlCount === 1 && modulatedCount === 1) {
      pairedCarriers += 1;
    } else {
      addReason(
        reasons,
        `incomplete or duplicate carrier pair ${identity}`,
      );
    }
  }
  let savedModulated = false;
  if (input.savedCandidateKey !== null) {
    const saved = entries.find(
      (entry) => entry.candidateKey === input.savedCandidateKey,
    );
    if (saved === undefined) {
      addReason(reasons, 'saved candidate is absent from history');
    } else {
      savedModulated =
        saved.origin === 'carrier-modulation' &&
        saved.shape.quadrature !== undefined;
    }
  }
  return {
    branch: input.branch,
    pass: reasons.length === 0,
    exactCandidates: entries.length,
    stationaryControls: controls.length,
    modulatedCandidates: modulated.length,
    pairedCarriers,
    savedModulated,
    reasons,
  };
}

/**
 * Объединяет structural metric gate с modulation provenance четырёх сидов.
 *
 * @param input - Общий gate, число warnings и histories обеих ветвей
 * @returns PASS только при валидных парах и минимум трёх saved beam с
 *   реальной quadrature
 * @remarks Требует ровно четыре уникальных сида, успешный базовый gate без
 *   warnings и валидные истории beam и width 1. Считает только фактический
 *   canonical savedCandidateKey: наличие modulation среди предложенных
 *   кандидатов само по себе не засчитывает сид. Метрики здесь не считаются.
 */
export function auditCarrierModulation(
  input: CarrierModulationAuditInput,
): CarrierModulationAudit {
  const reasons: string[] = [];
  if (!input.baseGatePass) {
    addReason(reasons, 'base structural gate did not pass');
  }
  if (input.baseGateWarnings !== 0) {
    addReason(reasons, 'base structural gate reported warnings');
  }
  if (
    input.runs.length !== 4 ||
    new Set(input.runs.map((run) => run.seed)).size !== 4
  ) {
    addReason(reasons, 'carrier audit requires four unique seeds');
  }
  const runs = input.runs.map((run) => ({
    seed: run.seed,
    beam: auditCarrierModulationBranch(run.beam),
    width1: auditCarrierModulationBranch(run.width1),
  }));
  let modulatedSavedBeamSeeds = 0;
  for (const run of runs) {
    if (run.beam.savedModulated) {
      modulatedSavedBeamSeeds += 1;
    }
    for (const branch of [run.beam, run.width1]) {
      for (const reason of branch.reasons) {
        addReason(
          reasons,
          `seed ${run.seed} ${branch.branch}: ${reason}`,
        );
      }
    }
  }
  if (modulatedSavedBeamSeeds < 3) {
    addReason(
      reasons,
      'fewer than three saved beam seeds have quadrature modulation',
    );
  }
  return {
    pass: reasons.length === 0 && modulatedSavedBeamSeeds >= 3,
    modulatedSavedBeamSeeds,
    runs,
    reasons,
  };
}
