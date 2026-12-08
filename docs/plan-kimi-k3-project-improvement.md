# План улучшения работы над проектом (для Kimi K3)

Дата: 2026-12-06. Автор анализа: предыдущий агент сессии.
Назначение: передать Kimi K3 честную картину состояния проекта,
главные проблемы и конкретный порядок работ. План не меняет цели
проекта (см. AGENTS.md, «Цель проекта и критерии достижения») —
только способ их достигать.

## Актуальный статус после первого прохода

Дата обновления: 2026-12-08. Этот блок фиксирует фактические решения;
разделы 1–2 ниже сохраняют исходный снимок, из которого начался план.

- Этап 0 выполнен. Корневые зависимости восстановлены, остались четыре
  worktrees, старые правки заархивированы, дубли журнала удалены.
  Recovery наблюдает ровно одна automation.
- Этап 1 выполнен. `master` и аннотированный тег `v1.19.0` опубликованы;
  automatic onset discovery влит.
- Текущий релиз — `v1.20.0`: carrier-контроли, diagnostic recovery,
  runner progress, enhance-packager и law diagnostics объединены. Полный
  набор `b74f70b` завершил 556/556, обе сборки и Prettier прошли, ESLint
  дал 0 errors. Релиз не меняет NO GO и открытые Q1–Q5.
- Carrier modulation реализован и проверен на ревизии `29a76ce`.
  Полный набор завершил 504/504, backend/web build и статические проверки
  прошли. После обоих real-контролей ветка перебазирована и влита в `master`
  merge `da26cc6`; численные прогоны остаются привязаны к `29a76ce`.
  Synthetic known-answer доказал эффект модуляции, но не real-качество.
- Real water_15 и BOg завершены на четырёх сидах без errors/warnings.
  На water_15 средний прирост saved beam составил +0.537374 п.п., residual
  RMS reduction — 10.313504%, лучший global — 96.102188% на seed 4.
  На BOg средний прирост составил +1.135977 п.п., residual RMS reduction —
  6.540045%, лучший global — 85.765875% на seed 2. Оба base/discovery gate
  дали NO GO; 98% не достигнуто. По заранее зафиксированному критерию
  carrier modulation закрыт как основная ставка. Все 16 saved patch/WAV
  независимо перерендерены, global совпал точно.
- Q5-пакет `water15-onset-discovery-blind` отозван как протокол сервиса
  улучшения. Пользователь справедливо указал: выбор между исходником и
  reverse-synthesis candidate не проверяет улучшение плохой бочки.
  Pairwise голосов нет, Q5 PASS/FAIL не выставлен, mapping не открыт.
  Пакет остаётся только onset-диагностикой. Это не закрывает Q5.
- Q4-допуски предложены в `q4-tolerance-request.md`, но пользователю не
  хватило контекста вопроса. Решение отложено без принятия/отклонения и без
  Q4 PASS/FAIL. Сначала нужно объяснить характер на правильной enhance-паре. Для Q1–Q3 и Q5 начат сбор новых входов:
  `free-kick-holdout-v1` содержит десять свободных FLAC с зафиксированными
  коммитами, лицензиями и SHA до enhance. Все десять преобразованы в
  mono16/44.1kHz WAV без обрезки и нормализации; `converted.json` хранит
  SHA и media-метаданные. Baseline сохранён с `qualityLawScore=null` и
  `poorKick=null`. Это только две группы происхождения, поэтому сильную
  независимость они не доказывают; enhance ещё не запускался.
- Механический `enhance-blind-tournament-run.ts` влит merge `fd963ac`:
  25/25 synthetic tests и повторная ревизия PASS. Он проверяет настоящие
  input/result enhance-pairs, canonical PCM/WAV и balanced A/B, но оставляет
  происхождение jobs/priors/code как manifest-attestation и всегда ждёт
  человеческих голосов. Реального Q5-пакета и голосов пока нет.
- Разбор текущего pipeline подтвердил: скалярного `qualityLawScore` и
  классификатора `poorKick` нет. Match-only screening Colombo LV1 и Synth
  Kick06 завершён на ревизии `8aa650b`: оба набора имеют 4/4 completed,
  canonical patch/WAV и features. Созданы `law-colombo-lv1.json` и
  `law-synth-kick06.json`; они содержат только candidate metrics, violations
  и provenance. Пустые violations у Kick06 не означают PASS. Оба отчёта
  сохраняют score, `poorKick` и Q1–Q5 равными null; enhance не запускался.
