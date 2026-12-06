/**
 * Превращает сохранённые exact delayed/zero кандидаты onset oracle в
 * native structural proposals. Модуль только валидирует JSON и переносит
 * полные формы; коэффициенты заново решает native evaluator.
 */
import { MAX_OSCILLATORS } from '../synth';
import type { AtomDescription } from './matching-pursuit';
import type { NativeStructuralProposal } from './native-structural-beam';
import {
  structuralAtomShapeKey,
  type StructuralAtomShape,
} from './structural-atom';

/** Парный known-answer вход одного сида для root-only native replay. */
export interface ResidualOnsetReplaySeed {
  slug: string;
  seed: number;
  delayed: NativeStructuralProposal;
  zero: NativeStructuralProposal;
}

type UnknownRecord = Record<string, unknown>;

/** Отклоняет null, массивы и примитивы до чтения вложенного поля. */
function requireRecord(value: unknown, label: string): UnknownRecord {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new Error(`${label} must be an object`);
  }
  return value as UnknownRecord;
}

/** Возвращает массив неизвестных значений с явной ошибкой контракта. */
function requireArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array`);
  }
  return value;
}

/** Читает конечное число без coercion строк и null. */
function requireNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }
  return value;
}

/** Читает целое число в заданных границах. */
function requireInteger(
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
      `${label} must be a safe integer within ${minimum}..${maximum}`,
    );
  }
  return value;
}

/** Читает непустое имя таргета из сохранённого отчёта. */
function requireSlug(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label} must be a non-empty string`);
  }
  return value;
}

/** Проверяет уникальные K1/K2 slots без скрытого расширения группы. */
function requireSlots(value: unknown, label: string): number[] {
  const slots = requireArray(value, label).map((slot, index) =>
    requireInteger(
      slot,
      `${label}[${index}]`,
      0,
      MAX_OSCILLATORS - 1,
    ),
  );
  if (
    slots.length < 1 ||
    slots.length > 2 ||
    new Set(slots).size !== slots.length
  ) {
    throw new Error(`${label} must describe unique K1/K2 slots`);
  }
  return slots;
}

/** Числовые поля общего pursuit-описания, нужные native atom. */
export type StructuralShapeDescription = Pick<
  AtomDescription,
  | 'frequency'
  | 'freqStart'
  | 'duration'
  | 'slope'
  | 'oscDuration'
  | 'oscSlope'
>;

/**
 * Переводит общее pursuit-описание в полную native-форму и проверяет нормы.
 *
 * @param description - Частоты, sweep и обе огибающие без fitted level/phase
 * @param delaySamples - Абсолютный onset от начала PCM
 * @returns Независимая форма с нулевой attack и выключенным hardStop
 * @throws Error если любое поле выходит за нормы синтезатора
 */
export function structuralShapeFromDescription(
  description: StructuralShapeDescription,
  delaySamples: number,
): StructuralAtomShape {
  const shape: StructuralAtomShape = {
    freqBase: description.frequency,
    freqStart: description.freqStart,
    oscDuration: description.oscDuration,
    oscSlope: description.oscSlope,
    ampDuration: description.duration,
    ampEndLevel: 0.001,
    ampSlope: description.slope,
    delaySamples,
    attackSamples: 0,
    hardStop: false,
  };
  structuralAtomShapeKey(shape);
  return shape;
}

