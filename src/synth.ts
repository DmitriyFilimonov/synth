import { envelopeCreator, MIN } from './envelope';
import { oscillatorCreator } from './oscillator';
import { SAMPLE_RATE } from './consts';

interface ArgFrequncyEnvelopeCreator {
  /**Hz */
  modulation: number;
  base: number;
  /**s */
  duration: number;
  slope: number;
}

/** Create the frequency envelope used by synthesizer oscillators. */
export const frequencyEnvelopeCreator = ({
  modulation,
  base,
  duration,
  slope,
}: ArgFrequncyEnvelopeCreator): {
  frequencyEnvelop: (arg: { x: number }) => number;
} => {
  const frequencyEnvelopeNormalized = envelopeCreator({
    duration,
    max: 1,
    min: MIN,
    slope,
  });

  const frequencyEnvelop = ({
    x,
  }: {
    /**время (в секундах) */
    x: number;
  }): number => {
    const normalizedFrequencyModulation = frequencyEnvelopeNormalized(
      { x },
    );

    const frequency =
      base + modulation * normalizedFrequencyModulation;

    return frequency;
  };

  return { frequencyEnvelop };
};

interface ArgOscConfig {
  freqBase: number;
  freqStart: number;
  duration: number;
  slope: number;
  phase: number;
  on: boolean;
  /** Время начала в секундах; отсутствие и 0 сохраняют прежний PCM. */
  delay?: number;
}

type OscConfigNormales = Required<{
  [K in keyof ArgOscConfig]: {
    min: number;
    max: number;
  };
}>;

export const oscConfigNormales: OscConfigNormales = {
  duration: {
    min: 1 / 44100,
    max: 0.5,
  },
  freqBase: {
    min: 20,
    max: 20000,
  },
  freqStart: {
    min: 20,
    max: 20000,
  },
  on: {
    min: 0,
    max: 1,
  },
  delay: {
    min: 0,
    max: 0.5,
  },
  phase: {
    min: 0,
    max: 2 * Math.PI,
  },
  slope: {
    min: 0.2,
    max: 2,
  },
};

/**
 * Общие узлы двух кусочно-линейных квадратур одного носителя.
 *
 * Validator принимает от 2 до 64 узлов, строго возрастающие времена
 * 0–0.5 с и конечные коэффициенты в диапазоне `[-1, 1]`.
 */
export interface QuadratureEnvelopeConfig {
  /** Локальное время узлов в секундах после osc.delay. */
  times: readonly number[];
  /** Множители sine-квадратуры в узлах. */
  sine: readonly number[];
  /** Множители cosine-квадратуры в узлах. */
  cosine: readonly number[];
}

export interface ArgAmpEnvConfig {
  startLevel: number;
  endLevel?: number;
  duration: number;
  slope: number;
  /** Длительность sin²-нарастания в секундах до экспоненциального спада. */
  attack?: number;
  /** Обнуляет сигнал после attack + duration вместо сохранения хвоста. */
  hardStop?: boolean;
  /**
   * Кусочно-линейные квадратуры носителя; отсутствие сохраняет прежний
   * PCM.
   */
  quadrature?: QuadratureEnvelopeConfig;
}

type AmpEnvConfigNormales = Required<{
  [K in Exclude<keyof ArgAmpEnvConfig, 'quadrature'>]: {
    min: number;
    max: number;
  };
}>;

export const ampEnvConfigNormales: AmpEnvConfigNormales = {
  duration: {
    min: 1 / 44100,
    max: 0.5,
  },
  slope: {
    min: 0.2,
    max: 2,
  },
  startLevel: {
    min: MIN,
    max: 1,
  },
  endLevel: {
    min: MIN,
    max: 1,
  },
  attack: {
    min: 0,
    max: 0.5,
  },
  hardStop: {
    min: 0,
    max: 1,
  },
};

interface OscillatorGroup {
  osc: ArgOscConfig;
  ampEnv: ArgAmpEnvConfig;
}

export interface ArgCreateSynth {
  oscillators: OscillatorGroup[];
}

export const MAX_OSCILLATORS = 50;
export const OSC_PARAMS_PER_OSCILLATOR = 10;

/**
 * Модель фазы осциллятора.
 *
 * `legacy` (по умолчанию, совместимость с пресетами и прошлыми
 * прогонами): фаза = 2π·x·f(x), поэтому звучащая частота равна
 * d(x·f)/dx, а не f(x).
 *
 * `integral`: фаза = 2π·∫f(τ)dτ, звучащая частота равна f(x).
 * Для постоянной частоты модели совпадают.
 */
