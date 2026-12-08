/** Нормированные коэффициенты Direct Form I biquad. */
export interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** Порча и её численная реализация для отчёта. */
export interface QualityLawV1CorruptionResult {
  samples: Int16Array;
  scale: number;
  coefficients: BiquadCoefficients | null;
  localEndSec: number | null;
}

/** Операции контролируемой порчи и контроль громкости. */
export type QualityLawV1CorruptionOperation =
  'sub-cut' | 'attack100-boost' | 'high-cut' | 'gain-minus-6';

/** Проверяет частоту дискретизации и параметры фильтра. */
function validateFilterArgs(
  sampleRate: number,
  centerHz: number,
  q: number,
): void {
  if (
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    !Number.isFinite(centerHz) ||
    centerHz <= 0 ||
    centerHz >= sampleRate / 2 ||
    !Number.isFinite(q) ||
    q <= 0
  ) {
    throw new Error('Invalid biquad parameters');
  }
}

/**
 * Строит peaking EQ по формулам RBJ с нормировкой `a0 = 1`.
 *
 * @param sampleRate - Частота дискретизации в Гц
 * @param centerHz - Центральная частота фильтра в Гц
 * @param q - Добротность фильтра
 * @param gainDb - Усиление или ослабление в центре полосы, дБ
 * @returns Коэффициенты Direct Form I biquad
 * @throws Error если параметры фильтра неконечны, частота не лежит
 *   строго между нулём и Найквистом либо добротность не
 *   положительна
 */
export function createPeakingCoefficients(
  sampleRate: number,
  centerHz: number,
  q: number,
  gainDb: number,
): BiquadCoefficients {
  validateFilterArgs(sampleRate, centerHz, q);
  if (!Number.isFinite(gainDb)) {
    throw new Error('gainDb must be finite');
  }
  const amplitude = Math.pow(10, gainDb / 40);
  const omega = (2 * Math.PI * centerHz) / sampleRate;
  const alpha = Math.sin(omega) / (2 * q);
  const cosine = Math.cos(omega);
  const a0 = 1 + alpha / amplitude;
  return {
    b0: (1 + alpha * amplitude) / a0,
    b1: (-2 * cosine) / a0,
    b2: (1 - alpha * amplitude) / a0,
    a1: (-2 * cosine) / a0,
    a2: (1 - alpha / amplitude) / a0,
  };
}

/**
 * Строит lowpass по формулам RBJ с нормировкой `a0 = 1`.
 *
 * @param sampleRate - Частота дискретизации в Гц
 * @param cutoffHz - Частота среза фильтра в Гц
 * @param q - Добротность фильтра
 * @returns Коэффициенты Direct Form I biquad
 * @throws Error если параметры фильтра неконечны, частота не лежит
 *   строго между нулём и Найквистом либо добротность не
 *   положительна
 */
export function createLowpassCoefficients(
  sampleRate: number,
  cutoffHz: number,
  q: number,
): BiquadCoefficients {
  validateFilterArgs(sampleRate, cutoffHz, q);
  const omega = (2 * Math.PI * cutoffHz) / sampleRate;
  const alpha = Math.sin(omega) / (2 * q);
  const cosine = Math.cos(omega);
  const a0 = 1 + alpha;
  return {
    b0: (1 - cosine) / 2 / a0,
    b1: (1 - cosine) / a0,
    b2: (1 - cosine) / 2 / a0,
    a1: (-2 * cosine) / a0,
    a2: (1 - alpha) / a0,
  };
}

/**
 * Применяет Direct Form I без квантования и клиппинга.
 *
 * @param samples - Входные отсчёты сигнала
 * @param coefficients - Коэффициенты biquad
 * @returns Выходные отсчёты `Float64Array`
 * @throws Error если фильтр создал неконечный отсчёт
 * @remarks Использует нулевые начальные состояния задержек и не
 *   ограничивает амплитуду результата.
 */