- BOg structural v2 закрыт объединённым отчётом четырёх сидов. Все
  4/4 улучшили saved beam, guards и независимые проверки прошли, но средний
  прирост составил только +0.586360 п.п., residual RMS reduction — 3.396376%.
  Прежний gate дал NO GO. Water_15 structural v2 тоже завершён с NO GO:
  mean Δglobal +0.230195 п.п., residual reduction 2.951304%, improved 4/4,
  guards PASS. Все восемь saved water patch/WAV независимо проверены.

## 1. Исходное состояние на момент передачи

### Фактическое состояние качества

- Цель реверс-синтеза — global suppression ≥ 98%. Лучший независимо
  проверенный результат — **95.609%** (water_15, seed 4, automatic
  onset discovery). До цели ~2.4 п.п.
- На BOg лучший global — **85.047%**. Разрыв между таргетами большой:
  water почти у цели, BOg далеко.
- Water_15 holdout дал **NO GO** по заранее зафиксированному gate:
  mean Δglobal +2.463 п.п. при пороге 4.6. Второй порог (residual RMS
  reduction ≥ 25%) пройден с запасом (31.97%).
- Тогдашняя гипотеза объясняла остаток water seed 4 низкочастотным
  хвостом: 61% остаточной энергии после 120 мс и 48% в полосе 20–120 Гц.
  Для 98% нужна residual energy 0.04% против тогдашних 0.19%. Последующий
  carrier-эксперимент не подтвердил достаточность этого объяснения: NO GO.
- Закон качества (Q1–Q5) не доказан. На момент передачи Q5 ошибочно
  связывался с отсутствием pairwise выбора; позднее протокол отозван,
  потому что исходник против match не проверяет enhance. Q4 ждёт
  согласования допусков. Q1–Q3 упираются в малое число независимых
  «плохих» бочек.

### Активная техническая ветка

`feat/carrier-modulation` (worktree
`/root/.local/share/opencode/worktree/c9a8e6/carrier-modulation`,
база `16fbecd`):

- `ampEnv.quadrature` в `src/synth.ts` реализован и покрыт тестами
  (10/10): кусочно-линейные sine/cosine квадратуры, обе фазовые
  модели, delay, копирование массивов, запрет потери поля в
  10-параметровом векторе. Отсутствие поля сохраняет PCM побитово —
  проверено known-answer хэшами.
- Proposer `src/dataset/carrier-modulation.ts` написан (пары
  stationary control + modulated K1 на ≤4 низких носителя,
  origin `carrier-modulation`), стратегия подключена к
  `residual-structural-proposer.ts`, сборка проходит.
- НЕ сделано: known-answer тесты proposer-а (восстановление известной
  модуляции; >98% там, где stationary K1 не дотягивает; paired
  control; conservative W estimate), полный тестовый набор ветки,
  prettier/lint, коммит, real-прогон.
- Спецификация зафиксирована до численных результатов:
  `docs/spec-carrier-modulation.md` в этом worktree. Пределы, gate и
  W=20000000000 менять после результатов нельзя.

### Фоновые процессы (на момент передачи)

- **BOg structural recovery, process group 555278** (сиды 3–4,
  старый код `60e0b42`, worktree `structural-bounded-history`).
  Работает >6 часов, CPU ~70%, RSS ~218 МБ. **Лог
  `/opt/synth/datasets/structural-beam-bog-v2-recovery.log` пуст,
  выходной каталог ещё не создан** — runner пишет чекпоинт только
  после целого сида. По опыту GrumU v3 один сид занимает 6–24 часа.
  Инструкция по завершению — в automation
  `aut_24b4507d8001Elc8lWBmxEwM4O` (проверка каждые 6 часов):
  объединить ровно четыре сида (1–2 уже в
  `datasets/structural-beam-bog-v2`) с прежним gate, задокументировать,
  затем запустить water_15 v2 и удалить automation.