export type PhaseModel = 'legacy' | 'integral';

/** Опции синтеза; без них действует модель `legacy`. */
export interface SynthOptions {
  phaseModel?: PhaseModel;
}

/**
 * Накопленная фаза в циклах для модели `integral`. Интеграл считается
 * трапециями на сетке 1/SAMPLE_RATE; таблица растёт по мере запросов,
 * значения между узлами интерполируются линейно.
 *
 * Память и время ограничены: таблица покрывает первые
 * `MAX_PHASE_TABLE_SECONDS`, дальше остаток интеграла добирается
 * Симпсоном с фиксированным числом интервалов, без роста таблицы.
 * Нефинитный `x` (NaN, Infinity) возвращает 0: зависание или
 * бесконечный цикл в аудиопути недопустимы.
 *
 * @param frequency - Мгновенная частота в Гц
 * @returns Функция x → число циклов от 0 до x
 */
const MAX_PHASE_TABLE_SECONDS = 10;
const PHASE_TAIL_INTERVALS = 2048;

export const createCyclePhase = (
  frequency: (arg: { x: number }) => number,
): ((x: number) => number) => {
  const cycles: number[] = [0];
  let lastFrequency = frequency({ x: 0 });
  const maxIndex = MAX_PHASE_TABLE_SECONDS * SAMPLE_RATE;

  const ensureTable = (index: number): void => {
    while (cycles.length <= index + 1) {
      const k = cycles.length;
      const current = frequency({ x: k / SAMPLE_RATE });
      cycles.push(
        (cycles[k - 1] ?? 0) +
          (lastFrequency + current) / 2 / SAMPLE_RATE,
      );
      lastFrequency = current;
    }
  };

  /** Остаток интеграла за пределами таблицы, с фиксированной ценой. */
  const tailIntegral = (from: number, to: number): number => {
    const n = PHASE_TAIL_INTERVALS;
    const h = (to - from) / n;
    let sum = frequency({ x: from }) + frequency({ x: to });
    for (let k = 1; k < n; k++) {
      sum += (k % 2 === 0 ? 2 : 4) * frequency({ x: from + k * h });
    }
    return (sum * h) / 3;
  };

  return (x: number): number => {
    if (!Number.isFinite(x)) {
      return 0;
    }
    const position = Math.max(0, x * SAMPLE_RATE);
    if (position >= maxIndex) {
      const baseIndex = maxIndex - 1;
      ensureTable(baseIndex);
      const from = baseIndex / SAMPLE_RATE;
      return (cycles[baseIndex] ?? 0) + tailIntegral(from, x);
    }
    const index = Math.floor(position);
    ensureTable(index);
    const c0 = cycles[index] ?? 0;
    const c1 = cycles[index + 1] ?? c0;
    return c0 + (position - index) * (c1 - c0);
  };
};

/**
 * Создаёт амплитудную огибающую с необязательной localized-формой.
 *
 * @param config - Уровни, спад, attack и hardStop одного осциллятора
 * @returns Функция локального времени в амплитуду
 * @throws Error если attack не конечен или вне 0–0.5 с, либо hardStop не
 *   boolean
 * @remarks При отсутствующих полях, attack=0 и hardStop=false возвращается
 *   исходная exponential-функция без дополнительного вызова или округления.
 *   Поэтому default PCM не зависит от выделения этого helper. Для localized
 *   формы support end сравнивается с допуском нескольких ulp только ради
 *   точного нуля на целой границе отсчётов.
 */
const createLocalizedAmplitudeEnvelope = (
  config: ArgAmpEnvConfig,
): ((arg: { x: number }) => number) => {
  const amplitudeEnvelope = envelopeCreator({
    duration: config.duration,
    max: config.startLevel,
    min: config.endLevel,
    slope: config.slope,
  });
  const attack = config.attack ?? 0;
  const hardStop = config.hardStop ?? false;
  if (
    !Number.isFinite(attack) ||
    attack < ampEnvConfigNormales.attack.min ||
    attack > ampEnvConfigNormales.attack.max
  ) {
    throw new Error(
      `Attack must be finite and within [${ampEnvConfigNormales.attack.min}, ${ampEnvConfigNormales.attack.max}] seconds`,
    );
  }
  if (typeof hardStop !== 'boolean') {
    throw new Error('HardStop must be boolean');
  }
  const supportEnd = attack + config.duration;
  const supportTolerance =
    4 * Number.EPSILON * Math.max(1, Math.abs(supportEnd));
  const localizedAmplitude = ({ x }: { x: number }): number => {
    if (!Number.isFinite(x) || x < 0) {
      return 0;
    }
    if (hardStop && x + supportTolerance >= supportEnd) {
      return 0;
    }
    if (attack > 0 && x < attack) {
      return (
        config.startLevel *
        Math.sin((Math.PI * x) / (2 * attack)) ** 2
      );
    }
    return amplitudeEnvelope({ x: x - attack });
  };
  return attack === 0 && !hardStop
    ? amplitudeEnvelope
    : localizedAmplitude;
};

