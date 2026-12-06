/**
 * Дополнительный audit automatic onset discovery поверх сохранённых compact
 * histories. Общий structural gate считает метрики; этот модуль проверяет
 * automatic provenance, exact-лимиты и paired-zero identity без PCM-буферов.
 */
import type { NativeStructuralProposal } from './native-structural-beam';
import {
  structuralAtomShapeKey,
  type StructuralAtomShape,
} from './structural-atom';

interface DiscoveryHistoryEntry {
  candidateKey: string;
  parentKey: string;
  depth: number;
  origin: string | null;
  proposal: NativeStructuralProposal;
}

/** Вход одной ветви после завершения screening. */
export interface StructuralOnsetDiscoveryBranchInput {
  branch: 'beam' | 'width1';
  history: unknown;
  /** Key фактически сохранённого candidate; `null` при source fallback. */
  savedCandidateKey: string | null;
}

/** Вход четырёх сидов и заранее вычисленного общего gate. */
export interface StructuralOnsetDiscoveryAuditInput {
  baseGatePass: boolean;
  /** Дополнительный внешний признак; не заменяет origin в history. */
  automaticCandidates: boolean;
  runs: Array<{
    seed: number;
    beam: StructuralOnsetDiscoveryBranchInput;
    width1: StructuralOnsetDiscoveryBranchInput;
  }>;
}

/** Проверенная сводка одной compact history. */
export interface StructuralOnsetDiscoveryBranchAudit {
  branch: 'beam' | 'width1';
  pass: boolean;
  exactCandidates: number;
  k1Candidates: number;
  k2Candidates: number;
  delayedCandidates: number;
  savedDelayed: boolean;
  reasons: string[];
}

/** Итог дополнительных условий automatic discovery. */
export interface StructuralOnsetDiscoveryAudit {
  pass: boolean;
  delayedSavedBeamSeeds: number;
  runs: Array<{
    seed: number;
    beam: StructuralOnsetDiscoveryBranchAudit;
    width1: StructuralOnsetDiscoveryBranchAudit;
  }>;
  reasons: string[];
}

type UnknownRecord = Record<string, unknown>;

/** Читает object без массивов и null. */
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

/** Читает строковое поле compact history. */
function text(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string`);
  }
  return value;
}

/** Читает конечное число полной atom-формы. */
function numberField(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be finite`);
  }
  return value;
}

/** Читает целое поле в заданных границах. */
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

/** Читает полную форму и делегирует нормы общему shape-key validator. */
function shape(value: unknown, label: string): StructuralAtomShape {
  const raw = record(value, label);
  if (typeof raw.hardStop !== 'boolean') {
    throw new Error(`${label}.hardStop must be boolean`);
  }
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
  };
  structuralAtomShapeKey(parsed);
  return parsed;
}

/**
 * Читает K1/K2 entry и отдельно сохраняет его optional provenance.
 *
 * @param value - Непроверенный элемент compact history
 * @param label - Путь элемента для сообщений об ошибке
 * @returns Типизированные key, depth, origin, slots и полные atom shapes
 * @throws Error если структура, groupSize, slots, origin или shapes невалидны
 */
function historyEntry(
  value: unknown,
  label: string,
): DiscoveryHistoryEntry {
  const raw = record(value, label);
  const proposal = record(raw.proposal, `${label}.proposal`);
  if (
    !Array.isArray(proposal.slots) ||
    !Array.isArray(proposal.shapes)
  ) {
    throw new Error(
      `${label}.proposal must contain slots and shapes`,
    );
  }
  const depth = integer(raw.depth, `${label}.depth`, 1, 1);
  const groupSize = integer(
    raw.groupSize,
    `${label}.groupSize`,
    1,
    2,
  );
  if (
    proposal.slots.length !== groupSize ||
    proposal.shapes.length !== groupSize
  ) {
    throw new Error(`${label} groupSize does not match proposal`);
  }
  const slots = proposal.slots.map((slot, index) =>
    integer(slot, `${label}.proposal.slots[${index}]`, 0, 49),
  );
  if (new Set(slots).size !== slots.length) {
    throw new Error(`${label} contains duplicate slots`);
  }
  const shapes = proposal.shapes.map((entry, index) =>
    shape(entry, `${label}.proposal.shapes[${index}]`),
  );
  return {
    candidateKey: text(raw.candidateKey, `${label}.candidateKey`),
    parentKey: text(raw.parentKey, `${label}.parentKey`),
    depth,
    origin:
      proposal.origin === undefined
        ? null
        : text(proposal.origin, `${label}.proposal.origin`),
    proposal: { slots, shapes },
  };
}

/** Возвращает identity parent/slots/форм с обнулёнными onset. */
function zeroIdentity(entry: DiscoveryHistoryEntry): string {
  return JSON.stringify([
    entry.parentKey,
    entry.proposal.slots,
    entry.proposal.shapes.map((item) =>
      structuralAtomShapeKey({ ...item, delaySamples: 0 }),
    ),
  ]);
}

/** Сообщает причину отказа один раз. */
function addReason(reasons: string[], reason: string): void {
  if (!reasons.includes(reason)) {
    reasons.push(reason);
  }
}