- Полный тестовый набор на `16fbecd` завершён: **485/485 pass**.
  Clean clone с GitHub: `CLEAN_CLONE_OK` (npm ci, тесты, обе сборки,
  prettier, lint). Ветка `feat/structural-onset-discovery` готова
  к вливанию в master.

## 2. Проблемы на момент передачи (по убыванию вреда)

### P1. Инфраструктура сломана тихо и в нескольких местах

1. **`/opt/synth/node_modules` разрушен** (почти пуст, нет
   tsc/tsx/eslint). Это главный репозиторий, и на его node_modules
   symlink-ами завязаны worktrees. Carrier-modulation уже пришлось
   перелинковать на node_modules соседнего worktree — хрупкая цепочка,
   которая порвётся при удалении того worktree.
2. **30 worktrees**, большинство — detached HEAD с конца ноября.
   Непонятно, какие ещё нужны. Каждый тянет место и внимание.
3. **`/opt/synth` замусорен**: немодифицированный `opencode.json`
   в diff, отладочные `tmp_*.ts` в корне.
4. **Диск 73%** — пока терпимо, но длинные прогоны пишут датасеты.
5. **`docs/log/LOG.md` содержит 14 дублей** записи «2026-11-21: A/B
   по фазе завершён» — журнал перестаёт быть источником правды.
6. Jobs UI живут внутри Docker-контейнера (`/proc/1184/root/app/jobs`)
   — путь исчезнет при пересоздании контейнера; публикации для Q5
   нужно уметь восстанавливать скриптом, а не руками.

### P2. Ветки не сходятся в master

`master` стоит на `e94420f` (v1.18.0). Поверх него: 10 невлитых
коммитов `feat/structural-onset-discovery` (проверены clean clone),
незакоммиченная работа carrier-modulation, и старый recovery считает
на третьей версии кода (`60e0b42`). Чем дольше ветки живут врозь,
тем дороже каждое следующее вливание и тем выше шанс считать
результаты на несовместимых ревизиях.

### P3. Наблюдаемость длинных прогонов около нуля

Recovery работает 6+ часов без единого байта в логе и без каталога
чекпоинтов. Если процесс умрёт на 95% сида — не останется ничего.
Прецедент уже был: перезапуск машины убил BOg v2 после двух сидов,
и восстановление заняло отдельную сессию. Runner-ы должны печатать
прогресс построчно и писать промежуточный чекпоинт чаще, чем раз
в сутки.

### P4. Исследовательская воронка слишком широкая

За две недели: block pursuit, VP, joint projection, localized
transient, delayed CD, full-patch Jacobian, structural beam (три
поколения), onset replay, onset discovery, carrier modulation —
десяток направлений, большинство закрыто с NO GO или «в пределах
шума». Это нормальный поиск, но стоимость каждой итерации высока
(сутки счёта на прогон), а критерий остановки направления нигде
не записан заранее. Правило 3σ (4.6 п.п.) защищает от ложных GO,
но ничто не защищает от бесконечного перебора структурных идей.

### P5. Закон качества стоит на месте

Вся энергия уходит в мэтчинг (путь к 98%), а Q1–Q5 почти не
двигаются: Q5 требует корректного протокола улучшения, Q4 — согласования
допусков, Q1–Q3 — датасета плохих бочек. Прежняя запись о положительном
отзыве «читаемее в миксе» не подтверждена для текущего blind-пакета и не
может служить входом закона. После публикации страницы с плеерами
пользователь поставил под сомнение саму посылку выбора лучшего мэтчинга;
это требует исправить протокол, а не интерпретировать ответ как предпочтение.

## 3. План работ

### Этап 0 — стабилизация (выполнен)

1. Восстановить `/opt/synth/node_modules`: `npm ci` в `/opt/synth`
   (и `cd web && npm ci`). Проверить `npx tsc --version`,
   `npx tsx --version`. После этого вернуть symlink
   carrier-modulation обратно на `/opt/synth/node_modules`.
2. Провести ревизию worktrees: оставить `carrier-modulation`,
   `structural-onset-discovery`, `structural-bounded-history`
   (пока в нём считает recovery), `structural-late-onset` (его
   node_modules временно используется). Остальные detached-worktrees
   удалить `git worktree remove` после проверки `git status` на
   незакоммиченные правки. Не трогать worktree с живым процессом.