const QUADRATURE_MAX_KNOTS = 64;
const QUADRATURE_MAX_TIME_SECONDS = 0.5;

interface QuadratureValue {
  sine: number;
  cosine: number;
}

/** Проверяет array-форму через unknown, не вводя any в валидатор. */
const isUnknownArray = (
  value: unknown,
): value is readonly unknown[] => Array.isArray(value);

/**
 * Проверяет общие узлы кусочно-линейных квадратур.
 *
 * @param config - Времена и коэффициенты sine/cosine
 * @throws Error если массивы различаются по длине, содержат менее двух
 *   или более 64 узлов, время не конечно, выходит за 0–0.5 с или не
 *   строго возрастает. Также отклоняются нечисловые коэффициенты, выход
 *   за `[-1, 1]` и траектория без единого ненулевого узла
 * @remarks Функция только читает config и не нормализует значения.
 */
export const validateQuadratureEnvelope = (
  config: QuadratureEnvelopeConfig,
): void => {
  const times: readonly unknown[] = config.times;
  const sine: readonly unknown[] = config.sine;
  const cosine: readonly unknown[] = config.cosine;
  if (
    !isUnknownArray(times) ||
    !isUnknownArray(sine) ||
    !isUnknownArray(cosine) ||
    times.length < 2 ||
    times.length > QUADRATURE_MAX_KNOTS ||
    sine.length !== times.length ||
    cosine.length !== times.length
  ) {
    throw new Error(
      'Quadrature envelope needs 2..64 equally sized knot arrays',
    );
  }
  let nonzero = false;
  for (let index = 0; index < times.length; index += 1) {
    const time = times[index];
    const sineValue = sine[index];
    const cosineValue = cosine[index];
    const previous = index === 0 ? undefined : times[index - 1];
    if (
      typeof time !== 'number' ||
      !Number.isFinite(time) ||
      time < 0 ||
      time > QUADRATURE_MAX_TIME_SECONDS ||
      (previous !== undefined &&
        (typeof previous !== 'number' || time <= previous)) ||
      typeof sineValue !== 'number' ||
      typeof cosineValue !== 'number' ||
      !Number.isFinite(sineValue) ||
      !Number.isFinite(cosineValue) ||
      Math.abs(sineValue) > 1 ||
      Math.abs(cosineValue) > 1
    ) {
      throw new Error(`Invalid quadrature knot ${index}`);
    }
    nonzero ||= sineValue !== 0 || cosineValue !== 0;
  }
  if (!nonzero) {
    throw new Error(
      'Quadrature envelope must contain a nonzero knot',
    );
  }
};

/**
 * Создаёт кусочно-линейную пару квадратур.
 *
 * @param config - Общие времена и коэффициенты sine/cosine
 * @returns Функцию локального времени либо null без модуляции
 * @throws Error если config не проходит общий validator квадратур
 * @remarks До первого и после последнего узла значения сохраняются.
 *   Массивы копируются, поэтому поздняя мутация patch не меняет synth.
 *   Нефинитное локальное время даёт нулевые обе квадратуры.
 */
