# Механика будущего слепого протокола enhance-Q5

Этот документ описывает только упаковку и проверку артефактов. Он не
объявляет реальный Q5 и не разрешает использовать water, reference,
обычный match или C6 вместо независимых плохих записей бочки. До появления
таких записей допустимы только synthetic tests.

## Запуск

```bash
npx tsx src/dataset/enhance-blind-tournament-run.ts \
  --manifest /private/enhance-q5.json \
  --jobs /private/jobs \
  --out /private/new-enhance-q5-package
```

`--out` должен отсутствовать или быть пустым каталогом. Инструмент не
сканирует `--jobs`, не создаёт UI-job и не выбирает кандидатов по
suppression. Он читает только job ID, явно записанные в manifest. После
успеха stdout содержит только число пар, число targets и статус; путь out
и другие секреты не печатаются.

Программный интерфейс:

```ts
const result = await prepareEnhanceBlindTournament({
  manifestPath,
  jobsDir,
  outDir,
});
```

Он возвращает `{ outDir, pairCount, targetCount, status }`, где статус
всегда равен `awaiting-human-votes`. Возврат не содержит mapping и
ориентации.

## Входной manifest, version 1

```json
{
  "version": 1,
  "protocolSeed": 17,
  "independenceConfirmed": true,
  "codeRevision": "0123456789abcdef0123456789abcdef01234567",
  "priors": {
    "path": "priors.json",
    "sha256": "<64 lowercase hex>"
  },
  "numOscillators": 20,
  "maxIterations": 250,
  "enhancementStrength": 0.5,
  "refineIterations": 0,
  "phaseModel": "integral",
  "targets": [
    {
      "id": "<приватное имя независимой записи>",
      "inputSha256": "<64 lowercase hex>",
      "jobs": [
        { "jobId": "<job seed 1>", "seed": 1 },
        { "jobId": "<job seed 2>", "seed": 2 },
        { "jobId": "<job seed 3>", "seed": 3 },
        { "jobId": "<job seed 4>", "seed": 4 }
      ]
    }
  ]
}
```

Относительный `priors.path` разрешается от каталога manifest. Файл приоров
должен существовать и совпасть с записанным SHA-256. Пустой `enhanceAudit`
не принимается даже при формально верном пути приоров.

`independenceConfirmed` — явное подтверждение оператора. CLI не выводит
независимость из имён файлов и отклоняет `false` или отсутствие поля.
Одинаковый input SHA у двух targets тоже запрещён. Для одного target report
предупреждает, что четыре сида остаются одним звуком.

`codeRevision` должен содержать ровно 40 символов lowercase git hex. Это
значение фиксирует заявленную ревизию, но CLI не проверяет её по git и не
доказывает, что jobs создала именно эта ревизия. Поля
`priorsSource`, `codeRevisionSource` и `jobProvenanceSource` равны
`manifest-attestation`. Report прямо предупреждает: canonical patch/WAV
проверены, но сам факт запуска production enhance с указанными приорами и
ревизией остаётся attestation manifest.

## Проверка каждого job

Каждый target перечисляет ровно четыре разных job с каждым сидом 1–4 ровно
один раз. Во всём manifest job ID и target ID не повторяются.

Для каждого job проверяются:

- `status` равен `completed`;
- `params.enhancementStrength` присутствует, больше нуля и совпадает с
  manifest;
- `numOscillators`, `maxIterations`, `seed` и `phaseModel` совпадают с
  manifest;
- `refineIterations` равен нулю; отсутствие поля означает production default
  ноль, как и отсутствие `phaseModel` означает `legacy`;
- `synthConfig` и `matchSynthConfig` не равны `null`, а итоговый patch
  отличается от match patch;
- `enhanceAudit` является непустым массивом; каждый элемент — объект, но
  не массив, с непустыми строками `name` и `detail`, как в TransformAudit;
- `_input.wav`, `_match.wav` и `_result.wav` существуют и содержат mono
  16-bit PCM;
- source, match и result имеют одинаковые `sampleRate` и `numSamples`, а
  sampleRate равен 44100 Гц;
- все `_input.wav` внутри target побайтово совпадают и соответствуют
  `inputSha256`;
- `_result.wav` не повторяет байты `_match.wav`.

До упаковки `generateWav` заново рендерит оба patch с `phaseModel` из
manifest. Этот production renderer поддерживает `delay`, `attack`,
`hardStop` и `quadrature`. Сохранённые match и result должны совпасть с
новым рендером по каждому PCM-отсчёту и по canonical WAV bytes. Поэтому
даже валидный пустой unknown chunk при неизменном PCM вызывает отказ.
Оптимизация и coordinate descent не запускаются.

`parseWav`, SHA-256 и копирование используют один и тот же `Buffer` для
каждого сохранённого WAV. В A/B попадают только исходные байты `_input.wav`
и `_result.wav`; match WAV никогда не подменяет улучшенный вариант.

## Детерминированный план

На каждый target создаются четыре пары. Исходник дважды становится A и
дважды B, поэтому баланс сохраняется и внутри target, и во всём пакете.
Локальный mulberry32 из `protocolSeed` перемешивает ориентации и общий
порядок пар. Других источников случайности в плане нет.

Публичные имена имеют вид `pair-01`, `pair-02` и так далее. Они не содержат
target, job, сид, ориентацию, путь, SHA или метрику. README и standalone
HTML задают вопрос «Какой вариант вы оставили бы в миксе?» и разрешают
только четыре ответа:

| Текст для слушателя | Машинное значение |
| --- | --- |
| A | `A` |
| B | `B` |
| равны | `equal` |
| оба непригодны | `both-unusable` |

HTML воспроизводит `pair-N/A.wav` и `pair-N/B.wav` через audio controls.
Голосование пока не принимается и не подсчитывается.

## Схема пакета

```text
<out>/
  pair-01/A.wav
  pair-01/B.wav
  ...
  README.md
  index.html
  mapping.json
  manifest.json
  report.json
```

WAV, README и HTML предназначены слушателю. Три JSON остаются приватными до
конца голосования:

- `manifest.json` сохраняет нормализованный входной manifest;
- `mapping.json` содержит target, job, seed, orientation, исходные пути и
  SHA-256 для обеих сторон каждой пары, а также provenance match и job JSON;
- `report.json` содержит путь и SHA manifest и приоров, `codeRevision`,
  `jobsDir`, результаты canonical checks и предупреждения.

Постоянные поля результата `report.json`:

```json
{
  "status": "awaiting-human-votes",
  "q5Pass": null,
  "pairVotes": null,
  "independenceSource": "manifest-attestation",
  "priorsSource": "manifest-attestation",
  "codeRevisionSource": "manifest-attestation",
  "jobProvenanceSource": "manifest-attestation"
}
```

Metric gate, автоматический победитель и вердикты Q4/Q5 отсутствуют. Пакет
только ждёт человеческих голосов.

## Атомарная публикация

Сначала завершаются все проверки. Затем packager заполняет sibling
каталог с пометкой `incomplete` и публикует его одним `rename`. При ошибке
он удаляет только staging. Непустой final out не удаляется и не изменяется;
при отказе частичный final out не появляется.

Внутренний runner принимает узкий test-only адаптер только для `writeAtomic`
и финального `publishDirectory`. Публичная обёртка и CLI используют реальные
операции. Тесты заставляют обе операции завершиться ошибкой после создания
staging и проверяют очистку; обычные обязательные ошибки I/O не подавляются.

Повторный запуск с теми же входами и новым out создаёт одинаковые файлы.
В отчёты не записывается текущее время.