3. Очистить LOG.md от дублей (14 копий одной записи от 2026-11-21),
   сохранив по одной. Коммит с пометкой «docs: dedupe log».
4. Убрать `tmp_*.ts` из корня `/opt/synth` (сначала глянуть
   содержимое — вдруг там невывезенная работа) и разобраться
   с diff `opencode.json`.
5. Проверить automation recovery: она должна остаться единственным
   сторожем 555278.

### Этап 1 — свести ветки (выполнен, v1.19.0)

1. Влить `feat/structural-onset-discovery` (`16fbecd`) в `master`:
   полный набор 485/485 и clean clone уже пройдены. Выпустить
   аннотированный тег (minor: новая возможность — automatic onset
   discovery). Пуш master и тега.
2. Перебазировать/перенести carrier-modulation на новый master
   (сейчас база и так `16fbecd`, конфликт маловероятен).
3. После вливания зафиксировать в LOG.md статус: water NO GO и лучший
   global 95.609%. Первоначальная запись об ожидании Q5-голосов позднее
   исправлена: протокол отозван, пакет оставлен для onset-диагностики.

### Этап 2 — carrier modulation (оба таргета завершены с NO GO)

Это главный исследовательский приоритет: residual-анализ показывает,
что недостающая энергия water_15 — низкочастотный хвост, который
модулированный носитель описывает напрямую.

1. Дописать known-answer тесты proposer-а (см. spec):
   - синтетический таргет с известной модуляцией восстанавливается
     (узлы квадратур близки к истинным, global > 98%);
   - stationary K1 на том же таргете не дотягивает — это
     доказательство, что выигрыш даёт именно модуляция;
   - пара control/modulated всегда выходит вместе, origin
     `carrier-modulation`, maxDepth=1, maxGroupSize=1;
   - `estimateCarrierModulation` — консервативная верхняя граница
     фактической работы (проверить неравенство на нескольких входах);
   - отсутствие поля quadrature где-либо в patch сохраняет прежние
     known-answer PCM-хэши.
2. Полный `npm test` в ветке, prettier, lint, build, JSDoc-ревизия.
   Коммит и пуш `feat/carrier-modulation`.
3. Real-прогон по spec: сначала water_15 (от сохранённых
   `structural-onset-discovery-water15-v1` патчей), затем BOg.
   W=20000000000, прежний gate, 4 сида, canonical patch/WAV,
   независимый пересчёт отдельным скриптом (образец —
   `/tmp/opencode/verify-automatic-discovery.ts`; скопировать его
   в репозиторий, в `src/dataset/` или `tools/`, чтобы не жить
   во временном каталоге).
4. **Критерий остановки направления (записать до результатов):**
   если carrier modulation на water_15 не даёт mean Δglobal ≥ 4.6 п.п.
   против текущих saved candidates И не доводит ни один сид до 98% —
   направление закрывается как основная ставка, итог документируется,
   и фокус переносится на расширение №2 из ревизии (finite-support
   attack/decay в automatic поиске) либо на закон качества (этап 4).

**Итог:** water_15 дал mean Δglobal +0.537374 п.п., residual RMS reduction
10.313504%, improved 4/4 и modulated saved 4/4; лучший global — 96.102188%.
BOg дал +1.135977 п.п. и 6.540045%, improved 4/4 и modulated saved 4/4;
лучший global — 85.765875%. Ни один сид не достиг 98%. Независимый verifier
подтвердил все 16 saved patch/WAV и provenance. Условие остановки сработало:
направление закрыто как основная ставка, несмотря на положительный небольшой
эффект. Пороги и W после результатов не менялись.

### Этап 3 — BOg и water_15 structural v2 закрыты с NO GO

Когда 555278 завершится (automation напомнит):

1. Независимо проверить saved patch/WAV сидов 3–4 (перерендер,
   побайтовое сравнение, пересчёт global).
2. Объединить ровно четыре сида (1–2 из `structural-beam-bog-v2`)
   с прежним gate: 4 completed, improved ≥ 3, mean Δglobal ≥ 4.6 п.п.,
   residual RMS reduction ≥ 25%. Не менять пороги после результатов.
3. Записать итог и инфраструктурное восстановление в LOG.md и план,
   отправить refs. Удалить automation recovery.