const createQuadratureEnvelope = (
  config: QuadratureEnvelopeConfig | undefined,
): ((arg: { x: number }) => QuadratureValue) | null => {
  if (config === undefined) {
    return null;
  }
  validateQuadratureEnvelope(config);
  const { times, sine, cosine } = config;
  const knotTimes = [...times];
  const knotSine = [...sine];
  const knotCosine = [...cosine];
  const lastIndex = knotTimes.length - 1;
  const atIndex = (index: number): QuadratureValue => ({
    sine: knotSine[index] ?? 0,
    cosine: knotCosine[index] ?? 0,
  });
  return ({ x }): QuadratureValue => {
    if (!Number.isFinite(x)) {
      return { sine: 0, cosine: 0 };
    }
    if (x <= (knotTimes[0] ?? 0)) {
      return atIndex(0);
    }
    if (x >= (knotTimes[lastIndex] ?? 0)) {
      return atIndex(lastIndex);
    }
    let index = 0;
    while (index + 1 < lastIndex && x > (knotTimes[index + 1] ?? 0)) {
      index += 1;
    }
    const left = knotTimes[index] ?? 0;
    const right = knotTimes[index + 1] ?? left;
    const fraction = (x - left) / (right - left);
    const sineLeft = knotSine[index] ?? 0;
    const cosineLeft = knotCosine[index] ?? 0;
    return {
      sine:
        sineLeft + fraction * ((knotSine[index + 1] ?? 0) - sineLeft),
      cosine:
        cosineLeft +
        fraction * ((knotCosine[index + 1] ?? 0) - cosineLeft),
    };
  };
};

type LocalRenderer = (arg: { x: number }) => number;
type QuadratureRenderer = (arg: { x: number }) => QuadratureValue;

/** Смешивает две квадратуры без дополнительного масштабирования. */
const mixQuadrature = (
  sine: number,
  cosine: number,
  weights: QuadratureValue,
): number => weights.sine * sine + weights.cosine * cosine;

/**
 * Создаёт integral renderer с общей фазой и optional квадратурами.
 *
 * @param arg - Группа, интеграл частоты, амплитуда и квадратуры
 * @returns Функцию локального времени в нормированный отсчёт
 * @remarks Выключенный осциллятор даёт ноль. Без quadrature сохраняется
 *   прежний sine-путь; с ней обе квадратуры смешиваются до умножения на
 *   амплитуду. Delay и клиппинг полной суммы обрабатываются снаружи.
 */
const createIntegralLocalRenderer = (arg: {
  config: OscillatorGroup;
  cyclesAt: (x: number) => number;
  amplitudeAt: LocalRenderer;
  quadratureAt: QuadratureRenderer | null;
}): LocalRenderer => {
  return ({ x }): number => {
    if (!arg.config.osc.on) {
      return 0;
    }
    const phase =
      2 * Math.PI * arg.cyclesAt(x) + arg.config.osc.phase;
    const amplitude = arg.amplitudeAt({ x });
    if (arg.quadratureAt === null) {
      return Math.sin(phase) * amplitude;
    }
    const quadrature = arg.quadratureAt({ x });
    return (
      mixQuadrature(Math.sin(phase), Math.cos(phase), quadrature) *
      amplitude
    );
  };
};

/**
 * Создаёт legacy renderer с двумя независимыми oscillator functions.
 *
 * @param arg - Sine/cosine-осцилляторы, частота, амплитуда и квадратуры
 * @returns Функцию локального времени в нормированный отсчёт
 * @remarks Без quadrature вызывает только исходный osc и не требует
 *   cosineOsc. При модуляции обе oscillator functions получают одинаковые
 *   amplitude, frequency и x. Delay и клиппинг здесь не применяются.
 */
const createLegacyLocalRenderer = (arg: {
  osc: ReturnType<typeof oscillatorCreator>;
  cosineOsc: ReturnType<typeof oscillatorCreator> | null;
  frequencyEnvelop: LocalRenderer;
  amplitudeAt: LocalRenderer;
  quadratureAt: QuadratureRenderer | null;
}): LocalRenderer => {
  return ({ x }): number => {
    const amplitude = arg.amplitudeAt({ x });
    const frequency = arg.frequencyEnvelop({ x });
    if (arg.quadratureAt === null || arg.cosineOsc === null) {
      return arg.osc({ amplitude, frequency, x });
    }
    const quadrature = arg.quadratureAt({ x });
    return mixQuadrature(
      arg.osc({ amplitude, frequency, x }),
      arg.cosineOsc({ amplitude, frequency, x }),
      quadrature,
    );
  };
};

/**
 * Проверяет delay и переносит локальный renderer на общую шкалу времени.
 *
 * @param renderLocal - Renderer, который принимает время после onset
 * @param delay - Независимый onset осциллятора в секундах
 * @returns Исходный renderer при нулевом delay либо обёртку со сдвигом
 * @throws Error если delay не конечен или выходит за диапазон 0–0.5 с
 * @remarks До положительного onset возвращает ноль, затем вызывает
 *   renderLocal с `x - delay`. Нефинитное x тоже даёт ноль. Нулевой delay
 *   возвращает функцию по identity и не добавляет вычислений в PCM-путь.
 */