export function applyBiquad(
  samples: ArrayLike<number>,
  coefficients: BiquadCoefficients,
): Float64Array {
  const output = new Float64Array(samples.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const x0 = samples[index] ?? 0;
    const y0 =
      coefficients.b0 * x0 +
      coefficients.b1 * x1 +
      coefficients.b2 * x2 -
      coefficients.a1 * y1 -
      coefficients.a2 * y2;
    if (!Number.isFinite(y0)) {
      throw new Error(`Non-finite biquad output at ${index}`);
    }
    output[index] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return output;
}

/**
 * Возвращает модуль частотного отклика biquad на выбранной
 * частоте.
 *
 * @param coefficients - Коэффициенты biquad
 * @param sampleRate - Частота дискретизации в Гц
 * @param frequencyHz - Частота измерения отклика в Гц
 * @returns Безразмерный модуль частотного отклика
 * @throws Error если `sampleRate` или `frequencyHz` невалидны
 * @remarks Частота измерения должна лежать строго между нулём и
 *   частотой Найквиста.
 */
export function biquadGainAtFrequency(
  coefficients: BiquadCoefficients,
  sampleRate: number,
  frequencyHz: number,
): number {
  validateFilterArgs(sampleRate, frequencyHz, 1);
  const omega = (2 * Math.PI * frequencyHz) / sampleRate;
  const z1Real = Math.cos(-omega);
  const z1Imag = Math.sin(-omega);
  const z2Real = Math.cos(-2 * omega);
  const z2Imag = Math.sin(-2 * omega);
  const numeratorReal =
    coefficients.b0 +
    coefficients.b1 * z1Real +
    coefficients.b2 * z2Real;
  const numeratorImag =
    coefficients.b1 * z1Imag + coefficients.b2 * z2Imag;
  const denominatorReal =
    1 + coefficients.a1 * z1Real + coefficients.a2 * z2Real;
  const denominatorImag =
    coefficients.a1 * z1Imag + coefficients.a2 * z2Imag;
  return Math.sqrt(
    (numeratorReal * numeratorReal + numeratorImag * numeratorImag) /
      (denominatorReal * denominatorReal +
        denominatorImag * denominatorImag),
  );
}

/** Квантует сигнал только после проверки диапазона, без клиппинга. */
function quantizeStrict(samples: ArrayLike<number>): Int16Array {
  const output = new Int16Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    const value = samples[index] ?? Number.NaN;
    if (!Number.isFinite(value) || value < -32768 || value > 32767) {
      throw new Error(
        `Corruption exceeds Int16 at ${index}: ${value}`,
      );
    }
    output[index] = Math.round(value);
  }
  return output;
}

/**
 * Создаёт одну из заранее зафиксированных порч без внешних
 * процессов.
 *
 * @param samples - Исходные отсчёты сигнала
 * @param sampleRate - Частота дискретизации в Гц
 * @param operation - Порча тела или атаки либо контроль громкости
 * @returns Отсчёты Int16, применённый масштаб, коэффициенты фильтра
 *   и границу локальной порчи
 * @throws Error если операция неизвестна, `sampleRate` или
 *   параметры фильтра невалидны либо результат неконечен или
 *   выходит за диапазон Int16
 * @remarks `gain-minus-6` меняет только уровень. Остальные операции
 *   сначала уменьшают сигнал до 0.25 и применяют RBJ-фильтр;
 *   `attack100-boost` действует только первые 30 мс. Квантование не
 *   клиппирует переполнение.
 */
export function corruptQualityLawV1Samples(
  samples: ArrayLike<number>,
  sampleRate: number,
  operation: QualityLawV1CorruptionOperation,
): QualityLawV1CorruptionResult {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error('sampleRate must be positive');
  }
  if (operation === 'gain-minus-6') {
    const scale = Math.pow(10, -6 / 20);
    const scaled = Array.from(samples, (sample) => sample * scale);
    return {
      samples: quantizeStrict(scaled),
      scale,
      coefficients: null,
      localEndSec: null,
    };
  }
  const scale = 0.25;
  const scaled = Array.from(samples, (sample) => sample * scale);
  let coefficients: BiquadCoefficients;
  if (operation === 'sub-cut') {
    coefficients = createPeakingCoefficients(
      sampleRate,
      45,
      1.5,
      -12,
    );
  } else if (operation === 'attack100-boost') {
    coefficients = createPeakingCoefficients(sampleRate, 120, 2, 12);
  } else if (operation === 'high-cut') {
    coefficients = createLowpassCoefficients(
      sampleRate,
      2500,
      1 / Math.sqrt(2),
    );
  } else {
    throw new Error('Unknown corruption operation');
  }
  const filtered = applyBiquad(scaled, coefficients);
  if (operation === 'attack100-boost') {
    const localEnd = Math.round(sampleRate * 0.03);
    for (let index = localEnd; index < scaled.length; index += 1) {
      filtered[index] = scaled[index] ?? 0;
    }
  }
  return {
    samples: quantizeStrict(filtered),
    scale,
    coefficients,
    localEndSec: operation === 'attack100-boost' ? 0.03 : null,
  };
}