4. Запустить water_15 v2 (W=20000000000, beamWidth 4 против width 1,
   maxDepth/maxGroupSize=20, maxInner=12, maxBacktracks=16) — если
   к этому моменту carrier modulation не сделал этот прогон
   бессмысленным (при GO carrier modulation старый structural beam
   на water можно не повторять — решение зафиксировать письменно).
5. **Построчная наблюдаемость добавлена до запуска.** Ревизия `d0b0bc8`
   влита merge `e143780`: runner печатает JSON на seed/branch/proposer/
   evaluator candidate и атомарно обновляет `<out>/progress.json`.
   Побочный I/O не меняет solver, W, PCM или gate. Targeted tests — 39/39,
   функциональная ревизия — PASS. Реальный water no-op завершил 4/4 без
   errors/skips, canonical guards прошли, финальный event — `run-completed`.
   События приходят на границах вызовов: synchronous solver не даёт
   самостоятельного wall-clock heartbeat внутри одного candidate. Поэтому
   исходное пожелание «не реже 30 минут» не считается доказанным для
   бесконечно зависшего вызова; `progress.json` показывает последний живой
   этап, но не заменяет resume checkpoint. На момент подготовки real water ждал BOg recovery.

**Итог BOg, 2026-12-07:** recovery завершил сиды 3–4 со статусом 0.
Независимый legacy-verifier подтвердил canonical PCM, global и history всех
сохранённых веток. Объединённый `structural-beam-bog-v2-final/report.json`
содержит ровно четыре сида: improved 4/4, mean Δglobal +0.586360 п.п.,
residual RMS reduction 3.396376%, guards PASS, errors/skips/warnings=0.
Прежний gate дал NO GO. Beam опередил width 1 только на 0.005377 п.п.
Пороги и W после результатов не менялись.

**Итог water, 2026-12-08:** `structural-beam-water15-v2` завершил 4/4 на
`afa16b8` и вышел со статусом 0. Mean Δglobal составил +0.230195 п.п.,
residual RMS reduction — 2.951304%, improved 4/4, guards PASS,
errors/skips/warnings=0. Прежний gate дал NO GO; beam опередил width 1 только
на 0.007017 п.п. Все восемь saved patch/WAV независимо перерендерены,
global и `savedCandidate` подтверждены. Отчёт лежит в
`datasets/structural-beam-water15-v2/report.json`, протокол проверки — рядом
в `independent-verification.json`. Пороги и W не менялись; 98% не достигнуто.

### Этап 4 — разблокировать закон качества (параллельно счёту)

Счёт занимает сутки на прогон; человеческое и аналитическое время
в эти сутки свободно.

1. **Q5: исправить протокол.** Пакет, сравнивающий исходник с match, отозван:
   он не сравнивает плохую бочку до и после улучшения и не может закрыть
   Q5 сервиса. Пользователь не дал pairwise голосов; его замечание
   фиксирует отказ от посылки вопроса, а не слуховой вердикт по восьми
   файлам. Mapping не открывался. Для настоящего Q5 нужны независимые
   плохие бочки и пары исходник/enhance с балансировкой сторон. Спрашивать
   следует, какой вариант пользователь оставил бы в миксе; «равны» и
   «оба непригодны» должны быть явными ответами. До такого пакета Q5
   остаётся открытым, а старый UI служит только onset-диагностикой.
2. **Q4:** таблица кандидатов и точное сравнение готовы. Пользователь
   ответил, что ему не хватает контекста самого вопроса. Решение отложено
   без принятия/отклонения и без Q4 PASS/FAIL. Не повторять запрос чисел
   вслепую: сначала показать на правильной enhance-паре, как меняются высота,
   спад, атака, тело и хвост. Известные отклонения water seed 1 — спад
   +27.857 мс при предложенных 13.55 мс; превышения полос есть у всех сидов.
