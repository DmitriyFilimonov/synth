/** Роль одной стороны слепой A/B-пары. */
export type BlindPairRole = 'original' | 'candidate';

/** Детерминированный план одной пары без файловых путей и хэшей. */
export interface BlindTournamentPairPlan {
  id: string;
  candidateSeed: 1 | 2 | 3 | 4;
  a: BlindPairRole;
  b: BlindPairRole;
}

/** Candidate-сиды, для которых турнир всегда строит четыре пары. */
export const BLIND_TOURNAMENT_SEEDS = [1, 2, 3, 4] as const;

/**
 * Создаёт локальный ГПСЧ, чтобы один сид давал одинаковый план на любом
 * запуске без обращения к файлам или глобальному состоянию.
 *
 * @param seed - Пользовательский сид турнира
 * @returns Функция, которая возвращает числа в диапазоне [0, 1)
 */
function createTournamentRng(seed: number): () => number {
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
 * Строит четыре детерминированные A/B-пары для candidate-сидов 1–4.
 * Две пары показывают оригинал как A и две как B; сид управляет только
 * их порядком. Так пакет сохраняет баланс сторон при любом сиде.
 *
 * @param seed - Целый сид турнира
 * @returns Новый план в порядке pair-01, pair-02, pair-03, pair-04
 * @throws Error если сид не является безопасным целым числом
 */
export function createBlindTournamentPlan(
  seed: number,
): BlindTournamentPairPlan[] {
  if (!Number.isSafeInteger(seed)) {
    throw new Error('--seed must be a safe integer');
  }
  const random = createTournamentRng(seed);
  const aRoles: BlindPairRole[] = [
    'original',
    'original',
    'candidate',
    'candidate',
  ];
  for (let index = aRoles.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    const current = aRoles[index];
    const replacement = aRoles[other];
    if (current === undefined || replacement === undefined) {
      throw new Error('Не удалось перемешать стороны турнира');
    }
    aRoles[index] = replacement;
    aRoles[other] = current;
  }
  return BLIND_TOURNAMENT_SEEDS.map((candidateSeed, index) => {
    const a = aRoles[index];
    if (a === undefined) {
      throw new Error(`Нет стороны A для пары ${index + 1}`);
    }
    return {
      id: `pair-${String(index + 1).padStart(2, '0')}`,
      candidateSeed,
      a,
      b: a === 'original' ? 'candidate' : 'original',
    };
  });
}

/**
 * Пишет публичную русскую инструкцию без сидов, путей, хэшей и сторон
 * оригинала. Название помогает отличить пакеты при прослушивании.
 *
 * @param title - Название турнира
 * @returns Текст README.md
 */
export function renderBlindTournamentReadme(title: string): string {
  return `# ${title}

В пакете четыре слепые пары A/B: \`pair-01\`, \`pair-02\`,
\`pair-03\` и \`pair-04\`. В каждой паре послушайте \`A.wav\` и
\`B.wav\`.

Выберите вариант с более естественной атакой, низом и общим
характером. Можно записать равенство или отметить, что оба варианта
хуже.

Не открывайте \`mapping.json\`, пока не закончите голосование: файл
раскрывает, где лежит оригинал, а где кандидат.

| Пара | A, B, равенство или оба хуже | Комментарий |
| --- | --- | --- |
| pair-01 | | |
| pair-02 | | |
| pair-03 | | |
| pair-04 | | |
`;
}
