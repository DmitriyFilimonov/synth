/** Роль стороны слепой пары для будущего enhance-Q5 протокола. */
export type EnhanceBlindPairRole = 'original' | 'enhanced';

/** Сиды, которые образуют четыре повторных улучшения одного target. */
export type EnhanceBlindSeed = 1 | 2 | 3 | 4;

/** Внутренний план пары; публичные файлы получают только его id. */
export interface EnhanceBlindPairPlan {
  id: string;
  targetIndex: number;
  candidateSeed: EnhanceBlindSeed;
  a: EnhanceBlindPairRole;
  b: EnhanceBlindPairRole;
}

/** Допустимые машинные значения будущего человеческого голоса. */
export type EnhanceBlindVote = 'A' | 'B' | 'equal' | 'both-unusable';

/** Четыре обязательных сида на каждый явно перечисленный target. */
export const ENHANCE_BLIND_SEEDS: readonly EnhanceBlindSeed[] = [
  1, 2, 3, 4,
];

/**
 * Создаёт локальный mulberry32, не изменяя глобальное состояние.
 *
 * @param seed - Сид протокола из приватного manifest
 * @returns Функция, возвращающая числа в диапазоне [0, 1)
 */
function createProtocolRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value =
      (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Возвращает перемешанную копию массива по алгоритму Fisher–Yates.
 *
 * @param values - Исходные значения, которые функция не изменяет
 * @param random - Локальный сидированный ГПСЧ
 * @returns Новый массив в детерминированном случайном порядке
 * @throws Error если при перемешивании обнаружено отсутствующее значение
 */
function shuffled<T>(
  values: readonly T[],
  random: () => number,
): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    const current = result[index];
    const replacement = result[other];
    if (current === undefined || replacement === undefined) {
      throw new Error('Не удалось перемешать пары протокола');
    }
    result[index] = replacement;
    result[other] = current;
  }
  return result;
}

/**
 * Строит четыре пары на target и перемешивает их общий порядок.
 *
 * Внутри каждого target исходник дважды оказывается стороной A и дважды
 * стороной B. Поэтому весь пакет тоже сбалансирован. Публичный id зависит
 * только от позиции после перемешивания и не раскрывает target или сид.
 *
 * @param protocolSeed - Безопасное целое число из приватного manifest
 * @param targetCount - Число явно перечисленных target, больше нуля
 * @returns Внутренний детерминированный план всех пар
 * @throws Error если сид или число target не являются безопасными целыми,
 *   либо targetCount меньше единицы
 */
export function createEnhanceBlindTournamentPlan(
  protocolSeed: number,
  targetCount: number,
): EnhanceBlindPairPlan[] {
  if (!Number.isSafeInteger(protocolSeed)) {
    throw new Error('protocolSeed must be a safe integer');
  }
  if (!Number.isSafeInteger(targetCount) || targetCount < 1) {
    throw new Error('targetCount must be a positive safe integer');
  }
  const random = createProtocolRng(protocolSeed);
  const unnamedPairs: EnhanceBlindPairPlan[] = [];
  for (
    let targetIndex = 0;
    targetIndex < targetCount;
    targetIndex += 1
  ) {
    const sides = shuffled<EnhanceBlindPairRole>(
      ['original', 'original', 'enhanced', 'enhanced'],
      random,
    );
    for (const [
      index,
      candidateSeed,
    ] of ENHANCE_BLIND_SEEDS.entries()) {
      const a = sides[index];
      if (a === undefined) {
        throw new Error(`Нет ориентации для target ${targetIndex}`);
      }
      unnamedPairs.push({
        id: '',
        targetIndex,
        candidateSeed,
        a,
        b: a === 'original' ? 'enhanced' : 'original',
      });
    }
  }
  return shuffled(unnamedPairs, random).map((pair, index) => ({
    ...pair,
    id: `pair-${String(index + 1).padStart(2, '0')}`,
  }));
}

/**
 * Формирует публичную инструкцию только из безопасных идентификаторов пар.
 *
 * @param pairIds - Публичные id в порядке показа
 * @returns README с четырьмя разрешёнными ответами для каждой пары
 */
export function renderEnhanceBlindReadme(
  pairIds: readonly string[],
): string {
  const rows = pairIds.map((id) => `| ${id} | |`).join('\n');
  return `# Слепое прослушивание улучшения бочки

Для каждой пары послушайте \`A.wav\` и \`B.wav\`.

Какой вариант вы оставили бы в миксе?

Запишите строго один ответ: **A**, **B**, **равны** или
**оба непригодны**. Не сравнивайте варианты с другими парами и не
открывайте приватные \`mapping.json\`, \`manifest.json\` и
\`report.json\` до конца голосования.

| Пара | A / B / равны / оба непригодны |
| --- | --- |
${rows}
`;
}

/**
 * Экранирует текст перед вставкой в standalone HTML.
 *
 * @param value - Публичный идентификатор или статический текст
 * @returns Строка без HTML-инъекции
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Строит standalone HTML со ссылками на WAV каждой опубликованной
 * пары.
 *
 * @param pairIds - Публичные id без имён target, job, сидов и ориентаций
 * @returns HTML со встроенными audio controls и четырьмя вариантами ответа
 */
export function renderEnhanceBlindHtml(
  pairIds: readonly string[],
): string {
  const sections = pairIds
    .map((pairId) => {
      const id = escapeHtml(pairId);
      return `<section class="pair">
  <h2>${id}</h2>
  <p>Какой вариант вы оставили бы в миксе?</p>
  <div class="audio-row">
    <label>A<br><audio controls preload="none" src="${id}/A.wav"></audio></label>
    <label>B<br><audio controls preload="none" src="${id}/B.wav"></audio></label>
  </div>
  <fieldset>
    <legend>${id}: выберите один ответ</legend>
    <label><input type="radio" name="${id}" value="A"> A</label>
    <label><input type="radio" name="${id}" value="B"> B</label>
    <label><input type="radio" name="${id}" value="equal"> равны</label>
    <label><input type="radio" name="${id}" value="both-unusable"> оба непригодны</label>
  </fieldset>
</section>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Слепое прослушивание улучшения бочки</title>
  <style>
    body { max-width: 960px; margin: 2rem auto; padding: 0 1rem; font-family: sans-serif; background: #121212; color: #eee; }
    .pair { margin: 1rem 0; padding: 1rem; background: #1e1e1e; border: 1px solid #333; }
    .audio-row { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    audio { width: 100%; margin-top: .5rem; }
    fieldset { display: flex; flex-wrap: wrap; gap: 1rem; margin-top: 1rem; border: 1px solid #444; }
  </style>
</head>
<body>
  <h1>Какой вариант вы оставили бы в миксе?</h1>
  <p>Для каждой пары выберите строго A, B, равны или оба непригодны.
  Не открывайте приватные JSON-файлы до конца голосования.</p>
${sections}
</body>
</html>
`;
}