3. **Q1–Q3:** пользователь обозначил все входы слабыми для цели, включая
   K02. K02 остаётся best-of-set, но не accepted reference. K01/K02 теперь
   являются пользовательски размеченными слабыми электронными входами одной
   группы происхождения; K03–K10 исключены из EDM-задачи по происхождению,
   а не по качеству записи. Публичная страница удалена по просьбе пользователя,
   локальные WAV и `source-review-feedback.json` сохранены. Следующий дефицит —
   принятый скалярный закон и новые независимые электронные источники.
   `weak-electronic-diagnostics` подтверждает перекос атаки K02 в 100–160 Гц:
   88.364013% против медианы эталонов 40.880189%. Низ тела при этом не пуст:
   20–30 Гц занимает 56.055928%, 30–60 Гц — 43.900923%. Модель биения отклонена
   у K01/K02 и принята у 4/8 эталонов. Это измерения для построения закона,
   не готовые пороги и не разрешение усилить саб или атаку.
   `quality-law-v1-screening` выполнен по заранее зафиксированной v1.1 на
   `8790d36`: loudness и weak-check прошли, но LOO дал 6/8, targeted pairs —
   18/24, семейства — 7/5/6. Итог NO GO, пороги не менялись. Независимая
   проверка подтвердила 32/32 WAV и полный gate. Weak-check не является
   holdout или `poorKick`; K01/K02 остаются одним exploratory происхождением.
   Новый `electronic-holdout-v2` содержит 14 WAV из Octal, Fischer и Sonic Pi;
   provenance и SHA зафиксированы до признаков. Независимая репликация v1.2 на
   `a90d47b` сохранила прежний `allReferenceFit` и дала NO GO: separated 9/14,
   targeted 28/42, Octal 9/12, singleton 0/1. Независимая проверка подтвердила
   56/56 WAV и повторный gate. Прежний NO GO не отменяется, новые данные не
   создали accepted law и не доказали плохое качество источников. До принятого
   закона и неприкосновенных новых данных enhance и Q1–Q3 verdict не запускаются.
4. Гипотезу о поздних низких компонентах проверять только как кандидата,
   а не как установленный отзывом закон: late-onset низкочастотная
   компонента может быть структурным признаком, но текущий пакет не дал
   слухового подтверждения. Проверять по протоколу T35/T17 (отложенные
   таргеты, вмешательство, инвариантность к высоте), отдельно от метрики
   реверс-синтеза и от корректного enhance-Q5.

### Этап 5 — процессная гигиена (фоном, по одному пункту за итерацию)

1. **Правило «одна активная исследовательская ветка».** Новое
   направление открывается только после письменного закрытия
   предыдущего (GO/NO GO + критерий остановки следующего — до
   первого числа).
2. **Инструменты из `/tmp/opencode` переносить в репозиторий**, как
   только они пригодились дважды (verify-скрипты, residual-анализ).
   `/tmp` не переживает перезагрузку — это уже стоило потерянного
   лога BOg v2.
3. **Публикации в UI восстановимы.** `blind-tournament-publish.ts`
   хранится в репозитории, id jobs — в `ui-publication.json`. Команда
   восстанавливает восемь WAV/jobs и diagnostic HTML без Docker API и без
   чтения mapping. Реальный повтор дал `created: 0`, `unchanged: 17`;
   оба публичных URL проверены с HTTP 200 и точными WAV bytes.
4. AGENTS.md разросся: при следующем крупном обновлении вынести
   исторические замеры (детерминизм V8, старые A/B) в
   `docs/method-references.md`, оставив в AGENTS.md только
   действующие правила и ссылки.
5. Прогоны считать только на закоммиченной ревизии; `codeRevision`
   в манифесте — обязательное поле (уже правило, но recovery
   считает на коде трёхнедельной давности — впредь перед длинным
   прогоном сначала вливать и тегировать).

## 4. Чего не делать

- Не менять W, gate и пороги после получения результатов. Никогда.
- Не открывать `mapping.json` слепых пакетов до голосования.
- Не принимать эффекты < 4.6 п.п. (3σ) на одиночном прогоне за
  улучшение; для A/B — минимум 4 сида и сравнение средних.
- Не выставлять Q4/Q5 PASS автоматически — только пользователь.
- Не увеличивать бюджеты CD/full-patch VP — направление закрыто,
  выигрыш ищется в новых структурных степенях свободы.
- Не запускать два сборщика/прогона в один выходной каталог
  (прецедент двойного сборщика reference-integral).
- Не доверять «node_modules соседнего worktree» — чинить корень.

## 5. Карта артефактов (чтобы не искать)