/** Переносит все нелинейные поля AtomDescription в native shape. */
function requireShape(
  atomValue: unknown,
  label: string,
): {
  shape: NativeStructuralProposal['shapes'][number];
  zeroKey: string;
} {
  const atom = requireRecord(atomValue, label);
  const description = requireRecord(
    atom.description,
    `${label}.description`,
  );
  const delaySamples = requireInteger(
    atom.delaySamples,
    `${label}.delaySamples`,
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const parsedDescription = {
    frequency: requireNumber(
      description.frequency,
      `${label}.description.frequency`,
    ),
    freqStart: requireNumber(
      description.freqStart,
      `${label}.description.freqStart`,
    ),
    oscDuration: requireNumber(
      description.oscDuration,
      `${label}.description.oscDuration`,
    ),
    oscSlope: requireNumber(
      description.oscSlope,
      `${label}.description.oscSlope`,
    ),
    duration: requireNumber(
      description.duration,
      `${label}.description.duration`,
    ),
    slope: requireNumber(
      description.slope,
      `${label}.description.slope`,
    ),
  };
  const shape = structuralShapeFromDescription(
    parsedDescription,
    delaySamples,
  );
  return {
    shape,
    zeroKey: structuralAtomShapeKey({ ...shape, delaySamples: 0 }),
  };
}

/** Читает один candidate и сохраняет соответствие slots/shapes. */
function requireCandidate(
  value: unknown,
  label: string,
): { proposal: NativeStructuralProposal; zeroKeys: string[] } {
  const candidate = requireRecord(value, label);
  const slots = requireSlots(candidate.slots, `${label}.slots`);
  const atoms = requireArray(candidate.atoms, `${label}.atoms`);
  if (atoms.length !== slots.length) {
    throw new Error(
      `${label} slots and atoms must have equal lengths`,
    );
  }
  const parsed = atoms.map((atomValue, index) => {
    const atomLabel = `${label}.atoms[${index}]`;
    const atom = requireRecord(atomValue, atomLabel);
    const atomSlot = requireInteger(
      atom.slot,
      `${atomLabel}.slot`,
      0,
      MAX_OSCILLATORS - 1,
    );
    if (atomSlot !== slots[index]) {
      throw new Error(
        `${atomLabel}.slot must match candidate.slots[${index}]`,
      );
    }
    return requireShape(atom, atomLabel);
  });
  return {
    proposal: {
      slots,
      shapes: parsed.map((entry) => entry.shape),
    },
    zeroKeys: parsed.map((entry) => entry.zeroKey),
  };
}

/**
 * Читает exact candidates из `residual-onset-oracle` report.
 *
 * @param value - JSON неизвестного происхождения
 * @returns По одной delayed и paired-zero proposal на completed seed
 * @throws Error при отсутствии exact candidate, различии форм в paired zero,
 *   повторе сида либо выходе любого поля за нормы native atom
 * @remarks Уровни, фазы и старые fits не переносятся. Delayed candidate может
 *   содержать смешанные zero/delayed атомы, но хотя бы один onset должен быть
 *   положительным. Paired zero сохраняет slots и все остальные поля форм.
 */
export function parseResidualOnsetReplayReport(
  value: unknown,
): ResidualOnsetReplaySeed[] {
  const report = requireRecord(value, 'onset report');
  const runs = requireArray(report.runs, 'onset report.runs');
  const seen = new Set<number>();
  const output: ResidualOnsetReplaySeed[] = [];
  for (const [index, runValue] of runs.entries()) {
    const run = requireRecord(
      runValue,
      `onset report.runs[${index}]`,
    );
    const seed = requireInteger(
      run.seed,
      `onset report.runs[${index}].seed`,
      1,
      Number.MAX_SAFE_INTEGER,
    );
    if (seen.has(seed)) {
      throw new Error(`Duplicate onset replay seed ${seed}`);
    }
    const slug = requireSlug(
      run.slug,
      `onset report.runs[${index}].slug`,
    );
    const exact = requireRecord(
      run.bestExactDelayed,
      `onset report.runs[${index}].bestExactDelayed`,
    );
    const delayed = requireCandidate(
      exact.candidate,
      `onset report.runs[${index}].bestExactDelayed.candidate`,
    );
    const zero = requireCandidate(
      requireRecord(
        exact.sameZero,
        `onset report.runs[${index}].bestExactDelayed.sameZero`,
      ).candidate,
      `onset report.runs[${index}].bestExactDelayed.sameZero.candidate`,
    );
    if (
      JSON.stringify(delayed.proposal.slots) !==
        JSON.stringify(zero.proposal.slots) ||
      JSON.stringify(delayed.zeroKeys) !==
        JSON.stringify(zero.zeroKeys) ||
      zero.proposal.shapes.some(
        (shape) => shape.delaySamples !== 0,
      ) ||
      delayed.proposal.shapes.every(
        (shape) => shape.delaySamples === 0,
      )
    ) {
      throw new Error(
        `Invalid paired zero/delayed candidate for seed ${seed}`,
      );
    }
    seen.add(seed);
    output.push({
      slug,
      seed,
      delayed: delayed.proposal,
      zero: zero.proposal,
    });
  }
  return output;
}

/**
 * Возвращает proposals выбранного сида в стабильном порядке zero, delayed.
 *
 * @param entries - Проверенные результаты `parseResidualOnsetReplayReport`
 * @param seed - Запрошенный положительный сид
 * @returns Независимые копии paired proposals
 * @throws Error если сид отсутствует; функция не подставляет чужой кандидат
 */
export function residualOnsetReplayForSeed(
  entries: readonly ResidualOnsetReplaySeed[],
  seed: number,
): NativeStructuralProposal[] {
  const entry = entries.find((candidate) => candidate.seed === seed);
  if (entry === undefined) {
    throw new Error(
      `Missing onset replay candidate for seed ${seed}`,
    );
  }
  return [entry.zero, entry.delayed].map((proposal) => ({
    slots: [...proposal.slots],
    shapes: proposal.shapes.map((shape) => ({ ...shape })),
  }));
}