/**
 * Проверяет одну history на лимиты, paired zero и сохранённый delayed winner.
 *
 * @param input - Compact JSON history и key фактически сохранённого candidate
 * @returns Сводку и все обнаруженные причины отказа
 * @remarks Повреждённый JSON становится FAIL, а не исключением после завершения
 *   дорогого прогона. Несколько delayed candidates могут делить один paired
 *   zero. Каждый entry обязан иметь `origin='pursuit-onset'`; saved winner
 *   также ищется по canonical `savedCandidateKey`, не по proposed key.
 */
export function auditStructuralOnsetDiscoveryBranch(
  input: StructuralOnsetDiscoveryBranchInput,
): StructuralOnsetDiscoveryBranchAudit {
  const reasons: string[] = [];
  let entries: DiscoveryHistoryEntry[] = [];
  try {
    if (!Array.isArray(input.history)) {
      throw new Error('history must be an array');
    }
    entries = input.history.map((entry, index) =>
      historyEntry(entry, `history[${index}]`),
    );
  } catch (error) {
    return {
      branch: input.branch,
      pass: false,
      exactCandidates: 0,
      k1Candidates: 0,
      k2Candidates: 0,
      delayedCandidates: 0,
      savedDelayed: false,
      reasons: [
        error instanceof Error ? error.message : String(error),
      ],
    };
  }
  const k1 = entries.filter(
    (entry) => entry.proposal.slots.length === 1,
  );
  const k2 = entries.filter(
    (entry) => entry.proposal.slots.length === 2,
  );
  const delayed = entries.filter((entry) =>
    entry.proposal.shapes.some((item) => item.delaySamples > 0),
  );
  if (entries.length > 38) {
    addReason(reasons, 'exact candidate count exceeds 38');
  }
  if (k1.length > 6) {
    addReason(reasons, 'K1 candidate count exceeds 6');
  }
  if (k2.length > 32) {
    addReason(reasons, 'K2 candidate count exceeds 32');
  }
  if (entries.some((entry) => entry.origin !== 'pursuit-onset')) {
    addReason(
      reasons,
      'history contains missing or non-automatic proposal origin',
    );
  }
  const zeroIdentities = new Set(
    entries
      .filter((entry) =>
        entry.proposal.shapes.every(
          (item) => item.delaySamples === 0,
        ),
      )
      .map(zeroIdentity),
  );
  for (const entry of delayed) {
    if (!zeroIdentities.has(zeroIdentity(entry))) {
      addReason(
        reasons,
        `missing paired zero for ${entry.candidateKey}`,
      );
    }
  }
  let savedDelayed = false;
  if (input.savedCandidateKey !== null) {
    const saved = entries.find(
      (entry) => entry.candidateKey === input.savedCandidateKey,
    );
    if (saved === undefined) {
      addReason(reasons, 'saved candidate is absent from history');
    } else {
      savedDelayed =
        saved.origin === 'pursuit-onset' &&
        saved.proposal.shapes.some((item) => item.delaySamples > 0);
    }
  }
  return {
    branch: input.branch,
    pass: reasons.length === 0,
    exactCandidates: entries.length,
    k1Candidates: k1.length,
    k2Candidates: k2.length,
    delayedCandidates: delayed.length,
    savedDelayed,
    reasons,
  };
}

/**
 * Объединяет base gate и automatic provenance четырёх сидов.
 *
 * @param input - Прежний metric gate, признак automatic и histories ветвей
 * @returns PASS только при четырёх валидных парах histories и минимум трёх
 *   saved beam с положительным automatic onset
 * @remarks Внешний `automaticCandidates` не заменяет provenance: audit
 *   отдельно требует `origin='pursuit-onset'` у каждого proposal и saved
 *   winner. Поэтому replay, injections и missing origin дают FAIL.
 */
export function auditStructuralOnsetDiscovery(
  input: StructuralOnsetDiscoveryAuditInput,
): StructuralOnsetDiscoveryAudit {
  const reasons: string[] = [];
  if (!input.baseGatePass) {
    addReason(reasons, 'base structural gate did not pass');
  }
  if (!input.automaticCandidates) {
    addReason(
      reasons,
      'injected/replay candidates are not discovery',
    );
  }
  if (
    input.runs.length !== 4 ||
    new Set(input.runs.map((run) => run.seed)).size !== 4
  ) {
    addReason(reasons, 'discovery audit requires four unique seeds');
  }
  const runs = input.runs.map((run) => ({
    seed: run.seed,
    beam: auditStructuralOnsetDiscoveryBranch(run.beam),
    width1: auditStructuralOnsetDiscoveryBranch(run.width1),
  }));
  let delayedSavedBeamSeeds = 0;
  for (const run of runs) {
    if (run.beam.savedDelayed) {
      delayedSavedBeamSeeds += 1;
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
  if (delayedSavedBeamSeeds < 3) {
    addReason(
      reasons,
      'fewer than three saved beam seeds have positive onset',
    );
  }
  return {
    pass: reasons.length === 0 && delayedSavedBeamSeeds >= 3,
    delayedSavedBeamSeeds,
    runs,
    reasons,
  };
}