| Что | Где |
| --- | --- |
| Активная ветка carrier modulation | `/root/.local/share/opencode/worktree/c9a8e6/carrier-modulation` |
| Спецификация эксперимента | `docs/spec-carrier-modulation.md` (в том worktree) |
| Water holdout, saved candidates, character review | `/opt/synth/datasets/structural-onset-discovery-water15-v1/` |
| BOg discovery + независимая проверка | `/opt/synth/datasets/structural-onset-discovery-bog-v1/` |
| Слепой пакет для onset-диагностики, отзыв Q5 и id UI-jobs | `/opt/synth/datasets/water15-onset-discovery-blind/`, `q5-protocol-review.json` |
| Carrier water_15, canonical patch/WAV и независимая проверка | `/opt/synth/datasets/carrier-modulation-water15-v1/` |
| Carrier BOg, canonical patch/WAV и независимая проверка | `/opt/synth/datasets/carrier-modulation-bog-v1/` |
| Состояние тестов/recovery | `/opt/synth/datasets/structural-onset-discovery-tests-scheduling.json` |
| Free kick provenance и match-only протокол | `/opt/synth/datasets/free-kick-holdout-v1/provenance.json`, `match-screening-launch.json` |
| Colombo и Kick06 candidate diagnostics | `/opt/synth/datasets/free-kick-holdout-v1/law-colombo-lv1.json`, `law-synth-kick06.json`; Q1–Q5=null |
| Слабые входы и объективная диагностика | `free-kick-holdout-v1/source-review-feedback.json`, `weak-electronic-diagnostics/{beat-report.json,wav-diagnostics.json}`; все слабые для цели, K02 не accepted reference, Q1–Q5=null; публичная страница удалена |
| Кандидатный закон v1.1 и NO GO | `docs/spec-quality-law-v1.md`, `free-kick-holdout-v1/quality-law-v1-screening/{report.json,independent-verification.json}`; LOO 6/8, targeted 18/24, enhance не запускался |
| Независимая репликация v1.2 и NO GO | `docs/spec-quality-law-v1_2.md`, `electronic-holdout-v2/{provenance.json,conversion-verification.json,quality-law-v1_2-screening/report.json,independent-verification.json}`; targeted 28/42, overall NO GO |
| BOg сиды 1–2 и 3–4 (готовые) | `/opt/synth/datasets/structural-beam-bog-v2/`, `/opt/synth/datasets/structural-beam-bog-v2-recovery/` |
| BOg итог четырёх сидов и gate NO GO | `/opt/synth/datasets/structural-beam-bog-v2-final/report.json` |
| Независимые проверки BOg | `seeds1-2-independent-verification.json` и `seeds3-4-independent-verification.json` в исходных каталогах |
| Water structural v2 и gate NO GO | `/opt/synth/datasets/structural-beam-water15-v2/report.json`; независимая проверка — `independent-verification.json` |
| Независимый verifier новых reports | `src/dataset/verify-structural-screening.ts`; старые BOg reports проверены legacy-скриптом на том же численном коде |
| Residual-анализ WAV | `src/dataset/analyze-residual.ts` в ветке carrier modulation |
| Target water_15 | `/opt/synth/raw/water_15_kick.wav`, SHA-256 `88ee0812…239037` |
| UI jobs (Docker) | `/proc/1184/root/app/jobs` |

## 6. Критерий успеха этого плана

Через неделю работ должно быть истинно всё из списка:

1. `master` содержит onset discovery, тег выпущен, worktrees ≤ 5.
2. `/opt/synth/node_modules` цел, все symlink-и ведут на него.
3. Carrier modulation имеет численный вердикт GO/NO GO на water_15
   по заранее записанному критерию.
4. BOg v2 закрыт объединённым четырёхсидовым вердиктом.
5. По Q5 получены голоса по корректному enhance-протоколу (или пользователь
   явно отказался уже от такого протокола), по Q4 — согласованные либо
   отклонённые допуски. Отзыв ошибочного match-пакета этот пункт не закрывает.
6. LOG.md без дублей и отражает всё перечисленное.

Главная цель не меняется: global ≥ 98% на пути мэтчинга и доказанный
закон качества для сервиса улучшения. Этот план лишь убирает трение,
которое сейчас замедляет каждую итерацию к ней.