const withOscillatorDelay = (
  renderLocal: LocalRenderer,
  delay: number,
): LocalRenderer => {
  if (
    !Number.isFinite(delay) ||
    delay < oscConfigNormales.delay.min ||
    delay > oscConfigNormales.delay.max
  ) {
    throw new Error(
      `Delay must be finite and within [${oscConfigNormales.delay.min}, ${oscConfigNormales.delay.max}] seconds`,
    );
  }
  if (delay === 0) {
    return renderLocal;
  }
  return ({ x }): number => {
    if (!Number.isFinite(x)) {
      return 0;
    }
    return x < delay ? 0 : renderLocal({ x: x - delay });
  };
};

/**
 * Создаёт функцию одного осциллятора с двумя огибающими.
 *
 * @param config - Параметры осциллятора и его огибающих
 * @param options - Модель фазы; по умолчанию используется `legacy`
 * @returns Функция, которая принимает время в секундах и возвращает
 *   нормированный отсчёт
 * @throws Error если `osc.delay`, `ampEnv.attack` или quadrature-узлы
 *   не конечны либо выходят за свои диапазоны, а также если `hardStop`
 *   не boolean
 * @remarks Отсутствующий или нулевой `osc.delay` сохраняет прежний
 *   рендер без сдвига. При положительной задержке функция выдаёт нули
 *   до onset, а затем вычисляет фазу и обе огибающие по локальному
 *   времени `x - delay`. Отсутствующие `attack` и `hardStop`, явный
 *   нулевой attack и `hardStop: false` сохраняют прежнюю амплитуду.
 *   Положительный attack добавляет sin²-нарастание, а спад начинается
 *   после него с прежнего startLevel. `hardStop: true` возвращает точный
 *   ноль с конца support; без него огибающая сохраняет прежний хвост на
 *   endLevel. `quadrature` дополнительно интерполирует обе квадратуры и
 *   работает в обеих phase models; без него выполняется прежний путь.
 *   Их значения умножаются на sine/cosine носителя, а сумма затем
 *   масштабируется общей амплитудной огибающей. Узлы используют локальное
 *   время после delay. Нефинитное `x` у отложенной группы даёт 0.
 */
export const createOscillatorGroup = (
  config: OscillatorGroup,
  options: SynthOptions = {},
): ((arg: { x: number }) => number) => {
  const osc = oscillatorCreator({
    on: config.osc.on,
    initialPhase: config.osc.phase,
  });

  const { frequencyEnvelop } = frequencyEnvelopeCreator({
    base: config.osc.freqBase,
    duration: config.osc.duration,
    modulation: config.osc.freqStart - config.osc.freqBase,
    slope: config.osc.slope,
  });

  const amplitudeAt = createLocalizedAmplitudeEnvelope(config.ampEnv);
  const quadratureAt = createQuadratureEnvelope(
    config.ampEnv.quadrature,
  );
  const cosineOsc =
    quadratureAt === null
      ? null
      : oscillatorCreator({
          on: config.osc.on,
          initialPhase: config.osc.phase + Math.PI / 2,
        });

  const renderLocal =
    options.phaseModel === 'integral'
      ? createIntegralLocalRenderer({
          config,
          cyclesAt: createCyclePhase(frequencyEnvelop),
          amplitudeAt,
          quadratureAt,
        })
      : createLegacyLocalRenderer({
          osc,
          cosineOsc,
          frequencyEnvelop,
          amplitudeAt,
          quadratureAt,
        });
  return withOscillatorDelay(renderLocal, config.osc.delay ?? 0);
};

export const createSynth = (
  synthConfig: ArgCreateSynth,
  options: SynthOptions = {},
): ((arg: { x: number }) => number) => {
  if (synthConfig.oscillators.length > MAX_OSCILLATORS) {
    throw new Error(
      `Maximum ${MAX_OSCILLATORS} oscillators allowed, got ${synthConfig.oscillators.length}`,
    );
  }

  const oscillatorGroups = synthConfig.oscillators
    .filter((config) => config.osc.on)
    .map((config) => createOscillatorGroup(config, options));

  return ({ x }: { x: number }): number => {
    let sum = 0;
    for (const oscGroup of oscillatorGroups) {
      sum += oscGroup({ x });
    }
    return Math.max(-1, Math.min(1, sum));
  };
};
