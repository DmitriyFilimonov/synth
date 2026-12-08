# Журнал работ

Здесь я фиксирую, что сделано и почему. Пишу по датам, от свежего к старому внутри дня. Цель — чтобы по журналу можно было повторить шаги из любого тега.

## 2026-12-08: Независимая репликация v1.2 тоже получила NO GO

Собран новый `electronic-holdout-v2` из трёх независимых происхождений: все 12 Octal house-core kicks, Fischer TR-808 и Sonic Pi Electro. Репозитории и коммиты зафиксированы, лицензии CC0. Octal и Fischer скопированы побайтово, Sonic Pi преобразован из стерео FLAC в mono/16-bit/44.1kHz без нормализации и обрезки. Все 14 WAV прошли строгий parser; feature analysis начался только после заморозки provenance. Публичная страница не создавалась.

`docs/spec-quality-law-v1_2.md` заранее зафиксировал неизменный score v1.1 и replication gate. Runner использует буквальный `allReferenceFit` старого отчёта, а не обучает его заново. Методическая и декомпозиционная ревизии проверили topology 14×3, per-origin counts, прежний NO GO и публикацию. После исправления guards добавлены safe ID, duplicate-output отказ, `mkdtempSync`, hard link без clobber и публикация `report.json` последним. Вложенный `corruptions/report.json` отдельно проверен. Targeted tests завершились 35/35, полный regression-набор — 591/591 без fail/cancelled/skipped за 11:36.81, TypeScript, ESLint и Prettier прошли.

Реальный прогон на `a90d47b39284f1b74b992efdd3e3ccddd2f6f633` дал NO GO. Loudness median/max составили 0.000144/0.003779 и прошли. Separated targets — 9/14, targeted pairs — 28/42 при пороге 39. Octal дал 9/12 при пороге 11, Fischer и Sonic Pi — по 0/1. Семейства sub-cut, attack100-boost и high-cut дали 12/14, 9/14 и 7/14; медианы целевого штрафа составили 2.397612, 0.282357 и 0.000020, а разницы score — 26.028023, 5.494561 и 0.012175. Пороги и источники после результата не менялись, enhance не запускался.

`overallScreeningGo=false` сохраняет прежний NO GO независимо от новых данных. Независимый `independent-verification.json` подтвердил 56/56 WAV, SHA, исходную длину, профили, score и topology gate. Репликация не подтвердила v1.1 и не создала accepted law или `poorKick`. Это также не доказывает, что Octal, Fischer или Sonic Pi плохие: score покрывает только три направления и не измеряет общее качество. Q1–Q5 остаются null.

## 2026-12-08: Кандидатный закон v1.1 получил NO GO

`docs/spec-quality-law-v1.md` заранее зафиксировал три WAV-признака, RBJ-порчи, targeted gate и критерии остановки. Методическая ревизия сначала отклонила FFmpeg-ширину и слабый gate, затем дала PASS; декомпозиционная ревизия нашла и помогла закрыть обход топологии с дубликатами порч. JSDoc-ревизии не меняли логику. Реальный запуск выполнен на `8790d36c1df54156695bb566e59df1b5d088f339` с frozen manifest и `--inputs-sha c517…e4e`. Targeted tests завершились 23/23, полный набор — 579/579 без fail/cancelled/skipped, TypeScript, ESLint и Prettier прошли.

Реальный `quality-law-v1-screening/report.json` дал NO GO. Loudness median/max составили 0.000055/0.000549 и прошли контроль. LOO separated references остановился на 6/8 при пороге 7/8, targeted corruption pairs — на 18/24 при пороге 22/24. Семейства sub-cut, attack100-boost и high-cut дали 7/8, 5/8 и 6/8; медианы прироста целевого штрафа составили 1.715014, 0.270915 и 0.231320. Две атаковые семьи не достигли 0.5, поэтому общий score не скрывает провал целевых признаков.

Weak-electronic-screening-check формально прошёл: floor 44.010199, K01=0.020940, K02=0.559682. Это не независимый holdout, не классификатор `poorKick` и не проверка относительного выбора пользователя. Оба файла принадлежат одному банку, а признаки выбирались после exploratory-наблюдений. NO GO не делает их хорошими, а PASS weak-check не делает закон принятым. Пороги и признаки после результата не менялись, enhance не запускался, Q1–Q5 остаются null.

Независимый `independent-verification.json` подтвердил 32/32 corruption/control WAV: SHA, mono16/44.1kHz, профили и score совпали, topology gate повторился. Это закрывает v1.1 без подгонки. Следующая версия требует неприкосновенных ранее электронных данных и нового заранее записанного протокола, а не усиления низа или атаки по текущему score.

## 2026-12-08: Слабые электронные входы получили WAV-диагностику, страница удалена

Пользователь дал абсолютную оценку для текущей задачи: все десять исходников слабые, включая K02, который остаётся лишь лучшим внутри слабого набора. K03–K10 по-прежнему исключены из EDM-направления как акустические записи, а не как плохие записи вообще. K01 и K02 теперь могут служить пользовательски обозначенными слабыми электронными входами, но принятого скалярного закона и вычисляемого `poorKick` это не создаёт. Q1–Q5 остаются null.

По просьбе пользователя удалены публичная страница, её dataset-снимок и издатель. Исходные WAV, provenance, отзыв и отчёты сохранены локально. Проверка старого URL и путей WAV/feedback вернула только стандартную HTML-оболочку приложения размером 400 байт без контента удалённой страницы. Другие diagnostic-страницы не затронуты.

`weak-electronic-diagnostics/beat-report.json` сравнивает K01/K02 со всеми восемью существующими эталонами. Модель приняла биение у четырёх эталонов и отклонила у обоих новых файлов: validation R² у K01 равен −14.541927, у K02 — −0.313482. Отказ модели не доказывает физическое отсутствие биения. `wav-diagnostics.json` сохраняет доли полос каждого исходника, поэтому громкость не определяет сравнение. У K02 в атаке полоса 100–160 Гц занимает 88.364013% против медианы эталонов 40.880189%, разница +47.483823 п.п. В теле 20–30 Гц занимает 56.055928%, 30–60 Гц — 43.900923%; у эталонов медиана 30–60 Гц равна 96.301889%. Следовательно, замечание о низе нельзя автоматически превращать в общее усиление саба. Crest K02 составил 10.859542 дБ против медианы 9.058496 дБ; качество транзиента этим числом не определяется. Суммы долей проверены для всех десяти профилей и 60 участков. Отчёты остаются diagnostics-only, enhance не запускался.

## 2026-12-08: K02 лучший из набора, но не хороший эталон

Пользователь уточнил целевой контекст: progressive trance, techno, house, french и disco. K03–K10 являются акустическими записями барабана и не подходят этой задаче по происхождению, но не становятся из-за этого плохими записями. K01 и K02 электронные. Пользователь назвал K02 лучшим в наборе, при этом явно отделил относительный выбор от качества: лучший не значит хороший, остальные просто хуже. Многочасовое субъективное прослушивание не дало бы уверенности, поэтому запрос абсолютных меток прекращён. Этот отзыв не является Q5-голосованием.

`source-review-feedback.json` фиксирует `bestOfSet=K02`, `bestDoesNotMeanGood=true`, `acceptedGoodReference=false` и отсутствие абсолютных ярлыков. `qualityLawScore`, `poorKick` и Q1–Q5 остаются null. RMS у K02 на 2.888808 дБ выше, чем у K01; это измеренный конфаундер для будущего сравнения с выровненной громкостью, а не объяснение или опровержение выбора пользователя.

Публичная страница обновлена до `relative-preference-k02-absolute-quality-unestablished`: она больше не просит разметку и показывает относительный выбор и ограничения. Атомарное обновление заменило три дерева, повторный запуск оставил их `unchanged`. Публичный индекс и `feedback.json` возвращают 200, все десять WAV повторно совпали по SHA. Enhance по-прежнему не запускался.

## 2026-12-08: Исходные бочки подготовлены к независимой разметке

Для Q1–Q3 опубликована страница `http://176.124.213.152:3000/free-kick-holdout-v1/` с десятью исходными WAV и лицензиями. Она просит пользователя отметить каждый ID как «плохой исходник», «пригодный оригинал» или «не уверен». Это не A/B-голосование и не Q5: enhance отсутствует, страница не сохраняет ответы и не считает качество. Manifest имеет `status=awaiting-user-source-labels`, `userLabels=null`, score/`poorKick`/Q1–Q5=null.

Постоянный `free-kick-holdout-v1/publish-source-review.cjs` проверяет SHA исходников и атомарно восстанавливает публикацию в dataset и оба static root. Первый запуск создал три одинаковых дерева, повторный оставил все `unchanged`. HTTP-проверка получила 200 для индекса, четырёх лицензионных файлов и всех десяти WAV; каждый сетевой SHA-256 совпал с `converted.json`. Публичный URL тоже вернул 200. Дальше нужны человеческие метки пользователя: без них независимые `poorKick` и следующий enhance-протокол остаются заблокированными.

## 2026-12-08: Water_15 structural v2 завершён с NO GO

`structural-beam-water15-v2` на ревизии `afa16b8` завершил все четыре сида и вышел со статусом 0 за 25:49:26; maximum RSS составил 348608 КБ. Beam Δglobal/residual RMS reduction по сидам: +0.375005 п.п./4.611337%, +0.231873/3.394765%, +0.283842/3.396246% и +0.030058/0.402868%. Saved global составил 92.242761, 93.401567, 91.926321 и 92.568946%. Это не новый лучший water_15: прежние automatic onset и carrier сохраняют более высокие результаты.

Финальный gate получил 4/4 completed и improved 4/4, errors/skips/warnings=0, guards PASS. Средний прирост составил только +0.230195 п.п. при пороге 4.6, residual RMS reduction — 2.951304% при пороге 25%. Width 1 дал +0.223178 п.п., поэтому beam опередил контроль лишь на 0.007017 п.п. Итог — NO GO. W, глубина, группа, solver limits и пороги не менялись; 98% не достигнуто.

Независимый `verify-structural-screening.ts` перерендерил все восемь saved patch/WAV и точно повторил global. Каждая refined-ветка содержит `savedCandidate`, candidate key присутствует в history, origin=`legacy-fft`; quadrature не используется. Протокол сохранён в `structural-beam-water15-v2/independent-verification.json`. Offline-результат не подключает production, не запускает CD или enhance и не выставляет Q4/Q5 или закон качества.

## 2026-12-07: Match-only screening новых бочек завершён

Colombo BassDrum-LV1 и Synth Kick06 завершили по четыре сида на ревизии `8aa650b`: 300 итераций, 50 осцилляторов, integral, attackBoost=1. Общий сценарий вышел со статусом 0 за 15:42:08, maximum RSS составил 211280 КБ; `enhanceStarted=false`. Исходные SHA совпали с launch-протоколом: Colombo `597955…ed59`, Synth `cb1f21…b6d4`. Все восемь patch.json побайтово воспроизводят свои result.wav, features читаются у каждого сида. Это восемь повторных прогонов двух исходников, а не восемь независимых звуков.

Global/J по сидам Colombo составили 85.794156/86.483109, 85.488845/86.300064, 85.581864/86.504042 и 86.376189/87.087378%. У Kick06 получились 58.521013/73.442542, 51.452975/56.574706, 48.437504/53.603122 и 44.569158/49.085658%. Эти числа описывают только reverse-synthesis match; по ним не ставится ярлык плохой бочки и не выбирается удобный сид.

Созданы `free-kick-holdout-v1/law-colombo-lv1.json` и `law-synth-kick06.json`. У Colombo медианы bodySweepMedian=0.970484, top3Share=0.412474, top3MaxFreq=105.134868 Гц, lowBandEffectiveCount=12.135893; списки violations содержат 2/3/2/3 записи. У Kick06 медианы равны 2.011233, 0.646310, 61.105668 Гц и 5.461952 соответственно; все четыре списка violations пусты. Пустой список не означает PASS: оба отчёта имеют статус `candidate-diagnostics-only`, `independentConfirmations=1` на исходник, `qualityLawScore=null`, `poorKick=null` и Q1–Q5=null. Synth Kick06 остаётся синтезаторным источником, а не микрофонной записью. Два разных происхождения не доказывают общий закон, поэтому enhance и Q5-пакет не запускались.

## 2026-12-07: BOg structural v2 завершён с NO GO, water_15 запущен

Recovery штатно завершил сиды 3–4 на численном коде `60e0b42` и вышел со статусом 0 за 16:20:46; maximum RSS составил 445392 КБ. Seed 3 дал beam Δglobal +1.065515 п.п. и residual RMS reduction 6.360507%, seed 4 — +0.565575 п.п. и 3.040981%. Legacy-verifier независимо перерендерил saved beam/width1 обоих сидов: patch воспроизводит WAV, saved совпадает с proposed, global и candidate key согласованы с history. Коммиты после `60e0b42` в verifier-worktree меняли только документацию, поэтому численный код совпал с runner.

Финальный `datasets/structural-beam-bog-v2-final/report.json` объединяет ровно четыре сида через прежний `evaluateStructuralBeamGate`. Все 4/4 улучшили saved beam, errors/skips/warnings равны нулю, guards прошли. Средний прирост составил только +0.586360 п.п. при пороге 4.6, residual RMS reduction — 3.396376% при пороге 25%. Width 1 дал +0.580983 п.п., поэтому beam опередил контроль лишь на 0.005377 п.п. Итог — NO GO; это не инфраструктурный сбой и не новый лучший BOg. Все восемь saved patch/WAV четырёх сидов независимо проверены. W, глубина, размер группы, solver limits и пороги не менялись.

После полной проверки запущен `structural-beam-water15-v2` на ревизии `afa16b8` (`v1.20.0`), process group 700964, worker 700999. Используются заранее зафиксированные четыре сида, W=20000000000 на ветвь, beam 4 против width 1, maxDepth/maxGroupSize=20, maxInner=12, maxBacktracks=16 и mode=vp. Target SHA совпал с preflight, выходной каталог был пуст. Runner уже пишет JSON-события и `progress.json` в `datasets/structural-beam-water15-v2`. Итоговый gate ещё не получен; Q4/Q5 не выставляются.

## 2026-12-06: v1.20.0 объединяет инфраструктуру проверок

Код `b74f70b` объединяет carrier quadrature и закрытые real-контроли, diagnostic blind recovery, candidate progress, enhance listening packager и four-seed law diagnostics. Полный набор завершил 556/556 без fail/cancelled/skipped за 21:32.45, maximum RSS 412164 КБ, exit 0. Backend/web build и Prettier прошли, полный ESLint дал 0 errors и 68 прежних warnings. Повторные ревизии observer, enhance-packager, law-runner и quiet init дали PASS. Версия пакета поднята до 1.20.0, CHANGELOG фиксирует ограничения; аннотированный тег публикуется одним шагом с master.

Релиз не закрывает цели качества. Carrier получил NO GO на обоих таргетах, 98% не достигнуто. Q4 отложен из-за недостатка контекста, Q5-голосов и настоящих enhance-jobs нет. Новые Colombo/Synth файлы ещё проходят match-only screening, а BOg recovery и последующий water structural v2 остаются отдельными обязательными численными пунктами. Пороги и W после результатов не менялись.

## 2026-12-06: Carrier modulation получил NO GO, Q5-протокол исправлен

Carrier modulation доведён до ревизии `29a76ce` поверх `v1.19.0` и отправлен в `feat/carrier-modulation`. Полный набор завершил 504/504 без fail/cancelled/skipped за 15:11.55, backend/web build, Prettier и ESLint прошли; новых lint-ошибок нет. Декомпозиционная ревизия после исправлений дала 12 PASS без WARN/FAIL, JSDoc дополнен. Рефакторинг renderer проверен против `16fbecd` на 159160 отсчётах в legacy/integral с точным совпадением. Synthetic native known-answer даёт modulated 99.624% против stationary 50.470%, но это только механический контроль.

Real `carrier-modulation-water15-v1` завершён за 2:49.16 со статусом 0: 4/4 completed/improved, errors/skips/warnings=0, mean Δglobal +0.537374 п.п., mean residual RMS reduction 10.313504%, base и discovery NO GO. По сидам saved beam global составил 94.815903, 95.534124, 94.768486 и 96.102188%; приросты равны 0.727429, 0.548616, 0.380208 и 0.493243 п.п. Все четыре saved beam содержат quadrature, exact candidates 8/8/4/6, beam и width 1 совпали. Независимый `verify-structural-screening.ts` перерендерил все восемь patch/WAV, точно повторил global и подтвердил savedCandidate/origin. Ни один сид не достиг 98%, средний прирост ниже 4.6 п.п., поэтому заранее записанный критерий закрывает направление как основную ставку. W и gate не менялись.

Residual seed 4 снизил энергию остатка с 0.192814% до 0.151929% от target, но для 98% нужно 0.04%. Доля остатка в 20–120 Гц снизилась с 48.29% до 35.08%, однако доля 120–800 Гц выросла до 48.00%; модуляция низа не закрыла общий остаток. Это объясняет отрицательный итог и запрещает выдавать небольшой global gain за достижение цели.

Закрывающий `carrier-modulation-bog-v1` выполнен на той же ревизии `29a76ce`, W=20000000000 и прежнем gate за 2:48.36. Завершены 4/4 без errors/skips/warnings, improved 4/4, mean Δglobal +1.135977 п.п., mean residual RMS reduction 6.540045%, base/discovery NO GO. Saved beam global по сидам: 83.635448, 85.765875, 84.125217 и 83.374853%; приросты: 0.902398, 0.718868, 0.806921 и 2.115720 п.п. Beam и width 1 совпали. Все восемь saved patch/WAV независимо перерендерены, global совпал, quadrature и origin подтверждены. Лучший BOg вырос до 85.765875%, но 98% не достигнуто, а оба средних эффекта ниже 4.6 п.п. Остаток лучшего по приросту seed 4 всё ещё составляет 2.763955% энергии target против 0.04%, нужных для 98%; 59.14% остатка лежит в 120–800 Гц. Это подтверждает закрытие направления, а не пересмотр gate.

Отдельно пользователь поставил под сомнение Q5-вопрос «какой мэтчинг лучше». В каждой паре лежат исходный water_15 и reverse-synthesis candidate, а не плохая бочка до и после enhance. Такой пакет не проверяет сервис улучшения. Голосование отозвано без pairwise verdict и без Q5 PASS/FAIL; mapping не открывался. Протокол сохранён в `water15-onset-discovery-blind/q5-protocol-review.json`. Правильный Q5 должен сравнивать независимую плохую бочку с результатом enhance и допускать ответ «оба непригодны». Отзыв ошибочного пакета не закрывает Q5.

До этого пользователь не мог найти файлы в UI. Создана и проверена публичная страница `http://176.124.213.152:3000/q5-water15.html` с четырьмя A/B-плеерами; WAV побайтово совпали с пакетом. Q4-кандидаты записаны в `q4-tolerance-request.md`, но не согласованы. Временный structural-late-onset worktree удалён после восстановления корня; на тот момент остались четыре worktrees. План Kimi обновлён фактическими итогами и исправленным этапом Q5.

Восстановление публикации перенесено в `src/dataset/blind-tournament-publish.ts` на коммите `96e47e9`. После ревизии добавлены проверки sampleRate/длины, diagnostic-имена, `diagnosticOnly`, no-clobber link и порядок WAV перед completed JSON; UI больше не показывает ложный suppression 0% и недоступный Download JSON. Targeted tests завершили 6/6, backend/web build и повторная функциональная ревизия прошли. Восемь старых JSON сохранены в `/tmp/opencode/blind-diagnostic-migration-1796588425173`, затем мигрированы без чтения mapping. Первый запуск создал одну HTML и оставил 16 files unchanged, повторный создал 0 и оставил 17. То же подтверждено для старого URL. Публичные `onset-water15.html` и `q5-water15.html` возвращают HTTP 200 и одинаковую диагностическую страницу без призыва голосовать; API возвращает diagnosticOnly=true, WAV побайтово совпал. Публичный manifest и README тоже лишены Q5-имён. Carrier code и recovery влиты в master merge `da26cc6`; полный набор этой ревизии завершил 510/510 без fail/cancelled/skipped за 26:21.28, maximum RSS 410364 КБ, exit 0. Master через `18eb708` отправлен на GitHub.

Наблюдаемость structural runner реализована на `d0b0bc8` и влита merge `e143780`. Reporter печатает metadata-only JSON на seed/branch/proposer/evaluator candidate и атомарно обновляет `<out>/progress.json`; ошибки observer/writer/logger не меняют поиск, W или gate. Повторный набор завершил 39/39, build/Prettier/ESLint и функциональная ревизия прошли. Реальный `structural-beam-water15-v2-observer-preflight` в no-op завершил 4/4 без errors/skips, guards прошли, `progress.json` закончился `run-completed`, temp отсутствует. События не создают wall-clock heartbeat внутри одного synchronous candidate и не являются resume checkpoint; это ограничение явно сохранено в плане. Launch-протокол real water v2 зафиксирован, запуск ждёт BOg recovery.

Для нового качества собраны десять свободных FLAC из FreePats: две группы происхождения, CC0 и GPL-2.0-or-later с composition exception. Коммиты, лицензии и SHA зафиксированы в `free-kick-holdout-v1/provenance.json` до enhance. FFmpeg 6.1.1 преобразовал 10/10 в mono16/44.1kHz WAV без нормализации и обрезки; `converted.json` подтверждает SHA, длительности и media-метаданные. Строгий parseWav прошёл все файлы. `baseline-character.json` сохраняет f0, спад, RMS и полосы с `qualityLawScore=null` и `poorKick=null`; измерения не используются как самодельный закон или выбор по итогу enhance. Enhance не запускался.

Ревизия существующего law-pipeline показала, что `law-metrics.ts` возвращает вектор кандидатных признаков патча, а не принятый `qualityLawScore`; `poorKick` и пороги Q1–Q3 не реализованы. WAV-only f0/RMS/полосы остаются диагностикой. Поэтому нельзя честно классифицировать новые файлы как плохие по текущему коду или по будущему приросту enhance. До запуска зафиксирован `match-screening-launch.json`: один представитель каждой группы по происхождению, Colombo BassDrum-LV1 SHA 597955… и Synth Kick06 SHA cb1f21…, четыре сида, 300 итераций, 50 осцилляторов, integral, attackBoost 1, ревизия `8aa650b`. Отдельный worktree запускает два match-only dataset с PROGRESS/DONE и features; enhance, выбор лучшего сида и Q1–Q5 verdict запрещены протоколом. Один Synth не считается микрофонной записью, а два файла не дают общего независимого закона.

Механика будущего enhance-Q5 завершена отдельно: `enhance-blind-tournament-run.ts` принимает только явные четыре enhance-job на target, проверяет audit name/detail, приоры/input SHA, match/final patch и canonical PCM/WAV, строит seeded-balanced input/result pairs с ответом «оба непригодны». После исправления WARN добавлены 40hex codeRevision и явные manifest-attestation для priors/code/job provenance, hardStop known-answer, JUNK-chunk byte guard, staging failure cleanup и stdout без путей. Targeted tests — 25/25, повторная функциональная ревизия — PASS, merge `fd963ac` опубликован. Полный набор `fd963ac` завершил 539/539 без fail/cancelled/skipped за 28:08.59, maximum RSS 412840 КБ, exit 0. Это не реальный Q5: независимые плохие labels, enhance-jobs и человеческие голоса отсутствуют.

Для Q4 подготовлен `q4-tolerance-impact.json`: все f0 попадают в предложенные 5.32 цента, seed 1 превышает предложенный допуск спада, а полосы выходят за предложенные maxObserved на 6/7/3/3 полосах по сидам. При одновременном принятии всех условий ни один кандидат не получил бы PASS, но автоматический verdict не выставлен. На запрос согласования пользователь ответил: «Мне не хватает контекста, чтобы понять сам вопрос». Это зафиксировано как `deferred-needs-context`, не как принятие или отклонение. Числа нельзя применять как согласованные. Следующий разговор о Q4 должен начинаться с понятной enhance-пары и конкретных изменений высоты, длительности, атаки, тела и хвоста.

## 2026-12-06: v1.19.0 объединяет onset discovery, инфраструктура восстановлена

`feat/structural-onset-discovery` влита в master без конфликтов. Ревизия `16fbecd` перед этим завершила 485/485 тестов; чистый клон с GitHub прошёл установку зависимостей, тесты, обе сборки, Prettier и ESLint. После вливания backend/web build, Prettier и lint повторно прошли. В master вошли automatic late-onset discovery, provenance audit и слепой Q5-packager. Лучший независимо проверенный global остаётся 95.608945% на water_15 seed 4. Water holdout получил NO GO при среднем приросте +2.463097 п.п.; BOg прошёл gate с лучшим global 85.047007%. Ни один результат не достиг 98%. Blind-пакет опубликован, mapping не открывался. На тот момент Q5 ошибочно ждал голосов по парам; последующая ревизия отозвала протокол и оставила пакет только для onset-диагностики. Q4 — согласования допусков.

Восстановил `/opt/synth/node_modules` и `web/node_modules` через `npm ci`; TypeScript, tsx, ESLint и Prettier снова запускаются из корня. Удалил 25 старых worktrees после проверки процессов и статусов. Осталось пять: основной репозиторий, carrier-modulation, structural-onset-discovery, structural-bounded-history с живым recovery и structural-late-onset как временный источник зависимостей. Все symlink-и активных веток снова ведут на `/opt/synth/node_modules`. Незакоммиченные старые исходники и отчёты сохранены с бинарными patch-файлами и SHA-256 в `datasets/worktree-cleanup-20261206/`; пользовательский `opencode.json` не менялся и не коммитился. Три отладочных `tmp_*.ts` удалены после чтения. Повторы A/B в журнале объединены с сохранением чисел, идентификаторов jobs и ограничений вывода.

Recovery group 555278 продолжает считать сиды BOg 3–4 на старом коде `60e0b42`; его worktree не удалён. Лог пока пуст, поэтому наблюдаемость остаётся известным дефектом. Перед следующим длинным запуском runner должен печатать прогресс и чаще сохранять чекпоинты.

## 2026-12-06: Automatic onset discovery проверен на BOg и water_15

Сначала опубликована `v1.18.0` на `e94420f160eff8dc0feec5da419563955d2de8d6`: master и аннотированный тег отправлены на origin, чистый клон после `npm ci` завершил 448/448, backend/web build, Prettier и lint без ошибок. Повторный параллельный прогон был инвалидирован заменой `node_modules` на ходу и не используется как quality evidence; протокол лежит в `datasets/structural-onset-replay-tests-invalidated-npm-ci.json`.

Ветка `feat/structural-onset-discovery` продолжает работу от этого тега. Первый чекпоинт `f91b7b3` измеряет pursuit dictionary и slot ranking. Второй `2781cbb` извлекает pure onset core, добавляет K1/K2 fit ledger, automatic paired proposals и discovery gate. Default oracle/native solver сохраняет прежний profile; raw-navigation использует явный profile 24/6/4/12/2, чтобы conservative expansion и все 38 exact calls помещались в прежний W.

Первый automatic mixed K2 без injections сразу нашёл onset 0/300 и превысил 98%. Одиночный поздний 80 Гц/onset 9000 сначала дал только 84.6913276931765%: dictionary нашёл onset, но delay-zero ranking оставил длительную огибающую и FFT-частоту 79.63 Гц. Я не ослабил тест, а добавил measured delayed refinement: envelope bank на найденном onset, пять шагов частоты и соседние onset. После этого одиночный и mixed controls превышают 98%, empty residual детерминирован и остаётся внутри estimate. Связанный профиль завершил 93/93 без fail/cancelled/skipped; полный набор и независимые ревизии идут отдельно.

Real BOg ещё не запущен. Static preflight `/tmp/opencode/preflight-bog-discovery.ts` проверил четыре исходных pre-delay patch: 50 активных осцилляторов, 20046 PCM-отсчётов, usefulEnd 11528. Для каждого сида expansion estimate равен 9933987234, все 6 K1 и 32 K2 evaluator calls добавляют 1379405352, итог 11313392586 меньше W=20000000000. Протокол сохранён в `datasets/structural-onset-discovery-bog-v1-preflight.json`. Таким образом paired zero помещается в бюджет до solver, но automatic качество и gate ещё не измерены.

Pre-review полный набор завершил 474/474. Функциональная ревизия сначала нашла смешанный propose, delayed→0, непривязанный certificate, дубли ledger и mutable profiles; все замечания исправлены, повторная ревизия дала PASS. Численная ревизия подтвердила solver/PCM/W, но отклонила provenance по внешнему boolean. Теперь full/compact history хранит `proposal.origin`, runner пишет отдельный canonical `savedCandidate`, а replay-shaped origin и unchanged saved получают FAIL в новых controls. Automatic mixed/late после этих правок снова прошли 3/3. Финальный полный набор после JSDoc завершил 478/478 без fail/cancelled/skipped, backend/web build и Prettier зелёные, ESLint без ошибок.

Real `structural-onset-discovery-bog-v1` завершён на `5d9559c` за 56:36.02 со статусом 0 и maximum RSS 228876 КБ. Base gate PASS и discovery gate PASS: 4/4 completed/improved, errors/skips/warnings=0, mean Δglobal +7.561222140659979 п.п., mean residual RMS −30.51422146043265%, delayed saved 4/4. По сидам global: 77.63433944885129→82.73304982642452, 78.02631081632931→85.04700728823228, 75.64555866913327→83.31829514080876 и 70.80638742327959→81.25913266476782%; exact candidates 36/38/28/36. Независимый `/tmp/opencode/verify-automatic-discovery.ts` перерендерил все восемь saved patch/WAV, точно повторил global, нашёл каждый savedCandidate в history и подтвердил origin=pursuit-onset. Протокол лежит в `datasets/structural-onset-discovery-bog-v1/independent-verification.json`. Лучший real BOg global теперь 85.04700728823228%, поэтому 98% не достигнуто несмотря на PASS. BOg участвовал в разработке и не является holdout; Q4 и закон качества этот PASS не закрывает.

Automatic water_15 holdout завершён на `ec12735` за 44:25.59 со статусом 0 и maximum RSS 221576 КБ. Это **NO GO по заранее зафиксированному gate**: 4/4 completed/improved, errors/skips/warnings=0, mean Δglobal +2.46309737964938 п.п. вместо 4.6, mean residual RMS reduction 31.973480729998194% вместо требуемых 25% — второй порог пройден, первый нет. По сидам global вырос с 91.86775588030609 до 94.08847381037143, с 93.16969403195642 до 94.98550834051778, с 91.64247868220322 до 94.38827825484894 и с 92.53888767535415 до 95.60894538267925%; exact candidates 30/34/38/32. Provenance каждой ветви валиден, delayed saved 4/4; общий discovery audit вернул NO GO только потому, что не прошёл base metric gate. Независимый `/tmp/opencode/verify-automatic-discovery.ts` перерендерил все восемь saved patch/WAV, точно повторил global, нашёл savedCandidate в history и подтвердил `origin=pursuit-onset`. Протокол лежит в `datasets/structural-onset-discovery-water15-v1/independent-verification.json`. Лучший независимо проверенный global теперь 95.60894538267925%, поэтому цель 98% не достигнута.

Разбор характера сохранён в `datasets/structural-onset-discovery-water15-v1/character-review.json`. Seed 3 почти не меняет атаку, раннее тело и хвост, улучшает body upper-mid с −11.742 до −6.097 дБ и body high с −7.837 до −5.587 дБ; f0 отличается на +0.550 цента, спад на +12.010 мс. Seeds 1/2/4 усиливают и без того большой tail-остаток, а seed 1 также удлиняет спад на 27.857 мс. Автоматический Q4 PASS не выставлен: допуски должен согласовать пользователь.

Создан слепой пакет `datasets/water15-onset-discovery-blind` из четырёх canonical candidates; `mapping.json` не открывался. Все восемь WAV опубликованы в UI как completed jobs `Q5 water15 onset pair-01…04 — A/B`, идентификаторы лежат в `ui-publication.json`. HTTP-проверка скачала каждый вариант и побайтово сравнила его с файлом пакета: 8/8 совпали. На тот момент метрики в этих jobs скрывались нулём/null, а Q5 ошибочно ждал выбора пользователя по четырём парам. Последующая ревизия отозвала протокол без pairwise голосов и PASS/FAIL; пакет оставлен только для onset-диагностики, jobs получают diagnostic-имена и `diagnosticOnly`. Старый structural recovery group 555278 возобновлён; прерванный таймаутом test run нельзя считать завершённым, полный набор и clean clone нужно запустить заново.

Отложенный water_15 тоже прошёл static preflight 4/4 без solver: 19895 отсчётов, usefulEnd 12012, expansion 10057911908 W, evaluator 1369014740 W, итог 11426926648 против 20000000000. Target остаётся ранее доказанным WAV с SHA-256 `88ee0812f2d4b8adca0caa3f330daac9841d368158e1bf25c2ea438e6e239037`; протокол лежит в `datasets/structural-onset-discovery-water15-v1-preflight.json`. Blind mapping не открывался. Это готовность к holdout-запуску после BOg, а не результат качества.

Для будущего Q5 добавлены `blind-tournament.ts` и `blind-tournament-run.ts`: они проверяют canonical patch/WAV четырёх кандидатов, строят сбалансированный deterministic A/B-план, копируют WAV байты и публикуют пакет через sibling staging. README и stdout не раскрывают mapping. Ревизия нашла двойное чтение WAV; общий `parseWav(Buffer)` теперь разбирает те же байты, которые хэшируются и копируются. После regression на смену файла набор прошёл 7/7. Реальный пакет `water15-onset-discovery-blind` создан из четырёх automatic candidates и опубликован в UI восьмью completed jobs; HTTP скачал и побайтово проверил 8/8 WAV. Mapping не открывался, голосование пользователя ещё не получено.

## 2026-12-06: Native replay подтвердил поздние onset на BOg

Анализ real audit объяснил, почему beamWidth 4 почти повторял width 1: scheduler сохранял близкие ветки одного slot/shape семейства, а automatic proposer задавал onset только в пределах 0, 3 и 11 отсчётов от начала окна. При этом сохранённые BOg400 candidates имели независимые onset 4607–9663 отсчёта и уже давали сильный результат. Я сделал root-only known-answer replay, чтобы проверить это семейство через текущий native joint-K solver до автоматизации поиска.

`structural-onset-replay.ts` валидирует сохранённые exact delayed/zero пары и переносит только slots и полные формы, отбрасывая старые fits. `structural-onset-replay-run.ts` запускает исходные pre-delay match-патчи с `maxDepth=1`, K1/K2 и ровно двумя injected proposals на ветвь; automatic windows/variants отключены. `configureProposer` получает явный seed, поэтому разные сиды одного таргета не могут получить чужую пару. W остался 20000000000, gate не менялся. Пять known-answer tests проверяют смешанный K2, onset 9000 отсчётов, paired-zero контроль, валидацию, conservative W и отказ CLI до записи при опасном пути; связанный набор после ревизий прошёл 33/33. Полный набор завершил 448/448 без fail, cancelled или skipped. Backend и web build, Prettier и ESLint проходят, ошибок lint нет.

Реальный `structural-onset-replay-bog-v1` завершился за 91.56 секунды со статусом 0 и maximum RSS 187340 КБ. Он дал первый PASS structural gate: 4/4 completed и improved, ошибок/skips/warnings нет, все guards прошли. Средний прирост global составил 7.354279474978892 п.п., residual RMS снизился на 29.542339530714873%. По сидам приросты равны 4.991321859207076, 6.228239165810081, 7.6023982161026 и 10.59515865879581 п.п.; снижения остатка — 22.31689892544092, 28.344076016322617, 31.215654314629447 и 36.292728866466504%. Beam и width 1 совпали, потому что обе ветви оценивают одну пару на одной глубине: PASS относится к candidate family, а не к ширине поиска.

Независимый `/tmp/opencode/verify-onset-replay-bog.ts` заново отрендерил все восемь saved patch/WAV и точно повторил global 82.62566130805837, 84.2545499821394, 83.24795688523587 и 81.4015460820754%; протокол сохранён в `datasets/structural-onset-replay-bog-v1/independent-verification.json`. Все replay WAV побайтово совпали с прежними `delayed-patches-bog400`, но patch не идентичен: native solver заново вычислил коэффициенты, а в seed 1 различия ограничились тремя ulp в startLevel/phase. Это подтверждает воспроизводимость результата без копирования старого patch. Общая цель 98%, automatic onset discovery, Q4 и закон качества этим PASS не закрываются. Следующий шаг — автоматически находить поздние формы без injection и проверять их на отложенных таргетах.

## 2026-12-06: BOg продолжает работу после перезапуска, water_15 готов к запуску

Перезапуск машины остановил BOg v2 после двух completed сидов. Старый процесс 3277524 отсутствует, `/tmp`-лог исчез, а checkpoint от 2026-11-27 сохранил сиды 1–2 без errors и skips. Оба beam улучшили исходники; временные средние составляют 0.357175174740334 п.п. global и 2.0920078837158353% снижения residual RMS. Это инфраструктурный обрыв, а не итоговый NO GO. Независимый рендер всех четырёх saved patch/WAV сидов 1–2 побайтово совпал с PCM, RMS-пересчёт точно повторил report. Детали лежат в `datasets/structural-beam-bog-v2/interruption.json`.

Я не повторяю готовые сиды. `structural-beam-bog-v2-recovery` считает только сиды 3–4 на прежнем численном коде `60e0b42`, process group 555278, с теми же W=20000000000 на ветвь и gate. Лог теперь лежит в persistent `datasets/structural-beam-bog-v2-recovery.log`, параметры записаны в `structural-beam-bog-v2-recovery-launch.json`. Automation `aut_24b4507d8001Elc8lWBmxEwM4O` проверяет прогон каждые шесть часов. После завершения нужно объединить ровно четыре сида без изменения порогов.

Manifest water_15 указывал на очищенный `/tmp/opencode/water15-targets`. Persistent `/opt/synth/raw/water_15_kick.wav` имеет SHA-256 `88ee0812f2d4b8adca0caa3f330daac9841d368158e1bf25c2ea438e6e239037`. Проверка `/tmp/opencode/verify-water15-target.ts` доказала его тождественность исходному target: все четыре saved match patch побайтово воспроизводят WAV, а global против recovered target точно равен run.json — 91.86775588030609, 93.16969403195642, 91.64247868220322 и 92.53888767535415%. Я восстановил ожидаемый путь symlink'ом на `/opt/synth/raw`, не меняя manifest или PCM; протокол лежит в `datasets/water15-integral-target-recovery.json`. No-op preflight `structural-beam-water15-v2-preflight` завершил 4/4 без errors/skips, все guards прошли; его NO GO и восемь warnings означают только отключённый solver. Water_15 готов к последовательному запуску после BOg.

## 2026-11-26: GrumU v3 завершён, BOg v2 запущен

GrumU v3 завершил все четыре сида без ошибок и skips. Каждый beam улучшил исходник, но итоговый gate дал NO GO: средний прирост global составил 0.4694460772594269 п.п. вместо требуемых 4.6, residual RMS снизился на 2.9771422034414767% вместо 25%. Width 1 в среднем добавил 0.46019078249945267 п.п., поэтому beam опередил равнобюджетный control только на 0.00925529475997422 п.п. Все canonical/global/J/immutable/work guards прошли. Два warning фиксируют 295 и 228 candidates, пропущенных по W на сидах 1 и 2; W и gate после результатов не менялись.

Seed 4 сохранил beam global 87.47387931619389%, прирост 0.31114304274451854 п.п. и снижение residual RMS на 2.423748934136183%; width 1 получил 87.46716252081173%. Независимый `/tmp/opencode/verify-grumu-v3-seed1.ts` заново отрендерил все восемь saved patch/WAV для четырёх сидов и двух ветвей: каждый patch побайтово воспроизвёл WAV, а RMS-пересчёт точно совпал с report. `/usr/bin/time` завершился со статусом 0 за 24:27:21, maximum RSS составил 368268 КБ. Это отрицательный результат structural screening на GrumU, а не инфраструктурный сбой и не закон качества.

Следом запущен `structural-beam-bog-v2` из `/opt/synth/datasets/delayed-patches-bog400`, slug `BOg-Disco-Futuro`, process group 3277524, log `/tmp/opencode/structural-beam-bog-v2.log`. Используются те же численный код `60e0b42`, сиды 1–4, W=20000000000 на сид на ветвь, beamWidth 4 против width 1 и остальные заранее зафиксированные параметры. BOg ещё считается; результата и gate по нему нет. water_15 остаётся следующим последовательным прогоном.

## 2026-11-25: GrumU v3 завершил первый real seed

После compact audit и exact bounded ordering запущен `structural-beam-grumu-v3` на `60e0b42` с прежними W=20000000000 на ветвь и gate. Seed 1 завершился без ошибок за 22635433 мс (6.29 часа). Beam сохранил canonical patch/WAV с global 87.17478575758359% против 86.91445721613505% у исходника: прирост 0.2603285414485441 п.п., J вырос на 0.3907589400671583 п.п., residual RMS снизился на 1.989436324869509%. Width 1 сохранил global 87.15289061188999%, то есть beam выше control на 0.0218951456936054 п.п.

Beam использовал 19974905085 W и имел 25094915 неиспользованных; 295 candidates пропущены по W, warning сохранён. Width 1 использовал 4914867112 W. Canonical/global/J/immutable/work guards обеих ветвей пройдены. Независимый `/tmp/opencode/verify-grumu-v3-seed1.ts` заново отрендерил оба patch и получил побайтовое совпадение с WAV; повторный RMS-пересчёт дал точно опубликованные global. Во время seed 2 RSS составляет около 174 МБ, прежнего неограниченного роста нет. Это частичный real-результат, а не итоговый gate: нужны остальные три сида. BOg и water_15 запускаются последовательно после GrumU.

## 2026-11-25: deep shared-parent traversal и non-enumerable audit проверены

Декомпозиционная ревизия нашла два WARN. Первый новый native test с разными token objects и общим parent глубины 24 выявил повторный обход shared subtrees: уже depth20 занимал около 16 секунд, а depth24 не завершался разумно. Generic chain при этом проходил быстро. Исправлен только traversal: если оба reader видят один и тот же token object с равным escapeCount, идентичный suffix пропускается совместно. Длина suffix не вычисляется, order и escaping не меняются.

Новые generic и native known-answer используют разные верхние token objects, общий parent глубины 24 и разные suffixes. Ожидаемый знак берётся из независимого маленького suffix, а не identity shortcut или huge legacy expansion. Обе стороны сравнения дают точный ожидаемый порядок и завершаются за миллисекунды. Прежние exact cross-check, parent-first и full/compact parity сохранены. Primary fuzz из 120 nodes и 7140 comparisons не дублировался.

Во втором WARN memory fixture теперь рекурсивно проверяет `orderToken` и `candidateOrderToken` через `in` и `Object.getOwnPropertyNames` во всех evaluated/depths/bestPath/path/history, включая вложенные value/evaluation/solver. Root/bestAny/proposed не входят в эту проверку: им разрешена full ordering metadata. Light graph не содержит ни typed buffers, ни ordering metadata. Related набор прошёл 102/102, включая 204 evaluated nodes на depth20, max node key 35 и max candidate key 139. Полный `npm test` завершил 443/443 без fail или skipped за 609.3 секунды. Prettier check, TypeScript build, target ESLint и `git diff --check` зелёные. В полном прогоне RSS составил 152.5 MiB, прирост 25.6 MiB — только диагностика. Реальный runner не запускался.

## 2026-11-25: exact legacy ordering вместо sequence-only IDs

Work review отклонил sequence-only схему: при depth2 B:a/A:z и общем X legacy выбирает parent A:z, а sequence — B:a. Это меняло dedup owner и могло менять score/W. Полный default снова использует recursive nodeKey/candidate.key и raw-string comparator без каких-либо изменений. Compact сохраняет bounded IDs только как identity, не как ordering metadata.

Новый `structural-key-order.ts` разделяет identity и exact order. Persistent raw/concat/json-string rope делит parent subtrees, хранит backslash runs числом и применяет JSON escaping лениво во время чтения. Comparator идёт по UTF-16 code units, пропускает общие runs диапазонами и не хэширует, не обрезает и не аппроксимирует строки. Промежуточный flat RLE тоже не выпущен: native recurrence копировал parent дважды и удваивал raw segments. Shared rope убрал это удвоение. Debug expansion остаётся только в маленьких tests.

Cross-check подтвердил exact raw output и order против фактических legacy recursive strings для quotes, backslashes, controls, Unicode, empty/prefix и generic/native nesting. Parent-first regression дал одинаковые evaluator calls `empty:A`, `empty:B`, `B:a`, `A:z`, `A:z:X`, owner `A:z`, value `A:z:X`, path `empty/A/z/X`, used=5 и одинаковый skip Y при remaining=5. Native parent-first fixture совпал по slots order `[0,1,2,3,4,4]`, дедуплировал повторный X и сохранил canonical PCM, proposed/saved и W. Generic depth24 и native compact depth20 сохранили bounded keys 32/183 и 35/89 соответственно. Отдельный root-bestAny WARN-control сохранил полный proposed при light history.

Generic прошёл 25/25, key-order — 4/4, native — 23/23, runner/proposer/solver — 48/48; единый related набор составил 100/100. Полный `npm test` завершил 441/441 без fail или skipped за 725.3 секунды. Prettier check, TypeScript build, target ESLint и `git diff --check` зелёные. Memory fixture дошёл до depth20 с 204 evaluated nodes, max node key 35 и max candidate key 139; compact history не содержит typed buffers или expanded tokens. В полном прогоне RSS составил 146.2 MiB, прирост 27.3 MiB — диагностика, не gate. Реальный runner не запускался, поэтому полную память и завершение real-поиска это не доказывает.

## 2026-11-25: bounded keys убрали рекурсию перед реальным runner

Reviews приняли scoped compact, но запретили реальный runner из-за второй причины роста: generic `childNodeKey` и native candidate key рекурсивно повторяли parent string. Подтверждённый blocker достигал примерно 145 MB на key к depth10 и RangeError к depth11. Численный поиск менять не стали.

`childNodeKey` теперь выдаёт `<root-length>:<root-key>:<20-значный evaluator sequence>`; root сохраняет исходный `root.key`. Sequence растёт только после успешного evaluator и не зависит от parent/candidate strings. `parentKey` хранит bounded ID и по-прежнему восстанавливает всю цепь. Native candidate key содержит только bounded parent ID, slots и shapeKeys. Хэширования, обрезания и fail-fast по глубине нет. Full default по heavy buffers сохранён, но строковый audit schema изменился и задокументирован.

Прежние width 1/2, duplicates/tie, measured expansion, root/bestAny и compact/full A/B сохранили evaluator/proposer order, dedup owner, score/PCM/W/work/skips. Изменились только ожидания рекурсивных строк. Generic depth24 прошёл 24 evaluations и полный bestPath из 25 узлов: max node/parent key 32, candidate key 183. Native depth20 прошёл 20 evaluations без RangeError: max node/parent key 35, max candidate key 89, saved/proposed/canonical PCM и full/compact parity совпали. Отдельный compact WARN-control доказал, что root остаётся bestAny, а лучший evaluated сохраняется полным proposed при light history.

Memory fixture теперь доходит до depth20: N=20000, 50 active atoms, 204 evaluated nodes. Max node key 35, max candidate key 139; typed buffers в evaluated/depths/bestPath/path/history нет. В едином related suite RSS составил 151.4 MiB, прирост 25.0 MiB — только диагностика, не абсолютный gate. Native+beam+proposer+runner+solver прошли 94/94. Полный `npm test` завершил 435/435 без fail или skipped за 628.0 секунды; Prettier check, TypeScript build, target ESLint и `git diff --check` зелёные. Реальный runner после key fix не запускали, поэтому память и завершение реального поиска полностью не доказаны. Это synthetic audit-schema fix, не real suppression-результат.

## 2026-11-25: compact structural audit ограничил retained N-buffers

Повторный GrumU v2 на `d71e44b` вручную остановлен примерно при 1.5 GB RSS до первого seed report. Завершённого результата нет; это не NO GO по качеству. Реальный runner после нового compact режима не запускали, production и blind mapping не затрагивали.

Generic `runStructuralBeam` сохраняет прежний full default и получил opt-in `compact`. Adapter сразу превращает evaluated node в light audit, а полные values остаются только у retained parents, текущих лучших children, root/bestAny и отдельно сохранённого proposed. Поэтому даже children, не вошедшие в beam, не дожидаются конца глубины с PCM/rawSum/solver buffers. `onEvaluated` сохраняет подробного proposed-победителя при выигрыше root. Порядок expand/evaluate, dedup/tie, score, W и число solver calls не менялись.

`native-structural-audit.ts` отделяет keys/parent/depth/group/proposal shapes, coefficients/fits/rank/stop/history, metrics и work от N-мерных fixedOffset/rawSum/raw/PCM/basis/contributions. Полный evaluated node по-прежнему занимает 28N байт в этих пяти buffers, compact — ноль. Root при 50 active atoms сохраняет 410N байт solo/rawSum/PCM; подробный bestAny добавляет не более 28N, proposed — 20N, saved PCM — 2N. Runner выбирает compact для обеих width-ветвей и не сериализует candidate N-arrays в history/audit/report. Full public режим и его synthetic ожидания сохранены.

Full/compact A/B на одном measured native fixture прошёл для beam и width 1. Совпали четыре и три evaluated candidate в точном порядке, paths/bestAny scores, proposed/saved patch и canonical PCM, global/J, expansion work 21/14, evaluator/dense/finalization work, used/unused, skips и все proposer snapshots. Generic A/B дополнительно подтвердил width 1/2, duplicates/tie и measured expansion charging. Отличие ограничилось отсутствием heavy values в compact history.

Memory regression с N=20000, 50 active atoms и 204 evaluated nodes на трёх глубинах нашёл ноль typed buffers во всех compact evaluated/depths/bestPath/path/history. Root, bestAny/proposed и saved сохранили нужные canonical arrays. После отключения только повторного injected assert-render fixture занял 98.5 секунды; финальный сохранённый patch/PCM проверен настоящим canonical assert. RSS составил 150.3 MiB, диагностический прирост 24.2 MiB; абсолютного RSS-порога нет. Более глубокий probe выявил независимый экспоненциальный рост рекурсивных legacy nodeKey strings. Их не меняли ради A/B parity, поэтому структурный N-buffer test использует три глубины и не объявляет общий предел памяти ключей или реального runner.

Automatic residual runner smoke прошёл настоящий synthetic FFT-to-native candidate: saved/proposed patch/WAV, remeasure, compact history/audit, checkpoints, work/immutable guards и прежние exit codes зелёные. Связанные native/proposer/solver тесты прошли 56/56, generic+runner — 35/35. Полный `npm test` завершил 432/432 без fail или skipped за 616.9 секунды. Prettier check, TypeScript build, target ESLint и `git diff --check` зелёные. Это synthetic infrastructure checks, не реальный suppression-результат и не закон качества.

## 2026-11-25: memory fix проверен и GrumU повторён на нём

Исправление retained solo-caches сохранено в `d71e44b`. Все evaluated nodes получают `contributions: null`; старые selected вклады рендерятся по одному без полного набора, а `nextNativeRawSum` объединяет новые вклады сразу с rawSum. JSDoc отделяет базовую/root estimate от fallback `parentContributionRenders`. Полный набор после финальной уборки — 428/428; численная, optimizer и декомпозиционная ревизии READY.

Дополнительный A/B на N=20000 и 39 evaluated nodes сравнил старый `83feea8` и исправление: старый layout удержал 39/39 contribution arrays, новый — 0/39. Прирост RSS составил 61.69 MiB против 56.28 MiB, used W остался валидным. Данные сохранены в `structural-memory-ab-v1.json`. Главное доказательство — структурное отсутствие buffers, а не небольшая разница RSS на маленьком fixture.

Повторный GrumU v2 запущен на `d71e44b` с прежними W=20000000000 и gate. Каталог `structural-beam-grumu-v1` остаётся зафиксированным OOM и не участвует в новом результате. Реального saved-результата на момент записи ещё нет.

## 2026-11-25: OOM остановил structural screening; evaluated nodes освобождены от solo caches

Реальные GrumU, BOg и water_15 не завершили ни одного сида: OOM-killer остановил каждый structural process примерно на 2.4 GB RSS. Завершённого real-результата и gate-вердикта нет. Это отказ инфраструктуры, а не NO GO по качеству; повторять реальные прогоны после memory fix в этой задаче не стали.

До исправления каждый evaluated `NativeStructuralState` хранил 50 solo `Float64Array`. При N=22050 только они занимали 8 820 000 байт (8.41 MiB) на узел, а `evaluated`, `depths` и путь сохраняли узлы живыми. Теперь полный cache остаётся только у root для совместимости, а каждый evaluated node получает `contributions: null`. Для fixed offset evaluator по одному рендерит только старые активные selected slots текущего parent.patch. Новые selected solo-buffers живут лишь до сборки rawSum. Порядок вычитания и сложения прежний, поэтому rawSum/fixedOffset и canonical PCM не меняются.

Evaluated node по-прежнему хранит три Float64Array длины N (`rawSum`, `fixedOffset`, `solver.raw`) и два Int16Array (`samples`, `solver.samples`): это 28N байт плюс patch и небольшие аудиты, или около 0.59 MiB при N=22050 вместо примерно 9.00 MiB вместе с прежним solo-cache. History ссылается на те же fixedOffset/solver и не получает contributions или их вторую копию; audit тоже не получил новые PCM-буферы. Basis и selected renders по-прежнему создают временную память O(KN), обе width-ветви хранят собственные evaluated nodes, а root сохраняет полный cache. Поэтому исправление убирает retained-причину OOM, но не обещает абсолютный RSS-потолок.

Старые selected renders получили отдельный `canonicalWork.parentContributionRenders`. Для parent без cache proposal estimate добавляет K*N, фактическая стоимость входит в тот же evaluator W, а expansion estimate/cost не меняются. Root с полным cache не выполняет новую работу: прежний exact K2 count 114 и остальные synthetic числа сохранены.

Новый memory-regression прогоняет 50 active atoms на N=2048 до глубины 3. Beam и width-1 удерживают 15 и 9 evaluated nodes; все 24 имеют `contributions === null`. Независимые renders побитово подтверждают rawSum/fixedOffset, canonical patch/PCM, proposed/saved и width control. `parentContributionRenders` равен 49 152 у beam и 24 576 у width-1; used W равен 1 216 512 и 724 992 при общем бюджете 1 216 512. Ни estimate, ни W не превышены. В отдельном focused запуске диагностика показала RSS 126.2 MiB и прирост 17.4 MiB на bounded fixture; это не порог и не доказательство RSS на реальных WAV. Native прошёл 18/18, связанный native/proposer/beam/solver/runner набор — 101/101, полный `npm test` — 428/428. TypeScript build, Prettier, target ESLint и `git diff --check` прошли без ошибок.

## 2026-11-25: реальный structural screening запущен

После no-op preflight 12/12 canonical входов запущены GrumU A+B2, BOg delayed и water_15 на сидах 1–4. Все используют runner-коммит `83feea8`, beamWidth=4, maxDepth=20, maxGroupSize=20, maxInner=12, maxBacktracks=16 и W=20000000000 на сид на ветвь. Каталоги `structural-beam-{grumu,bog,water15}-v1` содержат launch.json с SHA, command context и PID; логи лежат в `/tmp/opencode/structural-beam-*-v1.log`. Width1 получает тот же W и independent proposer session. Gate заранее сохранён: 4 completed без errors/skips, минимум 3 improved saved beam, mean global ≥4.6 п.п., residual RMS reduction ≥25% и все guards. Первый сид ещё не завершён на момент записи, поэтому никакого качества или gate-результата не заявлено. Бюджет после результата не увеличивается.

Объединённая structural+full-patch+modulation сборка `177e1d2` прошла 427/427, backend build, Prettier и ESLint без ошибок.

## 2026-11-25: structural dataset runner готов к проверенному запуску

`structural-beam-run.ts` принимает раздельные source-base/target-dataset, slug, candidate-subdir и обязательный work-бюджет. До solver он проверяет completed run, пути и canonical source; phase/attackBoost действуют на весь paired run и восстанавливаются через finally. Beam и width 1 получают одинаковый W и independent residual proposer sessions. Runner атомарно сохраняет no-op, proposed/saved patch/WAV, history/audit/checkpoints, перечитывает сохранённые PCM и заново измеряет global/J. Report разделяет evaluator/expansion/dense/finalization, character/bands, path и warnings; rootSampleWork остаётся null, а не превращается в фиктивный ноль.

Gate требует ровно четыре completed сида без errors/skips, минимум три улучшенных saved beam, mean global не ниже 4.6 п.п. и residual reduction не ниже 25%. Width1 не подменяет beam постфактум. Q4/production/CD не заявляются. Все четыре ревизии runner READY.

Двенадцать known-answer проходят, связанный набор — 80/80. Отдельные контроли доказывают symlink-collision и exit codes: usage/seed errors дают 1, чистый NO GO без ошибок даёт 0 при gate.pass=false. Тест изменения входного SHA во время настоящего solver выявил, что successful branch checkpoint раньше записывался до ошибки. Теперь immutable-guard останавливает seed сразу после solver, completed runs не появляются и такого checkpoint нет. Это исправление не меняет PCM solver. Реальные прогоны ещё не запускались; финальный полный набор выполняет primary.

## 2026-11-25: residual proposer соединён с measured native beam

`residual-structural-proposer.ts` сам измеряет residual subtraction, окна/Hann, radix-2 FFT, пики, полные shape variants и leave-one-out slot ranking. Он не использует прежний `buildPursuitDictionary`, чьи localEvaluations не описывали полную работу. Полный `StructuralAtomShape` сохраняет независимые частоты, sweep, обе огибающие и delay/attack/hardStop; группа не получает общий decay или onset.

Session возвращает conservative `estimateExpansion` и фактический `{ candidates, cost }`. Ledger разделяет residual/window/fft/peaks/shapes/slots и суммирует их без скрытой FFT-стоимости. Off/append идут первыми, active slots сортируются по canonical leave-one-out RSS. Нет скрытого K1/K2, кэша или общего состояния между sessions. При cost выше estimate proposer сам выбрасывает ошибку.

Численная, optimizer и структурная ревизии READY. Шестнадцать known-answer включают K=20, off/append, weak slots, границы окон, валидацию всех публичных опций и independent sessions. Полный automatic путь без injected candidates нашёл synthetic тон 11025 Гц, прошёл настоящий native solver/canonical evaluator и дал global выше 99% с PCM-ошибкой не более одного Int16-отсчёта. Это не результат на реальных бочках и не закон качества. До финальных WARN-тестов общий набор прошёл 398/398; финальный полный прогон после них выполняет primary. Dataset runner и production пока отсутствуют.

## 2026-11-25: generic evaluator соблюдает conservative estimate

`runStructuralBeam` теперь отклоняет `evaluation.cost > candidate.estimatedWork`, как уже делают expansion и native evaluator. Guard стоит после вызова evaluator, но до списания used/evaluatorWork, добавления node и сравнения с bestAny. Прежняя проверка W и все вызовы с cost не выше estimate сохранены.

Known-answer с estimate 1, cost 2 и W 2 вызывает evaluator один раз и получает `evaluator exceeded estimate`. Comparator не вызывается, поэтому rejected candidate не проходит путь обновления bestAny. Из старых fixtures только K=20 нарушал conservative contract: его estimate исправлен с 1 на фактические 3; cost, W, used/unused и остальные ожидания не изменились.

Scheduler прошёл 21/21, native — 17/17. TypeScript, Prettier, target ESLint и diff check проходят. Полный `npm test` после этого WARN-fix не запускался: финальный полный прогон выполняет primary. Реальных прогонов и production-изменений нет.

## 2026-11-25: beam учитывает measured expansion и разделяет stateful sessions

`structural-expansion.ts` проверяет conservative estimate и фактический cost отдельно от scheduler. Прежний `expand(parent) => candidates[]` означает нулевую стоимость и сохраняет прежнюю форму `work`. Новый `{ candidates, cost }` работает вместе с `estimateExpansion(parent)`: scheduler сравнивает estimate с остатком W до callback, а после callback списывает только фактический cost. Invalid/NaN values и превышение estimate/W вызывают ошибку. Разница estimate−cost остаётся доступна следующим parents и candidates. Scheduler не знает, обозначают эти единицы FFT, dense-анализ или другую работу.

`StructuralBeamResult` добавляет `evaluatorWork`, `expansionWork`, `expansions` и `skippedExpansionBudget`. Expansion record хранит parent/depth/estimate/cost и лексикографически стабильные candidate keys, включая duplicates. Пустой expansion списывается один раз, повторный parent не вызывает proposer повторно. Стоимость не меняет score или candidate payload. В synthetic fixture с W=10 expansion даёт 3 единицы, evaluator — 7, unused — 0. Отдельный контроль с estimate 3 при остатке 2 не вызывает expand. Другой контроль оставляет candidate evaluator ровно 3 после expansion cost 2 и сохраняет видимый budget skip у более дорогого sibling.

Native сохраняет stateless `propose` и добавляет `createProposerSession`. Factory вызывается отдельно для beam и width 1 после одного общего prepared root. Каждая ветвь получает собственный generic ledger и expansion audit; measured propose cost проходит тот же W guard. Root и finalization 5N не изменились. В stateful known-answer обе sessions начинают с локальных 21 единиц: beam тратит 21 на три вызова, width 1 тратит 14 на два и сохраняет 7. Настоящий solver/renderer выполняет четыре candidate evaluations в beam и три в width 1, без подмены PCM evaluator.

Прежние 14 scheduler и 15 native тестов не изменили ожиданий. С шестью generic и двумя native контролями наборы прошли 20/20 и 17/17; связанные structural/solver/refit тесты — 98/98, полный `npm test` — 387/387. Повторный measured fixture сохраняет path, work и точный call order. TypeScript build, Prettier, target ESLint и diff check проходят. FFT-реализации, dataset runner, production и реальные прогоны отсутствуют; synthetic counters не доказывают suppression или закон качества.

## 2026-11-25: native synthetic beam соединил atoms, solver и scheduler

`native-structural-beam.ts` публикует `runNativeStructuralBeam` и `runNativeStructuralBeamWithWidthControl`. Proposer получает canonical patch/PCM/global/J текущего parent, его rawSum и contributions, а возвращает только уникальные slots и полные `StructuralAtomShape`. Generic scheduler теперь допускает отдельный `CandidateValue`: proposal не притворяется canonical node, а прежние двухпараметровые вызовы сохраняют default и поведение.

Evaluator копирует parent rawSum и вычитает старые selected contributions один раз, поэтому нетронутые и off slots не теряются, а delay не применяется повторно. `renderStructuralBasis` и `solveJointKQuadrature` делят один ledger с явными maxInner/maxBacktracks. Target PCM нормализуется один раз и не квантуется повторно. После solver модуль строит native patch, рендерит выбранные contributions и полный PCM, вызывает `assertPatchMatchesWav`, затем отдельно измеряет canonical global/J. Comparator сначала смотрит canonical global и только потом J; solver RSS не задаёт beam score.

Conservative `estimateStructuralCandidateWork` включает fixed-offset работу, basis, все ограниченные solver-пробы, selected contributions, rawSum, canonical render/assert и global/J. Фактическая стоимость выше estimate останавливает candidate ошибкой. Dense Gram/Jacobi/pseudo-inverse хранятся отдельно и не пополняют N-pass W. Стоимость ниже estimate освобождает W следующим candidates, а estimate выше остатка записывает skip без evaluator. Повторный финальный render/assert/global/J занимает 5N и публикуется отдельно от candidate W.

Root служит baseline и входит в bestAny. Лучший evaluated candidate остаётся в proposed даже при победе root. Saved принимается только при global выше baseline более чем на 1e-10, J не ниже baseline−0.05 и повторном canonical assert; остальные случаи возвращают исходные patch/WAV с rejection reason. Width-control готовит root один раз, передаёт обеим ветвям один proposer и W, а возвращает их фактические used/unused и proposed/saved.

Пятнадцать новых known-answer прошли 15/15. Они покрывают совместный native fit K=4/5 с ошибкой не более 1 LSB к известному target, delayed fixed offset, сохранение optional-полей, root/J/canonical fallback, release/skip бюджета, K=50 без скрытого K1/K2 и повторную идентичность patch/PCM/path/counters. Точный K2 count 81+33=114 относится только к maxInner=0 и больше не служит единственной проверкой бюджета solver. Append-тест занимает slot равный длине parent patch, сохраняет исходные группы и проверяет canonical patch/WAV и ledger. Отдельный gap отклоняется до basis/solver. Clipping fixture с maxInner=3 и maxBacktracks=4 проходит две Gram-попытки, семь objectives, пять backtracks и 30 mask changes. Его sample-work равен 14336, canonical-work — 1408, actual — 15744 при estimate 27520; sample/dense counters согласованы с solver, а финальный guard добавляет 640. Отдельный честный native fixture даёт width 2 более высокий canonical global, чем width 1, без мока evaluator или выдуманного score. Связанные solver/beam/full-patch тесты прошли 87/87, полный `npm test` — 379/379. TypeScript, Prettier, target ESLint и diff check проходят. Production, реальные A/B и blind mapping не затрагивались; реальных результатов нет, закон качества это не проверяет.
## 2026-11-25: локальная модуляция измерена на десяти реальных WAV

`local-modulation-v1` обработал восемь эталонов и обе водные бочки кодом `84995a7`. Все входы завершились со статусом `ok`, по восемь внутренних LOCO folds на WAV. Независимый in-memory probe при инверсии всего held-out блока подтвердил `maxTrainDelta = 0`; обе повторные ревизии READY.

| WAV | Pooled H1 RSS gain | Положительных folds |
| --- | ---: | ---: |
| BOg | 0.577685 | 8/8 |
| Daft Punk | 0.298498 | 7/8 |
| Friend | 0.911666 | 8/8 |
| GrumU | 0.790488 | 8/8 |
| Jenry | 0.899362 | 7/8 |
| LifeL | 0.467180 | 5/8 |
| SpaceR | 0.923749 | 8/8 |
| techno_1 | 0.530524 | 5/8 |
| water_12 | 0.837397 | 7/8 |
| water_15 | 0.597472 | 4/8 |

Результат показывает локальную модуляцию после учёта спада и sweep, но не доказывает биение двух неподвижных тонов или закон качества. Water_15 имеет только четыре положительных folds из восьми, поэтому модуляцию нельзя считать одинаково полезной на всём теле. Отрицательные участки остаются в report, pooled число их не скрывает. Runner сохраняет только report.json/md и launch metadata; patch/WAV, accepted и Q1/Q2/Q4/Q5 не создаются.

## 2026-11-25: GrumU full-patch VP получил NO GO

`full-patch-grumu-v2` завершён кодом `0a74bd1` на 4/4 сидах без ошибок. Saved global изменился на 0, +0.039651, 0 и +0.000092876 п.п.; среднее +0.009903 п.п., residual RMS −0.049587%, improved 2/4. Seeds 1 и 3 имели proposed прирост 0.126667 и 0.406641 п.п., но J-floor отклонил их из-за потери 0.263659 и 0.474514 п.п. J. Seed 4 сохранил лишь 0.000092876 п.п., что не является содержательным улучшением. Все canonical/global/J/immutable/work guards пройдены; control не улучшил исходники.

Gate требовал минимум 3/4 улучшений, mean saved ≥4.6 п.п. и residual reduction ≥25% и не пройден. Вместе с BOg это закрывает текущий full-patch VP screening: локальная доводка сохраняет небольшие улучшения, но не ведёт к 98%. Production не подключается, бюджет не увеличивается. Следующий путь — native structural candidates и beam, а не повторный solver.

## 2026-11-25: BOg full-patch VP завершил четыре исправленных сида

`full-patch-bog-v2` выполнен кодом `0a74bd1` с maxOuter=4, maxInner=12 и maxBacktracks=16. Все четыре сида completed без ошибок, canonical/global/J/immutable/work guards пройдены. Saved global вырос на 0.475187, 0.407247, 1.577831 и 0.616687 п.п.; residual RMS снизился на 2.735%, 2.586%, 9.419% и 3.316%. Средний прирост 0.769238 п.п., среднее снижение residual 4.514%, improved 4/4. Work-matched CD control на всех четырёх сохранил исходник.

Заранее зафиксированный gate не пройден: нужны были mean saved ≥4.6 п.п. и residual reduction ≥25%. Поэтому production не подключается, outer-бюджет не увеличивается. При этом сохранённые BOg patch/WAV являются реальными улучшениями исходных delayed patches и остаются в датасете. Лучший saved global seed 3 — 84.825788%. Это ограниченный положительный эффект локальной доводки, а не путь к 98% и не закон качества. Завершённый GrumU v2 описан выше.

## 2026-11-24: подключены открытые методические справочники

OpenAlex и Wikipedia стали доступны через MCP. В `docs/method-references.md` сохранены первоисточники и ограничения для variable projection/Kaufman, matching pursuit, Prony/ESPRIT, sinusoidal birth/death, deterministic+stochastic residual и временной cross-validation. Источники подтверждают смысл независимых onset и групп произвольного размера, но не обещают 98% или закон качества. Prony/ESPRIT остаются кандидатами в отдельные proposer-эксперименты; текущий план и запущенные численные прогоны справочное сообщение не меняет. Текст и код статей не копировались, лицензии и ограничения записаны в документе.

## 2026-11-24: обе цели и достаточность датасета зафиксированы явно

`AGENTS.md` теперь называет реверс-синтез и улучшение сырых/плохих бочек двумя обязательными условиями завершения; эта правка сохранена отдельно в `dee8c9d`. План также фиксирует предел доказательности: восемь эталонов и повторные сиды позволяют продолжать structural search и screening, но сиды не являются независимыми звуками. После многократного выбора гипотез на одном наборе leave-one-target-out не равен новому holdout. Предварительные Q1–Q5 остаются возможны, однако общий закон качества нельзя объявить окончательно доказанным без явного обсуждения независимых реальных бочек. Новых записей одной бочки на разных высотах это не запрашивает.

## 2026-11-25: joint-K получил строгий бюджет и полный synthetic work ledger

Радиальная проекция сохраняет границу исходной нормы до fallback-направления. Поэтому нулевые initial coefficients на ненулевом базисе дают ровно MIN_LEVEL=0.001, а не 1. Нулевой target движет ненулевой initial к нижней границе и уменьшает фактический PCM RSS. Ненулевой numerical path не изменён.

`maxInner` теперь ограничивает сами попытки. При нулевом бюджете solver оценивает initial state, но не строит Gram/Jacobi и возвращает `diagnostics: null`. После одного accepted с ненулевым RSS при `maxInner=1` второй набор уравнений не строится. Диагностика всегда принадлежит последнему реально построенному Gram. Основная функция управляет маской и stop-reason, а `proposeJointStep` и `backtrackQuantizedStep` отдельно строят bounded proposal и проверяют полный quantized PCM.

Новый `structural-work.ts` не зависит от renderer или solver. Native basis записывает 2K*N в basis и отдельно учитывает finite-проверки. Solver добавляет validation, mixing, quantize, metric, Gram, mask и offset; `sampleWork.total` равен сумме всех категорий. Dense Gram, Jacobi и pseudo-inverse публикуются отдельно и не называются общим W. Общий optional ledger можно передать сначала renderer, затем solver; результат хранит snapshot.

Known-count с K=2, N=3, одним backtrack, двумя accepted и одним mask change при `maxInner=2` фиксирует validation=27, mixing=48, quantize=12, metric=12, Gram=93, mask=18, offset=12 и basis=0 для заранее построенного базиса. Итог 222. Dense: Gram cell updates 40, Jacobi matrix entries 88, off-diagonal scans 66, rotations 35, rotation element updates 700, pseudo-inverse entries 48. Для maxInner=0/1 sampleWork равен 51/141, лишних уравнений нет.

Новые контроли покрывают глобально поддерживаемый, но полностью masked атом с сохранением 0.02, appended gap, eigen-limit без pseudo-inverse и canonical max-boundary roundtrip с ненулевым fixedOffset в обеих фазовых моделях. В них PCM полного patch совпадает с solver PCM. Проверки: 34/34 новых и 60/60 связанных, всего 94/94; полный npm test primary прошёл 350/350. TypeScript, Prettier, target ESLint и diff check проходят. Реальных прогонов и production-подключения по-прежнему нет.

## 2026-11-24: synthetic native atoms и generalized joint-K solver

`structural-atom.ts` задаёт полную форму атома без преобразования в десятипараметровый vector: независимые `freqBase/freqStart`, обе огибающие, целые delay/attack и hardStop сохраняются в настоящем `ArgCreateSynth`. Нулевые optional-поля не появляются сами, выход за нормы synth отклоняется. Стабильный ключ учитывает всю форму. Candidate занимает только явно выбранные уникальные слоты, сохраняет остальные on/off/off-slot поля и отклоняет итог больше 50 ещё до solver.

`joint-k-quadrature.ts` принимает ровно две квадратуры на атом для K=1..50, continuous normalized target и raw fixedOffset. Правая часть строится по `target−fixedOffset`, target не превращается в отдельный Int16. Нормированный masked Gram получает Jacobi-диагностику и truncated pseudo-inverse; при потере ранга возвращается минимальнормативное решение. Радиальная проекция держит уровни 0.001–1, а полный шаг не меняет выбранную границу через ulp-ошибку `a+(b−a)`. Каждая проба складывает весь fixedOffset с атомами, применяет production clip и квантует только candidate. Принимается лишь уменьшение фактического PCM RSS. Точный zero-support атом отклоняется, а временно полностью замаскированный атом сохраняет текущую пару. Счётчики работы и повторный результат детерминированы.

Known-answer покрывают ортонормированные K=4/5/20/50, K=20 при N=2 и rank 2, обе фазовые модели native patch с близкими 73/73.2 Гц и далёким 6000 Гц, разные onset/durations/sweep/attack/hardStop/endLevel, восстановление после порчи только level/phase, сохранение optional-полей, replacement 20 из 50, отказ 40+20 и duplicate slots. Отдельные контроли ломают реализацию без вычитания fixedOffset, различают полный и standalone clip trap, доказывают непрерывность target и отклонение непрерывного улучшения на неизменном PCM. Beam, runner и production не реализованы; реальные A/B не запускались, закон качества не проверялся.

Проверки: 24/24 новых теста и 60/60 связанных joint-projection/full-patch, всего 84/84. TypeScript, Prettier, target ESLint и diff check проходят без ошибок.

## 2026-11-24: чистый scheduler для structural beam

`src/dataset/structural-beam.ts` реализует generic синхронный поиск поверх injected root, expand, evaluator и comparator. Evaluator возвращает новое value узла вместе со score и фактической стоимостью, поэтому native solver сможет создать patch без мутации candidate. Модуль не знает о PCM, FFT и vector converter. Каждый узел хранит parent/depth, canonical candidate key, стабильный node key, score, groupSize, estimate и фактическую стоимость. Scheduler сохраняет лучшие retained-узлы каждой глубины и `bestAny`, разрешает временное ухудшение и продолжает соседние ветви после слабого или пустого child. Canonical keys не вызывают повторный evaluator, а tie разрешается стабильно.

До вызова evaluator conservative estimate сравнивается с остатком W. Не поместившиеся кандидаты попадают в skipped-budget, фактические затраты дают used/unused, а превышение W вызывает ошибку. Эти единицы задаёт вызывающая сторона: scheduler не выдаёт beam candidate за CD iteration. Native structural nodes, generalized solver, runner, CD и canonical finalization остаются следующим этапом.

Четырнадцать synthetic known-answer прошли 14/14. Табличный контроль дал width-1 путь empty/A/A+B со score 60, а width-2 сохранил A/B и нашёл empty/B/B+C со score 90. Отдельные тесты покрывают одиночный candidate сильнее группы, выигрыш после временного ухудшения, продолжение соседней ветви, дубли/tie и повторный call order, бюджетные ошибки, K=20 и неизменность входа. По WARN добавлены контроли фактической стоимости ниже estimate, root как `bestAny` при худших children, `maxDepth=0` без expand/evaluate и отказа на negative/NaN evaluation cost и NaN comparator. Они не выявили ошибок, поэтому scheduler не изменился. Это числа fixture, а не suppression или результат на аудио. Полный набор прошёл 330/330, TypeScript, сборка и Prettier прошли, target ESLint чистый; полный ESLint сохранил 70 прежних warning без ошибок. Production и реальные A/B не запускались.

## 2026-11-24: direct match и граница следующего structural search

Full-patch runner получил `--dataset match --match-base DIR --match-slug SLUG`: он читает completed `<base>/<slug>/seed-N` напрямую, проверяет canonical source и сохраняет delay через fixed-delay control. Localized source получает явный skip-control. CLI отклоняет небезопасный slug и совпадение выхода со входом. No-delay known-answer проходит настоящий CD control и не материализует `delay: 0`. Три ревизии direct runner и финальная safety-ревизия READY; полный набор прошёл 316/316, backend build, Prettier и lint без ошибок. Это инфраструктура для будущих структурных кандидатов. Отдельный water_15 VP не запускался: повторять локальный solver на уже разобранном остатке без новой структуры было бы кругом.

Аудит биения подтвердил, что прежняя модель проверяла только две неподвижные частоты с общим затуханием и экстраполяцию с 80–180 на 180–300 мс. Её отказ нельзя распространять на локальную или непериодическую модуляцию. Для structural search зафиксирована архитектура native `ArgCreateSynth`, generalized fixed-offset solver, группы произвольного размера до общего лимита 50 слотов и beam против width-1 equal-work control. Старые K1/K2 остаются контролем, а не основой с скрытым ограничением размера. Код structural beam ещё не реализован.
## 2026-11-24: локальная модуляция получила отдельный synthetic screening

`beat-model.ts` остаётся узкой моделью двух неподвижных тонов с общим экспоненциальным спадом, обучением на 80–180 мс и экстраполяцией на 180–300 мс. Его accepted не смягчён. Новый `local-modulation.ts` сравнивает постоянные квадратуры H0 с кусочно-линейными H1 и штрафом вторых разностей. Обе модели получают одни экспоненциальные D и sweep-фазу, которые каждый fold подбирает по H0 только на train; известные АЧХ и задержка фильтра также общие. Это common-nuisance ограничение, а не независимая оптимизация D/phi внутри H1.

Проверка исключает внутренние contiguous блоки 20–40 мс. Крайние блоки не становятся held-out, поэтому соседние узлы интерполируют глобальный hat-basis без краевой экстраполяции. Три causal MA64 имеют support из 190 raw отсчётов. Для каждого fold train удаляет любой filtered отсчёт, чей support пересекает raw `[start,end)`: past support равен `round(2·lowpassGroupDelaySec·sampleRate)` = 189, а future support равен нулю. Это добавляет purge справа, не меняя scoring и full fit. На шести controls при 44100 Гц каждый fold дополнительно удалил по 48 decimated отсчётов; это следствие support и decimation, а не фиксированная константа. Pure split known-answer покрывает блоки 40/30 мс, последний internal fold и обе support-границы. Если все folds имеют меньше 8 train отсчётов или пустой held-out, результат `insufficient-data`.

Коэффициенты, train/held-out RSS, purge и gain сохраняются по каждому fold; A(t), остаточные фаза/частота идут из отдельно помеченного full fit. Инверсия ВСЕГО raw `[0.12,0.16)`, включая последние миллисекунды, не меняет decimated train, nuisance с trainingMaxLogAmplitude, коэффициенты, train RSS и center predictions, но численно меняет held-out RSS.

После support-safe purge pooled H1 gain составил −0.093398 для одиночного затухающего тона и −0.338183 для чистого sweep с 800 до 50 Гц; стационарная пара 50/54 получила +0.770047, пара с разными decay — +0.910236, локальный AM impulse — +0.821591, AM с меняющейся скоростью — +0.779198. Полный sweep-fit восстановил 50 Гц, delta около 750 Гц и tau 0.025 с после учёта фильтра. Это известные ответы на синтетике, не реальные результаты и не биение/закон. Импульс короче исключённого блока нельзя предсказать по соседям, поэтому pooled gain нельзя превращать в accepted.

Добавлен `local-modulation-report.ts`: он принимает явные `--wav` и `--out`, атомарно пишет только report.json/md и не создаёт patch/WAV или Q1/Q2/Q4/Q5. Реальные WAV не запускались, production не подключён, blind mapping не открывался.

После purge связанные запуски дали 37/37: 26 прежних beat-тестов и 11 новых. Полный `npm test` завершил 320/320. Backend build, Prettier, target ESLint и diff check прошли. Общий ESLint дал 0 ошибок и 70 прежних warnings вне новых файлов. CLI smoke на коротком synthetic WAV вернул `insufficient-data` и создал только два отчёта.

## 2026-11-24: реальный screening нашёл ошибку log-границы

Запущены GrumU A+B2 и BOg delayed на сидах 1–4 с `maxOuter=4`, `maxInner=12` и `maxBacktracks=16`. BOg seeds 1/2 отклонились после первого принятого outer-шага: `Math.exp(Math.log(20))` дал `19.999999999999996`, и следующий `outerLogs` принял округление за выход за норму. `canonicalFullPatchOuterValue` теперь записывает точные нативные min/max на log-границе, а внутри диапазона использует экспоненту и нативный clamp. Направление LM и canonical guards не изменились. Known-answer покрывает обе границы и interior; полный набор прошёл 309/309. BOg будет повторён исправленным кодом, итог gate пока не получен.

Первый GrumU seed 1 завершил VP и control. VP proposed добавил 0.126446 п.п. global, но потерял 0.263946 п.п. J, поэтому saved guard вернул исходник с global 86.914457%. Control выполнил 29 целых итераций, не превысил W и тоже сохранил исходник. Это один сид, а не итоговый NO GO.

## 2026-11-24: full-patch runner и equal-work CD готовы

`full-patch-vp-run.ts` проверяет canonical GrumU A+B2 и BOg delayed до solver, сохраняет VP/no-op/control patch/WAV, атомарные чекпоинты, proposed/saved global/J, residual reduction, character/bands и видимые warnings. Control получает фактический VP work-бюджет через optional `maxSampleWork`; обе ветки учитывают одинаковые 6N canonical-работы. Runner независимо измеряет сохранённые PCM, а solver metrics хранит отдельно.

CD сохраняет прежний return `{vector,history}` и default golden. Random restart резервирует all-slot initial genome, последний restore резервируется до preview/full rescale, а `finalStagesSkipped` не смешивается с `workBudgetStop`. Все три повторные ревизии READY; related63/63 и полный набор 308/308. Реальные GrumU/BOg и gate пока не запускались, Q4 не заявлен.

## 2026-11-24: реализован offline core full-patch VP

`full-patch-vp.ts` работает прямо с `ArgCreateSynth`. LM меняет семь log-форм каждого активного слота. На текущей clip-маске normalized Gram внутреннего basis строит projected Kaufman `(I−BB+)J`; активная radial граница оставляет только tangent пары. Затем MGS отсекает зависимые столбцы до damped dense solve с partial pivoting. Внутренний solver строит normalized Gram по ненасыщенным отсчётам, совместно решает все квадратуры и соблюдает радиальные границы 0.001–1 с общей ulp-канонизацией. Каждая проба заново применяет clip и квантование; raw-only accept отсутствует.

Каждый outer trial проходит canonical render и сохраняет inner/RSS/saturation одной backtrack-пробы, поэтому изменение support при hardStop не использует старый WAV, а данные разных проб не смешиваются. Stationary и quantized plateau с ненулевым RSS допускают outer LM. Нулевой rank останавливает поиск, dense/non-descent отказ повышает lambda. Все input guards завершаются до initial render, включая maxOuter=0. Лучший proposed выбирается по global и затем J отдельно от saved. Финальная побайтовая проверка и global/J guard возвращают исходные patch/WAV при любом отказе. Явные maxOuter/maxInner/maxBacktracks ограничивают работу без часов; счётчики записывают N-проходы synth, basis, Jacobian, Gram и metric. Gram-учёт включает нормировку Jacobian columns, вычитание проекций в обоих MGS passes и нормировку independent basis. Матрица N×N не строится.

В Jacobian `duplicateOf` теперь сравнивает сохранённые исходные normalized columns, а не MGS residual. Добавлен повтор позднего независимого неортогонального столбца; rank-семантика не изменилась.

Тринадцать synthetic core known-answer проверяют постоянный тон в обеих фазовых моделях, три испорченные формы с delayed localized hardStop, clip trap raw 1.1 против clipped 1.5, отличие projected Kaufman от fixed-coefficient Jacobian, radial boundary, вырожденный и нулевой support, stationary initial с ненулевым RSS, атомарный trial, input guards, восстановление после rejected шага, J-floor fallback при росте global, no-op, canonical roundtrip, proposed/saved и отсутствие мутации входа. Known-count на восьми отсчётах фиксирует Gram 63N и полный sampleWork 128N, включая Kaufman и все векторные проходы outer navigation. Реальные A/B/CD не запускались; runner и character/bands отложены следующему этапу. Это не результат на реальных таргетах и не production-изменение.

Парный synthetic A/B на том же mixed входе сравнил прежний fixed-coefficient LM и projected Kaufman. Global вырос с 99.635031% до 99.896808%, J — с 98.614260% до 98.826098%, PCM RSS уменьшился с 277370 до 22174. Accepted/attempts: 61/72 против 23/51. WAV SHA-256 изменился с `c998e2929e110314a750468a92ff590d83a0447096d7b0432be609b5e26e100e` на `3475a1f5f48520cbd17ac808236850ec2d4df34470dbd42d881c380597d162ca`; patch SHA-256 — с `debb41bd5363fabc08b7e7b27669988505ca12c33ff62143f72878595518e666` на `9b2eea6c1a73dc3f6d26b0f8932acb23344d90f09ea97e0fe4e03b5ca21740e7`. Total sampleWork вырос с 371934156 до 804065724. Это численное свидетельство только для synthetic known-answer, не реальный A/B.

Проверки: 21/21 full-patch и 34/34 D/E/localized, всего 55/55. TypeScript, Prettier, target ESLint и diff check проходят.

## 2026-11-24: подготовлен аналитический Jacobian full-patch VP

`full-patch-jacobian.ts` работает прямо с `ArgCreateSynth` и держит квадратуры неподвижными. Для каждого активного слота он возвращает canonical contribution и семь производных по натуральным логарифмам `freqBase`, `freqStart`, обеих частотных форм и трёх амплитудных форм. Физические границы опубликованы также в log-шкале. On/off, delay, attack, hardStop и остальные поля не меняются.

Частотные производные integral-фазы проходят через canonical `createCyclePhase`, поэтому используют ту же таблицу трапеций и интерполяцию. Отдельные ветки сохраняют attack, clamp, hard support, амплитудный хвост endLevel и частотный хвост MIN. Finite guards отклоняют нечисловой результат. Нормированный MGS сообщает rank, нулевые, повторные и почти коллинеарные столбцы; на горячем пути будущего solver диагностику можно отключить.

Семь known-answer тестов сравнивают значения с `createOscillatorGroup`, все семь осей с центральными разностями в гладких точках обеих фаз, а kink проверяют односторонне. Отдельно покрыты смешанный patch с off-слотом, неизменность входа и вырожденные столбцы. Проверки: 7/7 профильных тестов с независимыми central differences через canonical renderer, полный комплекс 274/274, TypeScript, Prettier, target ESLint и diff check. Реальные A/B/CD и nonlinear solver не запускались: это фундамент гипотезы T36, не результат и не закон качества.
## 2026-11-24: v1.17.0 опубликована

Аннотированный тег `v1.17.0` и master указывают на `21ae21082af70407e9898609573fb8d8692bb509`. Чистый клон прошёл 267/267 тестов, backend и web build, Prettier и lint без ошибок. Выпуск содержит offline localized high/transient-атом и ulp-исправление. GrumU v2 получил NO GO: mean saved +0.015092 п.п., improved 2/4 и character WARN на обоих accepted. Это воспроизводимый отрицательный результат, не улучшение production.

## 2026-11-24: localized high-атом получил NO GO на GrumU

`localized-transient-grumu-v2` завершил 4/4 без ошибок после ulp-исправления. Saved global вырос только на seeds 1 и 4: +0.001357 и +0.059012 п.п.; среднее +0.015092, improved 2/4, J-floor и high guards соблюдены. Это ниже заранее заданного gate 0.5 п.п. Оба accepted получили WARN по характеру: seed 1 ухудшает f0, спад и низкие полосы, seed 4 — спад и низкие полосы. Q4 не пройден. Направление закрыто без увеличения бюджета и без production. Полный комплекс 267/267, backend/web build, Prettier и lint зелёные.

## 2026-11-24: v1 localized screening исправлен на ulp-границе raw fit

`localized-transient-grumu-v1` завершился как invalid screening реализации: seeds 1/2/4 получили ошибку диапазона startLevel, seed 3 остался unchanged после 16 exact. Это не NO GO модели и не оценка гипотезы. После завершения процесса выполнен только focused diagnostic seed 1, без полного A/B и CD. Он дал `slot=46`, `stage=raw`, `startLevel=1.0000000000000002`.

Источник найден в raw max-boundary: bounded solver задаёт квадратуры через `1·cos` и `1·sin`, а `Math.hypot` может поднять норму на один ulp выше 1. Его собственный feasibility guard это допускает, после чего строгая проверка `groupFromLocalizedAtom` останавливала сид до refit. Refit-путь проверен отдельно: его прежний converter канонизировал границу, но использовал более широкий допуск.

Теперь `canonicalizeLocalizedFitBoundary` обслуживает raw и refit одинаково. Только отклонение не более `4·Number.EPSILON` приводится к 0.001 или 1 с согласованным масштабом квадратур; внутридиапазонный fit возвращается без изменений, а значение `1.000000000001` отклоняется. Это не содержательный clamp и не изменение constraint solver. Known-answer воспроизводит исходные 1+ulp в raw и refit, затем проверяет canonical level 1. Ошибки runner содержат seed/slot/stage/value без лишних данных сигнала.

Полный повторный real screening не запускался; его выполнит основной агент. Проверки: 79/79 профильных тестов, TypeScript, Prettier, target ESLint и diff check. Результат модели по-прежнему неизвестен.

## 2026-11-24: localized transient прошёл адресный function-review fix

`validHighSweep` теперь ограничивает и freqBase, и freqStart значением 16000 Гц из `LOCALIZED_TRANSIENT_LIMITS`, а не общим потолком synth 20 кГц. Boundary-тест принимает ровно 16000 и отклоняет превышение любой из двух частот. Модель, bounded solver и порядок candidate selection не менялись.

`createOscillatorGroup` вызывает отдельный localized amplitude helper; default ветка по-прежнему возвращает исходную exponential-функцию. До рефакторинга зафиксированы SHA-256 PCM пресета: legacy `e1616a33ff5b73c348336377ef75ac53208a5e1722ea5de55d36c6b031e21005`, integral `1b1a825a219672d8b2011596c9f6011ba77e832fae1b475561a18f2a9c912819`. Они стали regression-тестом вместе с прежним legacy golden.

Localized pipeline разделён на `selectHighResidualCells`, `prepareLocalizedContext`, `evaluateLocalizedCandidates` и `finalizeLocalizedCandidate`; exact и canonical используют общий proposal guard, а DTO/fallback собираются отдельно. Runner разделён на загрузку проверенной базы, diagnostics и run DTO. Порядок solver-вызовов и счётчики оценок сохранены, clipping на canonical отказе по-прежнему не вычисляется.

Новые контроли покрывают rejected exact при непустом residual context, canonical отказ после accepted exact и две high-ячейки с двумя слотами при пределе 16 exact. Первый-winner fallback зафиксирован сознательно: если canonical guard отклоняет выбранного winner, источник сохраняется, а другой accepted proposal не продвигается. Это прежнее поведение, а не новый выбор. Проверки: 78/78 целевых тестов, TypeScript, Prettier, target ESLint и diff check. Реальные прогоны не запускались, Q4 и эффект на GrumU неизвестны.

## 2026-11-24: подготовлен один localized high-only атом поверх A+B2

`ArgAmpEnvConfig` получил optional `attack` и `hardStop`. Положительный attack задаёт sin²-нарастание, затем прежний экспоненциальный спад продолжается по локальному времени без атаки. Hard stop обнуляет сигнал с конца поддержки, а без него хвост остаётся на endLevel. Частотная огибающая не меняется. Missing/attack=0/hardStop=false сохраняют PCM обеих фаз; десятипараметровый vector и fixed-delay extraction отклоняют активные поля даже в off-слоте. T35 замораживает оба новых scalar-поля и различает отсутствие, ноль и false после JSON round-trip.

`localized-transient.ts` и `localized-transient-run.ts` проверяют один high-only атом поверх `k2-vp-clip-seed-refit` из сохранённого A+B2. До двух high-ячеек дают локальные FFT-пики без prefix window; свободные слоты или активные слоты с freqBase не ниже 1 кГц ранжируются по потере global. Существующий envelope bank, bounded raw fit и общий clip solver работают с полным target и fixedOffset. Для K1 добавлен отдельный вход на две квадратуры без дублирования атома. На слот разрешены четыре raw и четыре clip-refit exact-оценки, на сид — не более 16 и один принятый атом. Счётчики onset/raw/clip/exact ограничивают стоимость без wall-clock условий.

Accepted обязан поднять global, удержать J не ниже initial−0.05 и уменьшить selected high cell и total high RSS. Proposed raw/refit и saved canonical разделены, любой проигрыш сохраняет A+B2. Runner пишет patch/WAV/audit/report, clipping, character/bands и WARN при большем отклонении низа, f0 или decay. Gate продолжения заранее требует четыре сида, mean saved не менее +0.5 п.п. и минимум два улучшенных сида. Q4 PASS не выставляется.

Known-answer покрывают нулевые default-поля, onset 221 с attack 22 и точным концом поддержки, chirp с 9000 до 3000 Гц с global выше 99% в integral, нулевые onset/sweep controls, насыщенный fixed offset, отказ при росте selected high RSS и canonical fallback/round-trip. Целевые synth/fixed-delay/structural/joint/localized тесты, TypeScript, Prettier и lint проходят. Реальные A/B/CD не запускались: это гипотеза и проверенная механика, а не измеренный результат на GrumU.
## 2026-11-24: v1.16.0 опубликована

Аннотированный тег `v1.16.0` и master указывают на `54e614d6259804347cb32ca16c3c65c2c8633149`. Чистый клон прошёл 245/245 тестов, backend и web build, Prettier и lint без ошибок. Выпуск сохраняет fixed onset на всех этапах CD и содержит offline парный runner. Реальный BOg screening дал лишь +0.011 п.п. среднего дополнительного прироста delayed и не оправдывает увеличение бюджета. Production не изменён.

## 2026-11-24: frozen-delay CD screening не показал роста

`delayed-cd-bog5` завершил четыре пары без errors/skips. Delayed получил +0.000, +0.000, +0.020 и +0.022 п.п. global от source, среднее +0.011; control дал почти ноль. Delayed сохраняет преимущество +7.365 п.п. над control, но оно отражает прежний onset, а не дополнительный CD. Финальные canonical patch/WAV сохраняют onset, бюджет итераций совпадает. Screening не поддержал увеличение бюджета; следующий эксперимент — один localized high/transient-атом поверх A+B2.

## 2026-11-24: delayed runner прошёл function review

`runDelayedCdScreening` теперь сам задаёт parent attackBoost через `withAttackBoost` и восстанавливает состояние через `finally`; CLI больше не оборачивает вызов второй раз. Прямой тест с boost=3 сверяет baseline/final J обеих веток с независимым расчётом и проверяет восстановление после успеха и refined-ошибок.

Отсутствие delayed candidate и canonical unchanged без onset стали записями `skips` с причиной `no eligible delayed pair`, а не ошибками. Они попадают в JSON/Markdown и не дают exit1. Если audit заявляет refined, потерянные patch/onset и несовпадающий WAV по-прежнему вызывают ошибку, а runner продолжает остальные сиды.

`runArm` разделён на resolveArmInput, executeArmWorker, validateArmResult, measureArmResult и persistArmArtifacts; конфиг worker, solver и поля успешных patch/WAV/run/audit/history не изменены. Новый delayed CD-тест с explorationWindowStride=2 оставляет лучший delayed genome после rescaleScoresToCurrentMetric и сверяет финальный J с canonical WAV. Реальные CD/A/B не запускались.

Проверки: 245/245 тестов, TypeScript, Prettier, target ESLint и diff check. Оба прежних default golden прошли. Known-answer runner повторил delayedDelta=20.304, controlDelta=45.266, delayed-control=72.365 и J=77.539; финальный WAV побайтово совпал с canonical render patch. Эти числа описывают только синтетический regression fixture.

## 2026-11-24: подготовлен offline CD с неизменным onset

`mapSynthConfigToVectorWithFixedDelays` извлекает прежний десятипараметровый вектор и отдельный `fixedDelaySeconds`; старый конвертер по-прежнему отклоняет ненулевой delay. Sidecar проходит через CD, `createWaveForm`, `WaveformCache`, scale fitting, worker и финальный canonical patch/WAV. Задержка привязана к исходному слоту, поэтому off/on, relocation, prune и random restart не стирают её. Модульного состояния для delay нет, а отсутствие sidecar сохранило golden обычного CD.

`delayed-cd-run.ts` запускает delayed patch и исходный match с одинаковым явным бюджетом и seed. Он пишет patch/WAV/run/audit/history/checkpoints, повторно измеряет global/J по финальному WAV и сохраняет character/bands. Манифест задаёт phase и attackBoost, последний восстанавливается через `finally`. Пара с разным фактическим числом итераций получает ошибку. Команда первого screening использует `--iterations 5 --seeds 1,2,3,4`, но реальный CD/A/B в этой итерации не запускался. Это экспериментальная механика, а не доказанный выигрыш; production match/enhance/API не подключены.

Проверки прошли: 241/241 тест, TypeScript и backend build, Prettier, target ESLint и diff check. Полный ESLint сохранил 70 прежних warning без ошибок. Known-answer runner использует только синтетический тон во временном каталоге и не является реальным A/B.
## 2026-11-24: A+B улучшил все 32 эталонных match

`block-pursuit-ab-reference-v1` завершил 32/32 без ошибок. Средние saved global: BOg +2.761, Daft +0.899, Friend +1.223, GrumU +0.138, Jenry +0.929, LifeL +0.188, SpaceR +1.005 и techno +2.625 п.п. Все 32 WAV получили положительный saved прирост, но ни один таргет не перешёл уровень 4.6 п.п. по среднему. Это подтверждает общий небольшой эффект post-pass и не заменяет Q4 или слух. Clip-aware selection добавляет эффект в основном к GrumU; BOg, Daft и другие используют прежний VP/смену состава. Дальше нужны структурные формы и CD outer loop, а не больше блоков.

## 2026-11-24: второй GrumU-блок показал насыщение

`block-pursuit-ab-blocks2-grumu` завершён 4/4 без ошибок. Две пары дали +0.081, +0.341, +0.093 и +0.319 п.п. против match, среднее +0.209. Против одного блока среднее +0.138, поэтому второй добавил только +0.071 п.п. Это ниже gate 0.5 и показывает насыщение: третий блок не нужен. Полосовой аудит A+B не даёт Q4 PASS; потери seed 2 и 4 сохранены в отчётах. Следующий путь — frozen-delay CD outer loop и новые формы для high/transient, а не дополнительные одинаковые замены.

## 2026-11-24: v1.15.0 опубликована

Аннотированный тег `v1.15.0` и master указывают на `ee5340303aedd720df31d12d8483365794315424`. Чистый клон прошёл 231/231 тест, backend и web build, Prettier и lint без ошибок. Выпуск содержит offline D/E, clip navigation, refit и clip-aware K2 seed selection с раздельными proposed/saved отчётами. Production match/enhance/API их не вызывает.

A+B на GrumU дал accepted WAV на 4/4 и среднее +0.138 п.п., но Q4 не подтверждён. Независимый аудит нашёл дополнительные потери seed 2 более 1 дБ в трёх полосах, включая attack sub; seed 4 также теряет часть high/attack sub. Saved и step.after согласованы, а f0 в основном сохраняется. Второй блок и расширение на другие таргеты остаются экспериментами с character/bands аудитом, а не доказанным улучшением качества.

## 2026-11-24: clip-aware отбор K2-сидов улучшил все четыре GrumU

Сохранённый отчёт `block-pursuit-clip-refit-grumu` завершён 4/4 без ошибок. Proposed refit global составил 86.817122 на seed 1 (−0.016539 к baseline), 79.711221 на seed 2 (+0.043226), 86.534291 на seed 3 (−0.029243) и 86.844048 на seed 4 (+0.000200 global, +0.000102 J). Это proposed, а не сохранённые улучшения: seed 4 не прошёл прежний минимум +0.005 п.п. global, seeds 1/3 остались ниже baseline. Saved вырос только на seed 2: +0.043226 global и +0.048103 J. Средний saved global +0.010807 п.п., improved 1/4, screening не пройден. Остальные canonical fallback сохранили исходники.

Следующий контроль A добавляет optional `clipAwareSeedSelection`, по умолчанию выключенный и действующий только в K2. До top-8 каждая уже решённая пара получает RSS полного PCM: общий raw-sum складывает `choice.rawWithout` и два вклада, затем применяет clip и квантование. A сортирует по меньшему RSS; при tie сохраняет raw gain и порядок построения. Словарь, solver, слоты, восемь exact-кандидатов, VP/refit-навигация и guard не меняются. Стоимость — одна O(N)-оценка на уже построенную пару; `clipSeedObjectiveEvaluations` и выбранные пары с atomIndices/shapeKey/raw/clip rank записываются отдельно от refit и saved.

Runner добавил шестой режим `k2-vp-clip-seed-refit`: он включает A поверх B и сравнивает A+B с B раздельно по proposed raw, proposed refit и saved. Known-answer из девяти пар помещает clip-лидера на raw rank 9: default его отсекает, A включает первым; тест использует полный offset и PCM quantization. Integration подтверждает побитовый default/off, неизменный K1 и B без A, а также сохранение refit-навигации при неизменном top-8. Реальный `block-pursuit-clip-seed-refit-grumu` завершён 4/4 без ошибок. A+B дал accepted WAV на всех сидах: +0.054, +0.188, +0.058 и +0.252 п.п. против исходного match, среднее +0.138. Против B дополнительный выигрыш составил +0.127 п.п. Лучший global 87.096%. Это последовательный механический эффект, но ниже screening 0.5 и уровня шума 4.6; цель 98% не достигнута. Selector больше не мутирует входные pairs, а exact-тест доказывает передачу девятой raw-пары дальше только при A. Следующий контроль использует эту конфигурацию на втором блоке и на остальных таргетах, чтобы проверить продолжение и общность эффекта.

## 2026-11-24: реализован изолированный clip-aware refit VP-победителя

Optional `clipAwareRefit` по умолчанию выключен и работает только вместе с clip-aware K2-VP. После выбора raw-победителя solver получает те же слоты, `PreparedAtom`, нелинейные shapes и `choice.rawWithout`. Один E-старт от raw bounded fit меняет только четыре квадратуры: внешний offset складывается с вкладами пары до hard clip, поэтому target не заменяется остатком. Радиальные границы 0.001–1, не более 25 принятых итераций и ограниченный backtracking сохранены из проверенного solver. Полный D/E не вызывается, новые unit-базисы не строятся.

Raw и refit получают раздельные exact global/J/clipped RSS. Оба проходят прежний global/J guard, `betterCandidate` выбирает среди допустимых, raw остаётся fallback. Следующий центр и навигационные winnerGain/winnerClippedRss по-прежнему содержат raw fit. Пять проходов теперь допускают до 10 VP exact-оценок на попытку вместо 5; refitObjectiveEvaluations и backtracks считаются отдельно от навигации. Runner добавил пятый режим `k2-vp-clip-refit`. Независимые proposed raw/refit maxima сохраняют свои step/pass и больше не описываются как один winner. Для честного сравнения `refitPassPairs` и paired-таблица берут raw/refit из одного pass с общими slots/shapeKey. Saved по-прежнему описывает canonical result; unchanged сохраняет нулевые saved-дельты. Delayed post-pass не участвует.

Known-answer с ненулевым offset различает raw optimum 1.1 и clipped optimum 1.5, а намеренно неверный clip только пары сходится к 1.3. Integration off/on сохраняет slots, shape keys и raw-навигацию; выключенный B побитово совпадает с прежним clip-режимом. High-clip integration проверяет, что accepted refit выигрывает raw и его levels/phases попадают в BlockPursuitStep.atoms, patch и canonical WAV. В контроле без clip raw уже оптимален: refit делает ноль итераций, не выигрывает строгое betterCandidate, поэтому сохраняются raw patch/WAV. Итоги последующего реального B зафиксированы в более свежей записи выше. Прежний вывод о clip navigation остаётся в силе: proposed улучшился 4/4, но saved остался нулевым 4/4.

## 2026-11-24: clip-aware VP улучшает proposed, но не даёт saved на GrumU

Optional `clipAwareNavigation` выбирает центр, победителя прохода и направления joint-ходов по RSS полного PCM после clip и квантования. Solver, словарь, пять проходов, exact/canonical guard и число слотов не меняются. Clip и exact используют общий raw-sum helper, runner получает явный флаг режима. Численная ревизия и декомпозиция READY; профиль 15/15, полный комплекс 207/207, default golden legacy/integral побитово прежний.

Реальный GrumU A/B завершил 4/4 без ошибок. Clip улучшил proposed global на 2.342, 1.279, 2.169 и 0.678 п.п. против raw VP, среднее +1.617. Но абсолютные proposed 85.904, 74.922, 85.722 и 85.011 остались ниже baseline 86.834, 79.668, 86.564 и 86.844. Saved равен нулю на всех сидах, улучшенных WAV нет. Следующий контроль B меняет только четыре квадратуры уже выбранного победителя через clip-aware refit; навигация и J-floor не ослабляются.

## 2026-11-24: D/E для GrumU не прошли screening

`joint-projection-oracle.ts` строит совместную проекцию существующих активных осцилляторов. D меняет уровни и фазы с радиальными границами, E дополнительно учитывает hard clip и backtracking. Численная ревизия и декомпозиция READY, профиль 17/17; semantic-поля и hashes solver/patch/PCM до и после рефакторинга совпали.

Реальные v1/v2 завершились без ошибок. D принят только на seed 4 с +0.327456 п.п.; среднее saved +0.081864, improved 1/4. E принят на сидах 2/4 с +0.517663 и +0.346504; среднее saved +0.216042, improved 2/4. E seeds 1/3 отклонены по J-floor, D seeds 2/3 — по отрицательному global. Все rejected patch/WAV побайтово равны исходникам. Reporting v2 разделяет proposed/saved; все восемь D/E patch/WAV совпали с v1, поэтому solver не изменился. Это не общий эффект и не путь к 98%. Следующий A/B — clip-aware K2 VP без увеличения бюджета.

## 2026-11-24: water_15 получил независимый набор сидов

Запущен `water15-integral`: четыре сида, 300 итераций, 50 осцилляторов, integral и attackBoost 1. Manifest фиксирует проверенный кодовый коммит 9d1c587. Старый 200-итерационный `water-c4-integral` не смешивается с новым набором. Сторож запущен из чистого клона. Seeds 1/2 завершены без ошибок: global 91.868/93.170%, J 93.320/94.830%. Все 4/4 завершены: global 91.868/93.170/91.642/92.539%, J 93.320/94.830/92.671/95.408%. Анализ завершил 8/8 стадий. f0 отклоняется не более чем на 5.32 цента, биение не введено, но high атаки теряется на 14.05–19.94 дБ. Поэтому подготовлены четыре слепые пары в `water15-blind`; mapping записан, но не открывался. Автовыбор по global не выполняется.

## 2026-11-24: v1.14.0 опубликована, BOg-400 завершён

Аннотированный тег `v1.14.0` и master указывают на `30543152feadf1c40147051d80851f186fd4a1d9`; кодовый коммит `9d1c58737d16f0f3015a6d346ce39219856d9237` прошёл чистый клон с 206/206 тестами, backend и web build, Prettier и lint без ошибок. От предыдущего выпуска отличаются optional `osc.delay`, onset/clip oracle, mixed K2 и offline canonical delayed runner. Production match/enhance их не вызывает.

BOg-400 дал +4.991, +6.228, +7.602 и +10.595 п.п. global. Среднее +7.354, J +2.617, все четыре canonical patch/WAV улучшены и сверены с oracle. Лучший global 84.255% на seed 2. Onset больше не упирается в 200 мс: найденные вторые задержки лежат около 202–219 мс. Это подтверждает пользу явного расширенного контроля, но цель 98% остаётся открытой. Для GrumU задержки не работают; следующий A/B — D/E после повторных ревизий.

## 2026-11-23: canonical delay подтверждён на BOg, датасет завершён

Полный onset v1 завершил 8/8 без ошибок. BOg получил +4.272, +4.785, +5.761 и +8.491 п.п. global, среднее +5.827 и 4/4 улучшения. GrumU остался ниже baseline на всех четырёх сидах, среднее −2.090. Additive-контроль без удаления старых вкладов повторил BOg-эффект и не помог GrumU, поэтому прирост связан с поздними атомами, а не с заменой слотов.

`osc.delay` теперь хранит onset в секундах. До задержки synth пишет нули, затем использует локальное время для фазы, частотной и амплитудной огибающих. Missing/0 сохраняют прежний PCM в обеих моделях фазы. Вектор CD по-прежнему содержит десять параметров: конвертер отклоняет ненулевой delay вместо молчаливой потери. T35 замораживает delay как одиннадцатое scalar-поле.

`delayed-patch-run.ts` воспроизвёл все восемь лучших exact candidates как настоящие canonical patch/WAV. Canonical global/J совпали с oracle, ошибок нет. BOg получил средние +5.827 global и +1.848 J; лучший итог — 82.812% на seed 2. GrumU четыре раза откатился к исходному patch/WAV с нулевой дельтой. До 98% ещё далеко, а слух и Q4 этот результат не закрывают.

Рефакторинг onset разделил scan/build/exact/report и validate/prepare/collect/select/diagnostics. Повторный BOg seed 1 полностью совпал с сохранённым v1 после исключения времени выполнения и исторического флага о поддержке synth: global 81.906678%, onset 4607/8820, 38 exact-оценок. В v2 добавлены mixed delayed+zero пары; known-answer восстановил onset 300/0 и global 98.738% против 48.464% у paired zero. Независимая delay-ревизия дала READY после исправления счётчика delayed-атомов. Ревизия декомпозиции подтвердила разделение onset-этапов; runner теперь записывает `no-candidate` без WAV и без ошибки, если oracle ничего не нашёл. Слишком маленький предел onset, который округляется в ноль отсчётов, отклоняется. Реальный mixed v2 завершил 8/8 без ошибок: BOg повторил среднее +5.827 global и +1.848 J, GrumU снова не превзошёл baseline и откатился к исходникам. Все восемь canonical patch/WAV побайтово совпали с v1. Отдельный BOg-контроль до 400 мс ещё выполняется.

`reference-integral` завершён 32/32 без ошибок. Анализ выполнил 8/8 стадий на 1581 осцилляторе. Beat-отчёт содержит 10 preserved, 6 lost, 6 introduced и 10 absent; techno_1 получил introduced на сидах 1, 3 и 4, поэтому селектор оставляет ему no-candidate. Полный отчёт Q4 по-прежнему не назначает допуски: LifeL показывает до 1289 центов, решение остаётся за пользователем.

## 2026-11-23: onset/clip oracle запущен на реальных таргетах

`residual-onset-oracle.ts` проверяет независимое целое время начала атома без изменения `ArgCreateSynth`. K1 и K2 выбирают слоты отдельно, каждый exact delayed обязан иметь paired zero с теми же descriptions/slots/rawWithout. Theoretical и exact candidates выводятся раздельно. Десять onset-тестов и пять block-тестов прошли; вместе с VP и T35 integration-профиль дал 39/39. Независимая ревизия подтвердила корректность локального времени, МНК, clipping, Parseval и paired controls после исправления трёх блокеров.

Реальный прогон `residual-onset-oracle-v1` запущен на GrumU и BOg seeds 1–4. Он пишет атомарные report.json/md после каждого сида, восстанавливает attackBoost и не создаёт production patch/WAV. Полный словарь требует примерно 9.2 тысячи onset-фитов на сид, поэтому поиск занимает десятки минут на всём наборе. До завершения отчёта нельзя решить, нужны ли delayed atoms, clip-aware VP или другой механизм.

## 2026-11-23: v1.13.0 опубликована

Коммит `05de2be51a12e44966e284991988809769655e83` получил аннотированный тег `v1.13.0`; master и тег отправлены в origin. Чистый клон прошёл установку из lockfile, 187/187 тестов, backend и web build, Prettier и lint с нулём ошибок. Тег содержит offline K2 variable projection и защищённый T35-runner. BOg VP улучшился в среднем на 2.757 п.п., GrumU VP остался нулевым; цель 98% и Q1–Q5 открыты. Production не изменён. Следующий onset/clip oracle в этот тег не входит.

## 2026-11-23: VP помог BOg, но не GrumU

Добавлен optional K2 variable projection: пять детерминированных проходов меняют freqBase, sweep ratio, amp duration и slope двух атомов, а уровни и фазы каждый раз заново решает bounded МНК 4×4. VP стартует и от принятого K2, и от лучшего guard-отвергнутого exact candidate. Навигация использует RSS gain, но принимает результат только полный global/J guard и canonical WAV.

Полный `block-pursuit-vp-screen` завершил 8 пар без ошибок. На BOg K1, K2 и VP дали средние приросты +1.379, +1.895 и +2.757 п.п. VP превзошёл K2 на всех четырёх сидах, среднее преимущество +0.862 п.п.; приросты VP составили +1.078, +0.862, +3.368 и +5.722. Это ниже проектного порога 4.6 и не достигает 98%. Windowed J у VP всегда остаётся выше исходного match, но на части сидов ниже fixed K2, поэтому global нельзя рассматривать отдельно.

На GrumU K2 и VP не улучшили ни одного сида; K1 дал только +0.048 на seed 4. VP для GrumU закрыт, увеличивать его бюджет или переходить к K4 без нового наблюдения не нужно. На уже улучшенном BOg24 seed 4 fixed K2 дал +0.0949 п.п., а VP вернул k2-fallback с тем же WAV: итог 79.563% против 79.468% исходника. Следующий шаг — onset/clip oracle, потому что текущие атомы всегда начинаются в нуле, а линейный VP не учитывает hard clip при навигации.

После ревизии декомпозиции VP разделён на cached evaluator, построение 16 одиночных и четырёх совместных ходов и обработку прохода. Compact output до и после совпал полностью: SHA-256 `899642afffc5d6221ad94bd93ee5a9e566e55f385bad626403bd0c0c40e790cf`, WAV SHA-256 `ee264003f0eb1be39f404f2d1f219de815df06d620d86c708742c70f9089ad95`. Порядок кандидатов, accepted-решения, проходы, аудит и счётчики не изменились.

Независимая численная ревизия VP дала READY после исправления схемы audit: boolean `variableProjection` больше не перезаписывается объектом, полная сводка хранится в `variableProjectionAudit`. Исправление не меняет алгоритм или WAV. Production не подключён.

## 2026-11-23: усилен offline gate T35-runner

`structural-variants-run.ts` проверяет все обязательные metadata после JSON-разбора, включая hypothesisId, slug, seed, codeRevision, phaseModel и hash. Перед записью он заново строит ожидаемый вариант из source/spec и семантически сравнивает patch, manifest и audit; удалить frozen-запись и одновременно изменить candidate больше нельзя. Подделанный audit также отклоняется. Точный диапазон длительности [0.5/44100, 2] с гарантирует хотя бы один отсчёт. Все structural tests прошли 20/20, tsc и target ESLint зелёные. Инструмент строит только механические варианты и не выставляет PASS закона или качества.

## 2026-11-23: v1.12.0 опубликована

Коммит `3e58c276c7b632e1f6f27aed108191e5089d2dc6` получил аннотированный тег `v1.12.0`; код и тег отправлены в origin. Чистый клон этого коммита прошёл установку из lockfile, 176/176 тестов, backend и web build, Prettier и lint с нулём ошибок. Тег содержит чистые T35-операторы и равнобюджетный offline K1/K2 с bounded solver. BOg K2 дал среднее +1.895 п.п. против +1.379 у K1, GrumU K2 остался нулевым. Production не изменён, цель 98% и Q1–Q5 открыты. Следующие VP и T35-runner в этот тег не входят.

## 2026-11-23: анализ 29 прогонов завершён

Актуальный сторож завершил 8/8 стадий на 29 completed runs. Techno_1 seed 1 получил global 73.30% и J 71.73%. Исходник techno_1 не подтверждает биение, но match seed 1 получил класс introduced: новый признак появился только после синтеза. Поэтому `beat-select` вернул для techno_1 no-candidate; автоматический перенос или выбор такого патча запрещены. В отчёте теперь 10 preserved, 6 lost, 4 introduced и 9 absent. Preserved-выбор Friend 3, GrumU 4, Jenry 3 и SpaceR 3 не изменился.

## 2026-11-23: сбор и анализ восстановлены после перезапуска

Перезапуск сервера остановил рабочие процессы, но сохранил 29 completed runs и артефакты A/B. Сборщик запущен тем же исходным набором параметров на существующем датасете: он пропустил все completed runs, продолжил techno_1 seed 2 с доступного чекпоинта 50 и запустил seed 3. Повторять незавершённые итерации после потери процесса пришлось только там, где не было более свежего сохранённого вектора.

Первый восстановленный сторож из `/opt/synth` выполнил только 4 стадии, потому что этот каталог стоит на старой divergent-ветке. Он остановлен; новый сторож запущен из текущего release-worktree и явно записал свой repo в журнале. Его `refresh-analysis` выполняет 8 стадий и перезаписывает производные отчёты актуальным кодом. Сборщик при смене сторожа не останавливался.

## 2026-11-23: чистые операторы T35 интегрированы

`structural-variants.ts` строит membrane-only, body-plus-named-attack и all-components только по явной полной разметке. Частотные и длительностные эвристики роли не назначают. Любая новая частота вне нормы отклоняет весь вариант без частичной правки или независимого clamp. Манифест фиксирует planned edits и значения всех остальных scalar-полей; verifier ловит их подмену, audit содержит только фактические изменения. Пустой `attackLinked` делает первые два оператора эквивалентными и не даёт двух независимых подтверждений; пустой `fields` у named-связи запрещён.

Независимая ревизия нашла граничный случай `-0`: JSON превращает его в `0`, а `Object.is` раньше считал такие нули разными. `readField` теперь канонизирует числовой ноль к +0 для manifest, verifier и audit. Тринадцать профильных тестов прошли, включая полный аудит правок, tamper каждого scalar-поля, ошибки разметки, JSON round-trip и побайтовый no-op PCM. Функциональная ревизия дала READY до найденного граничного случая, после исправления повторные tsc, ESLint и 13/13 зелёные. Production не подключён; механика не закрывает Q1–Q5 и не доказывает закон качества.

## 2026-11-23: равнобюджетный K2 screening закрыт для GrumU

Добавлены `block-pursuit.ts` и `bounded-quadrature.ts`. K1 и K2 используют общий словарь v3 и проверяют несколько слотов. Совместный solver сначала решает свободную систему, а при нарушении уровней 0.001–1 перебирает наборы free/min/max, пересчитывает свободные коэффициенты и численно оптимизирует фазы границ. Canonical WAV должен сохранить суммарный прирост global не меньше 0.005 п.п. за принятый блок, текущий J-допуск 0.01 и исходный floor 0.05. Численная ревизия и ревизия декомпозиции завершились READY; профильный набор прошёл 17/17. Рефакторинг общего словаря дополнительно проверен против `v1.11.0` на BOg seed 1: patch, WAV, метрики и шаг совпали. После замены bounded solver итоговые K2 patch/WAV всех восьми сидов побайтово совпали с первым screening; v2 меняет только бюджет контроля K1.

Первый screening давал K1 один блок, а K2 — два атома и поэтому не отделял совместный МНК от удвоения замен. Его результаты не используются для вывода о преимуществе K2. В честном `block-pursuit-screen-v2` K1 получает два последовательных одиночных блока, K2 — одну пару: оба могут заменить два слота. Все исходные и итоговые patch/WAV прошли canonical check, ошибок runner не записал.

На BOg K1 дал +0.684, +0.512, +2.260 и +2.060 п.п., среднее +1.379. K2 дал +0.822, +0.485, +2.799 и +3.476 п.п., среднее +1.895. Разница K2−K1 — +0.137, −0.027, +0.539 и +1.416 п.п., среднее +0.516; K2 выигрывает 3/4 сида. Средний прирост J составил +1.238 у K1 и +1.449 у K2. Это диагностический эффект ниже 4.6 п.п.; лучший K2 global здесь 74.28%, цель 98% не достигнута.

На GrumU K1 улучшил только seed 4 на +0.048 п.п., среднее +0.012. K2 не улучшил ни одного сида. По заранее заданному правилу полный K2 не запускается: для GrumU направление закрыто. Следующий механизм — variable projection: он должен сохранить лучшую пару даже после guard-отказа, менять частоты, sweep ratio и огибающие, а затем заново решать общий МНК. Production match/enhance/API не изменены.

## 2026-11-23: v1.11.0 опубликована

Коммит `31eeea1cd4aa21fb4aa112a89ec5a6a6bd670841` получил аннотированный тег `v1.11.0` и отправлен в `origin/master` вместе с тегом. Чистый клон этого коммита прошёл независимую установку зависимостей, 158/158 тестов, backend и web build, Prettier и lint с нулём ошибок. Тег содержит только offline post-pass: основной match, enhance и API не изменены. BOg24 улучшился в среднем на 4.706 п.п., GrumU остался без общего эффекта; цель 98% и Q1–Q5 открыты.

## 2026-11-23: pursuit v2 и 28 готовых прогонов датасета

Целый отчёт `matching-pursuit-v2/report.json` подтвердил словарь 2. BOg улучшился на всех четырёх сидах: +2.667, +1.696, +4.117 и +7.385 п.п.; среднее +3.966 при SD 2.487. GrumU дал только +0.074 на сиде 4 и ноль на остальных, среднее +0.019. Порог 4.6 и общий эффект не достигнуты, поэтому post-pass остаётся offline. Все итоговые patch/WAV прошли canonical check.

Контроль на 24 шага завершён: BOg получил +3.104, +2.426, +4.633 и +8.662 п.п., среднее +4.706 при SD 2.794. Все четыре сида улучшены, среднее впервые превысило 4.6 п.п.; поиск сам остановился после 20, 22, 20 и 23 атомов. Лучший итоговый global seed 4 — 79.47%, поэтому до 98% ещё далеко. Это доказанный парный эффект только для BOg, не общий выигрыш. Дефолт остаётся 12, экспериментальный предел 48; runner заранее отклоняет неверные `--steps`/`--passes`. Отклонённый diverse-shortlist вынесен в явный `--diverse 1`; дефолт 0 соответствует словарю 2, давшему +4.706.

Сборщик `reference-integral` продолжает techno_1: завершены 28/32, включая SpaceR 4/4. Сторож автоматически обновил анализ после каждого нового прогона, последний зарегистрированный цикл на 28 прогонах завершил 8/8 стадий. Seed-отчёт теперь содержит 10 preserved, 6 lost, 3 introduced и 9 absent. Селектор дополнительно выбрал SpaceR seed 3: global 90.66%, Val R² 0.656, Δf 1.00 Гц, глубина 0.887. SHA-256 скопированного WAV совпадает с исходным match-файлом. Friend 3, GrumU 4 и Jenry 3 не изменились.

Полный комплекс проекта после добавления high-контроля прошёл: 158/158 тестов, backend и web build, Prettier, lint с нулём ошибок. Обычный match, enhance и API не изменены.

Дополнительный GrumU-контроль сохранил прежние лучшие атомы и добавил в shortlist до четырёх кандидатов для high-атаки и разных окон. Результат не изменился: только seed 4 получил +0.074 п.п., среднее осталось +0.019. Разнообразие shortlist одиночных атомов отклонено как решение для GrumU. Отдельный known-answer 6 кГц с огибающей 5 мс прошёл, поэтому причина не в отсутствии такого атома в словаре. Следующий механизм должен подбирать несколько компонентов совместно либо доводить их нелинейные параметры; повторять одиночный shortlist не нужно.

## 2026-11-22: residual post-pass проверен на восьми match-сидах

Абсолютный FFT-разбор остатка изменил приоритет эксперимента. У BOg seed 2 остаток содержит 59.17% sub и 31.98% low, а mid+high только 8.85%. У GrumU seed 4 high занимает 46.72%, mid+high вместе 59.75%. Поэтому high-only перенос не мог стать общим решением: даже идеальное удаление mid+high дало бы BOg меньше одного пункта global.

Добавлены два offline post-pass и общий runner `quadrature-refit-run.ts`. Квадратурный refit решает 2×2 МНК для startLevel/phase каждого существующего осциллятора, не меняя частоты, огибающие и флаги. Первый парный A/B дал BOg +0.056 и GrumU +0.003 п.п. После исправления абсолютного J-floor и canonical render повторный отчёт дал BOg +0.131 и GrumU +0.003 п.п. Оба далеки от 4.6 п.п.; refit не включается.

Residual matching pursuit ищет до 12 пиков в окнах 20/100 мс и на всём сигнале, ранжирует банк огибающих, затем точно проверяет до 12 атомов на полном WAV. Бюджет осцилляторов не растёт: используется свободный слот или замена с наименьшей потерей global. Словарь v1 на BOg улучшил все четыре сида: +2.340, +0.842, +3.032 и +4.522 п.п.; среднее +2.684, SD 1.529. На GrumU ни один атом не прошёл guard, среднее 0. Это полезный сигнал для BOg, но не общее улучшение и не достижение 98%.

Known-answer выявил дефект низкого sweep-словаря: FFT-пик swept-тона не совпадает с его базовой частотой, поэтому стационарный атом выигрывал. Словарь 2 перебирает базу грубо и уточняет её с шагом 0.5 Гц; теперь тест выбирает swept-атом и не перестраивает исходный шаблон. Независимые ревизии также нашли нулевой fit без соответствующего patch, incremental финал refit, накапливающийся J-допуск и потерю attackBoost в CLI. Всё исправлено: нулевой fit отклоняется, финальные WAV/метрики берутся из canonical render, J-floor фиксирован от исходного match, итоговый patch/WAV проверяется перед записью, attackBoost восстанавливается через `finally`.

Профильный набор прошёл 11/11, включая legacy/integral, patch/WAV round-trip, нулевой и малый fit, sweep и восстановление boost. Словарь 2 запущен на тех же восьми сидах; его итоги будут записаны после завершения. Новые модули не импортируются production match, enhance или API и не утверждают структурный закон T35. При повторном v2 несколько писателей сначала повредили общий лог; дубликаты остановлены. Числа refit подтверждены атомарным `report.json`, итог pursuit будет взят только из целого JSON-отчёта, а не из повреждённого лога.

## 2026-11-22: v1.10.1 опубликована

Коммит `356b6821a3d4a36dbf0bcc6896b3280214b89a7e` (`fix: serialize dataset analysis watchers`) отправлен в `origin/master`; аннотированный тег `v1.10.1` тоже отправлен. Чистый клон прошёл `npm ci` для backend и web, backend build, 146/146 тестов, lint с нулём ошибок, Prettier и web build. Версия пакета 1.10.1, дерево чистое. Гонка в чистом клоне повторила `status=0 started=1 duplicates=5`, повторный запуск после завершения прошёл. Основной сторож продолжает ждать новый completed-run.

## 2026-11-22: сборщик продолжен, сторож ждёт новый сид

Проверка процессов показала, что исходный сборщик `reference-integral` не остановился: PID 4055825 работает с `--iterations 300 --seeds 1,2,3,4 --oscillators 50 --parallel 2 --phase integral`. Перезапуск не потребовался. Лог продолжает пополняться: LifeL seeds 3–4 дошли до 200–225/300. Манифест подтверждает те же 300 итераций, 50 осцилляторов и integral.

Обновлён `.opencode/tools/dataset-watch.sh`: он больше не использует старый `/opt/synth`, а запускает анализ из своего репозитория. Добавлены полный лог последнего анализа, повтор после ошибки и режим `DATASET_WATCH_WAIT_FOR_NEW=1`. Первая проверка выявила гонку pid-файла: два одновременных запуска могли оба пройти проверку, а чужой `EXIT`-trap мог удалить блокировку. Pid-файл заменён на `flock`: дескриптор 9 остаётся открытым до выхода, ОС сама снимает блокировку после аварии, поэтому переиспользование PID не мешает запуску. Для инструмента нужен `flock` из util-linux.

`bash -n` прошёл. Гонка шести одновременных запусков дала `status=0 started=1 duplicates=5`; после завершения победителя повторный запуск прошёл с тем же оставшимся lock-файлом. Основной сторож заменён исправленным: PID 796254, интервал 120 секунд, стартовый счётчик 22. `/proc/796254/fd/9` указывает на `dataset-watch-995479238.lock`, повторный запуск отклонён. Повторный анализ текущих 22 прогонов не запускался; следующая 8-стадийная проверка начнётся после нового completed-run. Повторный release gate подтвердил атомарность `flock` и вернул READY. Полный комплекс прошёл: 146/146 тестов, backend и web build, Prettier, lint с нулём ошибок.

## 2026-11-22: v1.10.0 опубликована

Коммит `5838f1fee67542ac02f22e148957a120f1befb16` (`feat: report seed-based character tolerance candidates`) отправлен в `origin/master`; аннотированный тег `v1.10.0` указывает на него и тоже отправлен. Release gate и ревизии декомпозиции и JSDoc вернули READY.

Чистый клон этого SHA прошёл `npm ci` для backend и web, backend build, 146/146 тестов, lint с нулём ошибок, Prettier и web build. Пакет в клоне имеет версию 1.10.0, рабочее дерево чистое. Общий анализ завершил 8/8 стадий. Кандидаты Q4 остаются наблюдениями для согласования, а не автоматическими порогами. Сборщик продолжает оставшиеся 10 прогонов; слепой турнир water_12 ждёт слухового выбора пользователя.

## 2026-11-22: кандидаты Q4 показали разброс между таргетами

Добавлен `character-tolerances.ts` и подключён восьмой стадией `refresh-analysis`. Отчёт не выбирает порог сам: он показывает медиану, p90 и максимум target-level p90, а также максимум наблюдений для f0, спада и каждой полосы. Два unit-теста и TypeScript прошли.

На 22 прогонах шести таргетов f0 дал 12.08 / 39.31 / 58.40 / 60.01 цента, спад — 10.99 / 28.14 / 28.25 / 34.89 мс. P90 f0 по таргетам: BOg 20.22, Daft Punk 6.07, Friend 4.76, GrumU 2.59, Jenry 18.09, LifeL 58.40 цента. Разброс LifeL на порядок больше, чем у GrumU, поэтому глобальный max 58.40 нельзя объявить разумным допуском характера. Нужны полный датасет и явный выбор пользователя между target-level и общим правилом.

Полосы сохраняют контекст энергии: например, body/sub занимает 97.598% энергии тела и имеет кандидаты 0.30 / 1.15 / 1.35 / 1.37 дБ, а body/high только 0.018% и десятки дБ. Тихие полосы не должны получать тот же вес, но вес закона пока не назначен. Seed-отчёт обновлён до 22 runs: 7 preserved, 5 lost, 3 introduced и 7 absent. Выбор Friend 3, GrumU 4 и Jenry 3 не изменился, LifeL получил no-candidate. Полный комплекс v1.10.0 прошёл: 146/146 тестов, backend и web build, Prettier, lint с нулём ошибок. Все 8 стадий анализа завершились: 22 прогона, 1087 осцилляторов и 1389 сопоставленных пар.

## 2026-11-22: water_12 получил слепой турнир match-сидов

Проверены четыре готовых match-прогона water_12 без нового спуска. Global лежит в диапазоне 94.91–95.45%, но он не выбирает лучший характер. Seed 2 даёт максимальный global 95.45%, однако вносит биение, отсутствующее в исходнике, и теряет высокие в атаке на 51.5 дБ. Seed 4 тоже вносит биение и укорачивает спад на 35.8 мс. Seed 3 не вносит биение, но теряет высокие в атаке на 50.9 дБ и отклоняет f0 на 5.18 цента.

Seed 1 остаётся без биения, меняет f0 только на 0.05 цента, укорачивает спад на 20.4 мс и теряет высокие в атаке на 13.4 дБ. Это лучший кандидат среди absent-сидов по сохранению атаки и f0, хотя его global 94.91% ниже максимального. Назначать вес global против полос без согласованных допусков Q4 нельзя, поэтому автоматический выбор не включён.

Создан слепой турнир `datasets/water12-blind/README.md`: исходник против seed 1 и seed 1 против seeds 2–4. Порядок A/B сидируется, соответствия лежат в `mapping.json`, который нельзя открывать до голосования. Нужен выбор по естественности атаки, низа и общего характера; это ручной шаг Q5.

## 2026-11-22: v1.9.0 опубликована

Коммит `deba4fcc24bf0c529eb7f44fa8311100b15994e1` (`feat: select preserved low-end match patches`) отправлен в `origin/master`; аннотированный тег `v1.9.0` указывает на него и тоже отправлен. Release gate и повторные ревью контрактов, декомпозиции и JSDoc вернули READY.

Чистый клон этого SHA прошёл `npm ci` для backend и web, backend build, 144/144 тестов, lint с нулём ошибок, Prettier и web build. Пакет в клоне имеет версию 1.9.0, рабочее дерево чистое. Выбранные артефакты Friend seed 3, GrumU seed 4 и Jenry seed 3 лежат в `datasets/beat-selected`; их WAV побайтово совпадают с исходными match-файлами. Перенос остаётся offline и отклонён, обычный match и enhance не изменены.

## 2026-11-22: перенос отклонён, preserved-сиды выбраны

Проверены три offline-пути восстановления биения на пяти lost-патчах: Friend 1/4 и Jenry 1/2/4. Полная замена с refit коэффициентов улучшила Jenry seed 2 до accepted, но уронила global с 86.93% до 81.62%; остальные замены тоже потеряли global. Guard по атаке и хвосту вне validation затем отклонил все пять вариантов, включая Jenry seed 4. Фазовый ремонт сохранил global, но не восстановил accepted: Friend 1 R² 0.439→0.445, Friend 4 0.241→0.270, Jenry без изменений. Доводка огибающих дала Friend 1 R² 0.397 и Friend 4 R² 0.402 при global 93.05% и 90.80%; Jenry seeds 1, 2 и 4 снова без изменений. Ни один путь не прошёл критерий accepted без потерь, поэтому сервис их не использует.

Добавлен `beat-select.ts`: он выбирает максимум global только среди preserved и не меняет артефакты. Три unit-теста проверяют фильтрацию introduced/lost, tie-break, no-candidate и точное копирование байтов. Выбраны Friend seed 3 global 93.62%, Val R² 0.610, GrumU seed 4 global 86.84%, Val R² 0.708, и Jenry seed 3 global 88.56%, Val R² 0.645. BOg и Daft Punk получили no-candidate. После завершения Jenry seeds 3–4 отчёт содержит 20 runs: 7 preserved, 5 lost, 3 introduced и 5 absent. SHA-256 выбранных WAV совпадает с исходными match-файлами. Команда: `npx tsx src/dataset/beat-select.ts --dataset datasets/reference-integral --out datasets/beat-selected`.

Восемь known-answer тестов переноса прошли, включая пару 200/204 Гц, сохранение полезного тона 100 Гц, фазы, доводку огибающих, legacy-sweep и длину исходника. Ещё три теста проверяют длину и sample rate patch-WAV. Offline-инструмент оставлен для повторения отрицательных контролей. Полный комплекс на v1.9.0 прошёл: 144/144 тестов, backend и web build, Prettier, lint с нулём ошибок.

## 2026-11-22: v1.8.0 опубликована

Коммит `db177230f1390a5e1af83573578bfa201d12ad19` (`feat: validate low-end beating across match seeds`) отправлен в `origin/master`; аннотированный тег `v1.8.0` указывает на него и тоже отправлен. Независимый release gate вернул READY после свежей backend-сборки с полным путём исходника.

Чистый клон этого SHA прошёл `npm ci` для backend и web, backend build, 130/130 тестов, lint с нулём ошибок, Prettier и web build. Пакет в клоне имеет версию 1.8.0, рабочее дерево чистое. Общий анализ завершил 7/7 стадий. Следующий эксперимент — восстановление подтверждённого семейного биения на lost-сидах через волну и огибающие, без включения его для water_12/15 и без эвристики числа осцилляторов.

## 2026-11-22: match может и стирать, и создавать биение

Добавлен `beat-seed-report.ts` и подключён седьмой стадией `refresh-analysis`. Отчёт сравнивает completed match-WAV с исходником той же моделью 2 и классифицирует исход как preserved, lost, introduced или absent. Три unit-теста и TypeScript прошли; отдельный контроль не даёт одинаковым basename из targets и extra подменить исходную модель, потому что сопоставление идёт по полному пути. Команда для повторения: `npx tsx src/dataset/beat-seed-report.ts --dataset datasets/reference-integral`.

| Таргет | Исходник | Accepted сиды | Preserved | Lost | Introduced | Absent |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| BOg | не принят | 2, 3 | 0 | 0 | 2 | 2 |
| Daft Punk | не принят | 3 | 0 | 0 | 1 | 3 |
| Friend | кандидат | 2, 3 | 2 | 2 | 0 | 0 |
| GrumU | кандидат | 1, 2, 3, 4 | 4 | 0 | 0 | 0 |
| Jenry | кандидат | — | 0 | 2 | 0 | 0 |

Всего 9/18 accepted: 6 preserved и 3 introduced; остальные — 4 lost и 5 absent. GrumU стабилен по всем четырём сидам (Δf 4.4–5.4 Гц против 4.9 у исходника). Friend сохраняется только на сидах 2–3, а на сидах 1 и 4 проверочный R² падает до 0.439 и 0.241. Два готовых сида Jenry тоже теряют признак: R² 0.467 и 0.473. BOg и Daft Punk показывают, что синтез способен внести биение, которого измеритель не подтвердил в оригинале. Поэтому нельзя оценивать сохранение характера только по global suppression или по числу accepted match. Сервис новых осцилляторов биения не получает: сначала нужно объяснить lost/introduced и проверить вмешательство на отложенных сидах.

Финальный комплекс прошёл: 130/130 тестов, backend и web build, Prettier, lint с нулём ошибок. Все семь стадий `refresh-analysis` тоже прошли. На момент стадий признаков были готовы 17 прогонов и 839 осцилляторов; seed-отчёт учёл уже 18, потому что сборщик завершил ещё один прогон во время анализа. Всего в датасете 18/32.

## 2026-11-22: ревью исправило модель биения перед выпуском

Независимые ревью нашли пять дефектов первой модели: `f0` видел 20 мс проверочного участка, абляция не компенсировала АЧХ фильтра, тишина получала R²=1, поле `depth` измеряло баланс амплитуд вместо глубины огибающей, а локальное уточнение допускало Δf=8.5 Гц. Исправлена модель 2: `f0` ограничен 80–180 мс, абляция делит компоненту на модуль АЧХ и учитывает задержку, тишина даёт нулевые метрики, глубина равна `(max−min)/max`, Δf ограничен 8 Гц. Имена WAV вмешательств получили уникальные префиксы, а `no-model` остаётся в отчёте.

Девять профильных тестов модели 2 прошли, включая абляцию 200/204 Гц и независимость `f0`. Последующий полный комплекс подтвердил их в общем наборе.

| Файл | Δf, Гц | Глубина | R² пары на проверке | Выигрыш остатка | Итог |
| --- | ---: | ---: | ---: | ---: | --- |
| BOg | 1.10 | 0.942 | 0.469 | 0.746 | не принят |
| Daft Punk | 8.00 | 0.117 | 0.477 | −0.232 | не принят |
| Friend | 5.80 | 0.654 | 0.589 | 0.945 | кандидат |
| GrumU | 4.90 | 0.746 | 0.679 | 0.855 | кандидат |
| Jenry | 2.30 | 0.776 | 0.741 | 0.840 | кандидат |
| LifeL | 8.00 | 0.709 | 0.092 | −0.050 | не принят |
| SpaceR | 1.60 | 0.819 | 0.782 | 0.716 | кандидат |
| techno_1 | 1.00 | 0.929 | 0.211 | 0.789 | не принят |
| water_12 | 3.30 | 0.035 | 0.998 | 0.112 | не принят |
| water_15 | 6.20 | 0.774 | −16.859 | −11.620 | не принят |

Абляция второй компоненты дала 4/4 повторных отклонений: Friend получил R² −0.413, GrumU 0.390, Jenry 0.152, SpaceR −0.694. Это согласованность вмешательства только для исходно принятых кандидатов, а не полное Q2 по всем эталонам. Семейный вывод сохранился, но добавлять биение остальным сигналам нельзя. Завершены 16/32 match-прогонов; сборщик продолжает работу.

## 2026-11-22: комплекс первой модели v1.8.0 и общий анализ зелёные

Полный комплекс прошёл: backend и web build, 124/124 тестов, Prettier, lint с нулём ошибок. `refresh-analysis` завершил 6/6 стадий: обработал 15 готовых match-прогонов четырёх таргетов, 739 осцилляторов и 933 сопоставленные пары, затем отдельно измерил все 8 исходных WAV и подтвердил четырёх кандидатов биения. Отчёт лежит в корне датасета; старый каталог `beat-report/`, который обходчик принимал за дополнительный таргет, сохранён вне датасета. Это проверка инструмента, а не закрытие holdout или Q1–Q5.

## 2026-11-22: первая модель биения проверена на всех 8 и водных

Старый индекс модуляции не использовался, потому что он реагировал на спад и свип. Модель обучает одиночный затухающий тон и пару на 80–180 мс и проверяет их на 180–300 мс без новых коэффициентов. Перед эталонами исправлена ошибка отладочной базы (`sin(2πt)` без частоты); в расчёт принимаются только результаты после исправления и known-answer контролей.

Принятие требует pairTrainR2 ≥ 0.8, pairValR2 ≥ 0.5, valGain ≥ 0.5, прирост R² ≥ 0.005 и глубины ≥ 0.05. Одиночный тон получил глубину 0.009 и отклонён. Пары 50/54 и 50/58 восстановлены с R² независимого участка 0.985 и 0.989; глубина неравной пары 0.818 близка к аналитическим 0.8. Сильный свип получил R² 0.128 и отклонён. Unit-контроль вмешательства тоже прошёл: после замены пары одиночной моделью повторный анализ её не находит.

| Файл | Δf, Гц | Глубина | R² пары на проверке | Выигрыш остатка | Итог |
| --- | ---: | ---: | ---: | ---: | --- |
| BOg | 1.20 | 0.998 | 0.476 | 0.761 | не принят |
| Daft Punk | 8.50 | 0.472 | 0.478 | −0.230 | не принят |
| Friend | 5.50 | 0.946 | 0.546 | 0.939 | кандидат |
| GrumU | 4.80 | 0.968 | 0.692 | 0.857 | кандидат |
| Jenry | 1.80 | 0.985 | 0.709 | 0.819 | кандидат |
| LifeL | 8.50 | 0.949 | 0.039 | −0.200 | не принят |
| SpaceR | 1.60 | 0.984 | 0.776 | 0.689 | кандидат |
| techno_1 | 1.30 | 0.996 | 0.245 | 0.803 | не принят |

Вмешательство `beat-interventions.ts` удалило вторую подобранную компоненту у всех четырёх кандидатов. Повторный анализ не принял ни один: 4/4 разделены. Контроль выявил два обязательных условия корректного вмешательства: учёт групповой задержки трёх скользящих средних и возврат int16-шкалы. Замена пары независимой одиночной моделью без них создавала ложную модуляцию и была отклонена.

Узкая модель приняла четырёх кандидатов из восьми; это не общий тест локальной модуляции и не универсальный закон для всех бочек. У water_12 одиночный тон уже почти идеально описывает сигнал: выигрыш пары только 0.089, а прирост R² меньше 0.005, поэтому биение не принято. У water_15 R² пары −13.286 и выигрыш −8.581, поэтому она тоже отклонена. Добавлять биение водным по аналогии с другими нельзя.

`beat-model.ts` и `beat-report.ts` вынесены в проект, `refresh-analysis` получил шестую стадию. Полный комплекс прошёл: 124/124 тестов, backend и web build, Prettier, lint с нулём ошибок. Общий анализ завершил 6/6 стадий. Корневой отчёт содержит все 8 WAV; старый одноимённый каталог перенесён из дерева датасета, чтобы обходчик не считал его отдельным таргетом. Следующая проверка — устойчивость биения на готовых match-сидах и отложенных сигналах.

## 2026-11-22: вмешательство разделяет все четыре кандидата

Добавлен `beat-interventions.ts`: для каждого принятого эталона удаляется только вторая подобранная компонента, после чего `fitDampedBeat` повторно анализирует изменённый WAV. Все четыре исходных кандидата исчезли (4/4): Friend, GrumU, Jenry и SpaceR больше не принимаются. Отчёт сохранён в `datasets/beat-interventions/beat-interventions.json/md`.

Перед этим исправлены две причины ложных вмешательств: результат переведён обратно в int16-шкалу, а в базисе учтена групповая задержка трёх скользящих средних (94.5 отсчёта). Без этого повторная подгонка могла найти пару даже после её удаления. Unit-контроль подтверждает, что на известной паре 50/54 вторая частота исчезает. Это положительный результат Q2 для четырёх эталонов, но Q1–Q5 целиком не закрыты: нужны holdout и проверка на сидах.

## 2026-11-22: пользователь отклоняет C6; все 8 в основном датасете

Пользователь посмотрел волну C6 и отклонил результат: атака осталась размазанной, биения низа нет, различия сводятся к длительности и спектральному балансу. Значения global и энергии полос не предсказали этот исход. `attack-transfer.ts` не подключён к сервису и не будет включён по такому результату. Все десять C6-пар удалены из UI через DELETE API; артефакты эксперимента остались только для анализа.

Точное состояние датасета: `reference-integral` включает все 8 исходных WAV. Сейчас завершены 14/32 match-прогонов: BOg 4, Daft Punk 4, Friend 4 и GrumU 2. Сырые 8 файлов уже использовались для анализа полос и f0, но приоры и стабильность не считаются выведенными по всем 8: они строятся только по готовым match-прогонам. C6 проверялся отдельно на water_12 и не был проверкой на восьми эталонах. Машина имеет два ядра, основной сборщик продолжает работать в два потока.

`refresh-analysis` обновлён: на тот момент 5/5 стадий, 14 прогонов четырёх таргетов, 689 осцилляторов, 842 сопоставленные пары и пять кластеров приоров. Следующий путь — модель затухающих низких компонентов и биения на самой волне, с проверкой на всех 8 исходниках, а не новые варианты переноса атаки.

## 2026-11-22: прямой перенос init отклонён

Проверен вариант C7 без защищённого прогона: высокие компоненты брались прямо из детерминированного dual-window init. На четырёх сидах global остался на уровне guard (90.69–92.94%), атака 0–5 мс восстановилась до −8.79…−9.52 дБ, а высокий хвост не вырос. Но на 5–20 мс высокая полоса оказалась на 8.57–8.96 дБ громче оригинала у seeds 1–3 и на 8.96 дБ у seed 4. У C6 этот участок был близок к оригиналу. Поэтому C7 не опубликован: короткая защищённая доводка нужна была не для сохранения слотов самой по себе, а для подбора огибающих без грубого продолжения атаки.

## 2026-11-22: C6 улучшает атаку, но не закрывает Q4 у guard

Собраны два совместимых датасета `c6-water12-match` и `c6-water12-candidate` с четырьмя одинаковыми match-сидами, исходными и улучшенными WAV и патчами. `character-spread` обработал оба по 4 прогона. У match p90 абсолютной ошибки высокой полосы в атаке 51.28 дБ, у C6 — 3.46 дБ. Это подтверждает назначение переноса на всём наборе.

По f0 p90 изменился с 4.84 до 5.68 цента, по спаду — с 31.37 до 49.38 мс. Но сравнение guard с C6 на тех же сидах показало менее 0.001 цента и 0.00016 мс разницы. Следовательно, перенос атаки сам не меняет f0 и спад; увеличенное отклонение уже принадлежит guard. Нельзя объявить весь кандидат сохранившим характер: допуски и правила для guard ещё нужны. Зато можно отдельно утверждать, что C6 не добавляет новую деградацию этих признаков к уже существующим.

## 2026-11-22: v1.7.0 и C6 на четырёх сидах

Коммит `66b5cc2` (`feat: add character metrics and attack transfer`) отправлен в `origin/master`; аннотированный тег `v1.7.0` указывает на него. Чистый клон прошёл `npm ci` для backend и web, backend build, 118/118 тестов, lint с нулём ошибок, Prettier и web build.

Сохранённые независимые match water_12 на сидах 2–4 позволили проверить C6 без нового спуска. Порядок везде одинаков: сначала защита импульсов, затем перенос атаки в свободные слоты.

| Сид | Guard global | C6 global | C6 high 0–5 мс | C6 high 5–20 мс | C6 high хвост |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 92.93% | 92.95% | −9.25 дБ | +0.97 дБ | +0.67 дБ |
| 2 | 92.15% | 92.17% | −9.44 дБ | +0.58 дБ | +0.58 дБ |
| 3 | 92.93% | 92.95% | −9.44 дБ | +0.58 дБ | +0.32 дБ |
| 4 | 90.68% | 90.70% | −9.23 дБ | +1.29 дБ | +14.84 дБ |

У seed 4 высокий хвост уже был +14.71 дБ у guard, поэтому перенос добавил только 0.13 дБ, а не создал проблему. Его спад на 55 мс короче оригинала требует отдельной проверки характера. По всем сидам атака восстановлена, но Q3 и Q4 не доказаны.

Для полного слухового набора опубликованы ещё три пары `C6 blind w12-seed-2/3/4`; вместе с `C6 blind w12-guard` они покрывают guard и C6 на четырёх сидах. Порядок A/B перемешан, метрики скрыты, ключ дополнен в `/tmp/opencode/c6-blind-key.json`. Теперь Q5 зависит от выбора пользователя.

## 2026-11-22: C6 переносит атаку в свободные слоты

Защита всех флагов на 25 итерациях вернула верх 4–16 кГц до −8.98 дБ на 0–5 мс, но global 24.03% отклонил такой прогон. Перенос высоких по их старым индексам тоже оказался неверен: эти слоты в match уже содержали переставленный низ, и их замена уронила global до 36.46%. Все исходные высокие индексы были заняты; переносить можно только в свободные слоты без сохранения номеров.

`transferHighAttack` теперь делает именно это: выбирает высокие ≥3 кГц, сортирует по startLevel, не трогает активные компоненты и не мутирует входы. Три односэмпловых высоких компонента с ненулевым endLevel исключены, потому что оставляли постоянный тон. Без них высокий хвост отличается от оригинала на +0.52 дБ вместо +11.51 дБ. Hybrid-match получил global 94.9304%, hybrid-guard 92.9486%; атака 0–5 мс −9.25 дБ, 5–20 мс +1.07 дБ у match и +0.97 дБ у guard. Пик остаётся не выше 0.98.

Два теста подтверждают сохранение активного низа, выбор сильных компонентов, запрет переноса импульсного хвоста и отказ без свободных слотов. После выноса функции временный генератор C6 был запущен снова: оба WAV совпали побайтовым `cmp` с уже опубликованными кандидатами. Пары `C6 blind w12-match` и `C6 blind w12-guard` видны через API как completed; ключ `/tmp/opencode/c6-blind-key.json`. Сервис функцию не вызывает до слуха, Q3 и Q4.

## 2026-11-22: спуск удаляет уже найденную атаку

Пилоты `attackBoost=4/8` остановлены по чекпоинтам, потому что они не восстанавливают верх. У boost=4 на итерации 25 полоса 4–16 кГц в 0–5 мс равна −63.51 дБ, global 65.47%; у boost=8 на итерации 125 — −64.62 дБ и 91.81%. Чекпоинты сохранены, основной reference-сборщик не затронут.

Контроль init объяснил причину: тот же автоматический init даёт в этой полосе −7.92 дБ к оригиналу, а финальный match — −61.68 дБ и не содержит активных осцилляторов выше 3 кГц. Следовательно, атака сначала обнаруживается, а затем исчезает во время спуска. Следующий эксперимент использует существующие `frozenParameterIndices` для частот высоких слотов и `preserveOscillatorFlags`, без изменения кода или дефолта. Два прогона по 25 итераций с boost 1 и 8 записывают чекпоинты в `datasets/attack-protect-w12-b1/b8`. Если верх сохранится, следующим изменением будет точечная защита высоких слотов, а не глобальный запрет prune/relocation.

## 2026-11-22: Q4 получает измерители f0 и спада

Добавлен `character-metrics.ts`, а `audio-inspect` печатает f0 тела, его корреляцию, спад до −20 дБ и различия B−A в центах и миллисекундах. F0 ищется нормированной автокорреляцией на 80–200 мс в диапазоне 30–250 Гц. Самый короткий локальный пик выбирается, только если его корреляция отстаёт от лучшей не более чем на 0.02; поэтому чистые 100 Гц не превращаются в 50 Гц. Спад считается от пикового скользящего RMS-окна 20 мс до 10% его уровня с шагом 5 мс и интерполяцией.

Сырые переходы через ноль не подошли: у Friend и LifeL встречались октавные скачки, а у Daft Punk они дали 101.92 Гц вместо 51.39 Гц у автокорреляции. На известной смеси 50 Гц + гармоника 100 Гц + компонент 5 кГц автокорреляция вернула 50.44 Гц при корреляции 0.997. Первая версия спада на непересекающихся 5-мс пробах тоже отвергнута: у 50 Гц соседние пробы чередовались по фазе и не давали двух тихих подряд. Скользящие окна исправили это без подгонки ответа.

Шесть known-answer тестов проходят: постоянная частота и аналитический экспоненциальный спад, удвоение длительности, разница высоты в центах, смесь с гармониками, границы 30/250 Гц и тишина/отсутствие спада. Ревизор поймал октавную ошибку на краях диапазона; расчёт ACF теперь идёт на один lag за границами, а выбор остаётся внутри них. На W12 f0 вариантов отличается не более чем на 2.50 цента, на W15 — на 7.91 цента; спад отличается примерно на 22 мс. Это не закрывает Q4: допуски по четырём сидам и полосовые правила ещё не заданы, улучшенные многосидовые WAV не собраны. Первый разброс готовых match-сидов показал p90 абсолютного сдвига f0 20.22 цента у BOg и 6.07 у Daft Punk; по спаду — 28.25 и 5.16 мс. Значит, допуск нужен по таргету, а не общий. Полосовые выбросы до 41 дБ встречаются у долей энергии ниже 0.1% или на тихом хвосте; без порога значимости они не должны формировать вердикт. Чтобы повторять анализ без временного скрипта, добавлен `character-spread.ts`: он пишет сырые измерения и агрегаты в `character-spread.json/md` и подключён пятой стадией `refresh-analysis`. Первый реальный отчёт обработал 10 прогонов трёх таргетов, включая два доступных сида Friend.

## 2026-11-22: опубликована v1.6.0

Коммит `f19ff59` (`feat(enhance): diagnose bands and protect impulses`) отправлен в `origin/master`; аннотированный тег `v1.6.0` указывает на него. В описании версии зафиксированы WAV-полосы по времени, защита субмиллисекундных импульсов, полные артефакты CLI и датасета, отклонение C4 и незакрытые Q1–Q5.

Чистый клон этого коммита прошёл `npm ci`, backend build, 106/106 тестов, lint с нулём ошибок и Prettier. После отдельного `npm ci --prefix web` прошла и web build с зафиксированным TypeScript 5.8.3. Без этой установки web использовал корневой TypeScript 6.0.3 и споткнулся о deprecated `baseUrl`; это была ошибка команды проверки, а не кода. Клонирование и повторный запуск из тега подтверждены.

Слуховой результат абляций ещё не получен: три пары C5 ждут пользователя. Пилоты attackBoost продолжаются. Работа над измерителями Q4 идёт отдельно от опубликованного тега.

## 2026-11-22: все пути match сохраняют полные артефакты

Проверка CRIT-1 нашла, что прямой `match()` не возвращал suppression-метрики, CLI не сохранял историю и targetInfo, а `build-dataset` терял targetInfo. Теперь `match()` возвращает surrogate и global, CLI атомарно пишет чистый `ArgCreateSynth` в `.params.json` и отдельный `.metadata.json` с обеими метриками, историей, targetInfo и лучшим вектором. `run.json` датасета получил targetInfo от worker.

End-to-end тест на известном тоне 50 Гц прошёл одну итерацию и прочитал WAV, params и metadata; значения в файлах совпали с возвратом `match()`. Отдельный smoke сборщика завершился без ошибок и записал `attackBoost: 4` и полный targetInfo. Это исправляет покрытие контракта артефактов, но не меняет спуск и не закрывает цель 98%.

## 2026-11-22: второй таргет не подтверждает выигрыш integral

В `reference-integral` завершены Daft Punk seeds 1–4, всего готово 8/32 без failed-прогонов. Средний global integral 92.18%, размах 2.17 п.п. Парные дельты против legacy: −0.3365, −0.9477, −1.2229 и +0.5681 п.п.; среднее −0.4847 при SD 0.7936. У BOg среднее +3.4419 при SD 7.0807. Выборки не смешиваем и не усредняем вместе: общего выигрыша модели фазы нет.

`refresh-analysis` прошёл 4/4 стадии на восьми готовых прогонах: извлечены 400 осцилляторов, построены 549 сопоставленные пары и четыре воспроизводимых кластера. Активные незавершённые run.json корректно пропущены. Эти приоры описывают только BOg и Daft Punk и не подключаются к сервису.

## 2026-11-22: абляция находит источник грубого низа

Разбор сохранённых патчей показал, что в слепой хирургии water_12 новые осцилляторы не включались: 37 активных остались 37, `enrichBody` и `addTransientClick` не срабатывали. Грубо проявились существующие компоненты. Режим B продлил три субмиллисекундных импульса до 37.303 мс; самый громкий — 68.37 Гц со `startLevel` около 0.93 после общего масштаба. Соло-рендер этого компонента дал +52.54 дБ RMS на 5–15 мс. Узкий guard в `correctPatch` теперь не продлевает огибающие короче 1 мс, а два теста проверяют защиту импульса и сохранение коррекции у тона 20 мс.

На готовых match-патчах без нового спуска получены две абляции с `refineIterations=0` и `enrichBody=false`. Water_12: текущая хирургия global 71.2167%, полный пропуск режима B 92.9479%, защита импульсов 92.9316%; RMS первых 5 мс — 0.5761, 0.0922 и 0.0926 соответственно, у match 0.0875. Water_15: текущая хирургия 63.5199%, пропуск режима B 72.9144%, защита импульсов 70.7323%. Эти числа не доказывают улучшение: нужны характер и слепой слух. Независимый пересчёт Q3 подтвердил, что guard не повышает текущую оценку закона на W12/W15 и не уменьшает число нарушений; поэтому глобальный рост засчитан только как устранение регрессии. В UI опубликованы пары `C5 blind w12-guard`, `w12-no-mode-b` и `w15-no-mode-b`: текущая хирургия против каждой абляции, порядок A/B перемешан, метрики скрыты. Ключ лежит в `/tmp/opencode/c5-blind-key.json`; все шесть job видны через API как completed. Верх 4–16 кГц в первые 5 мс у water_12 по-прежнему почти отсутствует, поэтому запущены два обычных match-пилота seed 1 с `attackBoost=4` и `8` в `datasets/attack-boost-w12-b4/b8`; C4 не используется.

Для воспроизводимых пилотов `build-dataset.ts` принимает `--attack-boost N` и пишет значение в manifest и run. Дефолт 1 не меняет обычный match. Smoke на одной итерации завершился без ошибок. Ревизия WAV-метрики нашла масштабный баг абсолютного порога: полное удаление очень тихого тона могло дать положительные дБ. Порог заменён на относительный, добавлен known-answer контроль; разные sample rate и неподдерживаемые длины окон теперь отклоняются.

## 2026-11-22: WAV-полосы показывают, что global скрывал баланс

Добавлены `src/waveform-bands.ts` и вывод в `audio-inspect`: семь полос измеряются отдельно в атаке 0–30 мс, раннем теле 30–80 мс, теле 80–200 мс и хвосте 200–450 мс. Четыре теста с известным ответом проверяют −6.02 дБ при половинном уровне, локальное удаление атаки, нулевую разницу одинакового WAV и отсутствие бесконечностей на тишине. Метрика читает волну и не зависит от эквивалентного разбиения осцилляторов.

Чистый match восстановлен из `matchSynthConfig`, потому что `c4-w12-worker.wav` оказался копией C4. Полосовой разбор всего WAV показал у water_12 в полосе 160–300 Гц: match +14.69 дБ к оригиналу, хирургия +12.62 дБ, C4 +19.82 дБ. В полосе 300–1000 Гц: match −6.17 дБ, хирургия −10.53 дБ, C4 −5.16 дБ. У water_15 хирургия ослабила 30–60 Гц на 4.75 дБ, 300–1000 Гц на 11.09 дБ и 1–4 кГц на 10.76 дБ; C4 вернул часть низа и середины, но оставил 1–4 кГц на −11.21 дБ. Рост global до 94.96% и 84.38% не описывает эти дефекты.

По восьми исходным эталонам отношение энергии выше 300 Гц к энергии ниже 300 Гц меняется широко: в атаке от −26.21 до −7.52 дБ, в теле от −46.28 до −14.73 дБ. Оба водных исходника попадают в эти диапазоны. Поэтому спектральный баланс пока служит диагностикой и проверкой характера, но не самостоятельным законом: тянуть бочку к среднему спектру нельзя. Для следующего вмешательства нужны более точная атака и структурный признак низа, проверенные вмешательством.

## 2026-11-22: слуховой пилот отклоняет C4

Пользователь прослушал слепые пары. W12 A (хирургия) показался немного лучше, но новые осцилляторы подмешаны грубо: звук рассыпается, низ плотнее, атака не чувствуется. W12 B (C4) ближе к обычному match. W15 A (хирургия) показался похожим на match, W15 B (C4) заметно изменён, но баланс середины и низа плохой: при длинном низком хвосте бочка звучит как удар по пластиковой коробке. Побайтовое сравнение подтвердило, что оба A — хирургия, а не чистый match. Это отрицательный результат для принятия C4 и одновременно показывает дефекты самой хирургии.

C4 остаётся выключенным и не считается улучшением. Водную очередь `water-c4-integral` остановили после 4/6 завершённых match-прогонов, потому что продолжать отклонённый путь не нужно; чекпоинты сохранены. Основной сборщик `reference-integral` не затронут. Следующий путь должен чинить атаку, баланс и грубое добавление компонентов, а не максимизировать близость к исходному WAV.

## 2026-11-22: контроль `lowEndNotSingle` на эквивалентном разбиении

Добавлен тест `equivalent redundant split keeps WAV but changes low-band candidate`. Один компонент 50 Гц и два идентичных компонента с половинными уровнями дают побитово одинаковый WAV на `integral`. При этом `lowBandTop1Share` меняется с 1 до 0.5, а effective count — с 1 до 2. Контроль подтверждает, что метрика зависит от разложения, а не только от звука. Она остаётся кандидатом и не управляет сервисом. Проверять низ нужно на ансамбле допустимых разложений или по самой волне.

## 2026-11-22: публикация C4 и первые четыре сида BOg на integral

**Версия.** Коммит `8d1ed93` (`feat(enhance): add anchored C4 refinement`) опубликован в `origin/master`; аннотированный тег `v1.5.0` указывает на него. C4 остаётся выключенной по умолчанию и не считается доказанным улучшением. Чистый клон тега прошёл `npm ci`, backend build, 97/97 тестов, lint без ошибок и web build.

**BOg на четырёх сидах.** После завершения BOg seeds 1–4 в `reference-integral` запущен `refresh-analysis`: все четыре стадии прошли. Средний global 75.53%, размах 7.22 п.п. По 274 сопоставленным парам осцилляторов заметно различаются огибающие и фазы; ручную карту анкеров нельзя считать переученной на `integral`. Средний global legacy на тех же сидах — 72.09%. Парные дельты integral−legacy: +14.0153, +0.2861, +0.4891, −1.0229 п.п.; среднее +3.4419 п.п. при стандартном разбросе 7.0807 п.п. Это не доказывает общий выигрыш: нужна остальная выборка.

**Следующие прогоны.** Для Q5 нельзя менять только сид greedy-C4. Запущены независимые match water_12/15 на сидах 2–4 (200 итераций, 50 осцилляторов, `integral`) с чекпоинтами в `datasets/water-c4-integral/`. Это отдельная выборка для проверки доводки, не вход в закон эталонов. Слепые пилотные пары на seed 1 опубликованы в UI; окончательное решение всё ещё требует пользователя.

## 2026-11-22: C4 стартует с улучшенного патча и держит анкеры

**Что изменилось.** Старая доводка строила новый init по улучшенному WAV и могла смыть добавленную структуру. Новая необязательная C4 стартует с улучшенного патча, но подгоняет его к исходному WAV. Она замораживает `anchored`, `unknown` и отсутствующие вердикты, сохраняет флаги on/off, а simulated annealing, пинки, рестарты, relocation и prune отключает. `refineIterations=0` остаётся дефолтом. Потолок пика после C4 не меняет `startLevel`, если этот параметр закреплён или неизвестен.

**Проверки кода.** Рабочий поток принимает полный конфиг CD и использует одну модель фазы для оптимизации и WAV. Исправлены `Buffer.byteOffset`/`byteLength` при чтении и записи WAV; worker завершается после `done`/`error`, поэтому тест не виснет. Смещения десяти параметров теперь задаёт `src/vector-param-offsets.ts`, оба конвертера и оптимизатор используют одну таблицу. Два внешних golden против `v1.4.0` совпали по SHA-256: обычный прогон — `cf20232dede75c84c82cafdf3eb1766eb673eeaf271940dedebeaf4d5557973a`, принудительные пинки и рестарты — `cfd4d09b35826f19f71083c6518b557f5045e51b05efe4b285ed8084743fa89f`. Оба встроены в тесты вместе с round-trip всех смещений. Service-тест прогнал enhance-job с одной итерацией match и одной C4, дождался `completed` и проверил оба WAV, оба патча, запись аудита и неизменность анкеров.

**Пилотные A/B.** Оба прогона используют `integral`, 50 осцилляторов, 200 итераций основного match и 20 итераций C4. В обоих C4 сохранились все 100 анкеров.

| таргет | хирургия global | C4 global | C4 J | пик | время C4 |
| --- | ---: | ---: | ---: | ---: | ---: |
| water_12 | 71.2167% | 94.9599% | 94.2021% | 0.9315 | 9.8 мин |
| water_15 | 63.5199% | 84.3770% | 89.9401% | 0.9800 | 7.0 мин |

Высокий global здесь означает только близость к несовершенному оригиналу. Полосы дают смешанный результат. Water_12 после C4 усилил 160–300 Гц относительно оригинала с +12.62 до +19.82 дБ; провалы 300–1000 Гц и 1–4 кГц уменьшились с −10.53/−5.32 до −5.16/−1.91 дБ. Water_15 вернул низ: 30–60 Гц −4.75 → −1.40 дБ, 300–1000 Гц −11.09 → −3.98 дБ, но 1–4 кГц остались около −11 дБ. Доля сильнейшего компонента низа не улучшилась: water_12 0.99984 → 0.99995, water_15 0.66249 → 0.67437. Закон это не подтверждает.

**Слух.** В UI опубликованы пилотные слепые пары `C4 blind W12 — A/B` и `C4 blind W15 — A/B`; метрики в них скрыты, порядок вариантов перемешан. Это только seed 1, поэтому Q5 не закрыт. Смена сида самой greedy-доводки не создаёт независимый пример: нужны отдельные match-прогоны на сидах 1–4. До слухового вердикта и такой проверки C4 остаётся выключенным по умолчанию.

## 2026-11-21: исправление фазы осциллятора (T21)

**Находка.** Осциллятор считал фазу как `x · f(x) · 2π`, поэтому звучащая частота равнялась производной `d(x·f)/dx`, а не огибающей `f(x)`. На одиночном осцилляторе со свипом 100 → 50 Гц за 0.1 с замер по периодам дал:

| t, мс | звучит, Гц | номинал f(t), Гц |
|---|---|---|
| 30 | 46.0 | 53.6 |
| 50 | 47.9 | 50.9 |
| 80 | 49.4 | 50.2 |
| 120 | 50.0 | 50.0 |

Звук не совпадал с параметрами, поэтому статистики свипов описывали параметры, а не то, что слышно.

**Решение.** Добавил модель `integral`: фаза — интеграл частоты, трапеции на сетке 1/44100 с линейной интерполяцией. Старую модель оставил как `legacy` по умолчанию: пресеты и прошлые прогоны не меняются. Выбор модели идёт через `createSynth`, `createOscillatorGroup`, кэш волн оптимизатора, конфиг спуска, протокол рабочего потока и генерацию WAV. Матч и рендер всегда используют одну модель.

**Проверки.**
- Легаси побитово прежний: три хэша (синтетический патч, BOg seed-1, водный 12) совпали до и после правки, хэш синтетического патча зашит в тест.
- Ошибка фазы против мелкого интеграла Симпсона меньше 0.006° за 0.5 с.
- При постоянной частоте модели дают одинаковый сигнал (0 LSB).
- WAV рабочего потока равен рендеру итогового патча той же моделью (0 LSB) для обеих моделей.
- `npm test`: 62 теста, 0 падений. Сборка и линтер без ошибок.

**API и деплой.** `phaseModel=legacy|integral` принят в эндпоинтах джобов и проведён через сервис, движок, доводку и рендеры. Контейнер перезапущен. Смоук: джоб `db7ebe26` с `phaseModel=integral` завершился, модель сохранена в `params`, global 42.74%. A/B на BOg 200 итераций идёт: на 100/75 итерациях legacy J=60.27%, integral J=57.19%. После A/B цепочка запускает датасет `reference-integral`.

Коммит `8aa08d5`. A/B на BOg (200 итераций, сид 1, обе модели) считается в фоне, результаты будут записаны ниже.

**Раннер.** `build-dataset.ts` получил `--phase legacy|integral` (дефолт legacy), модель пишется в `manifest.json` вместе с `codeRevision`. Смоук: 2 итерации, сид 1, BOg — манифест содержит `phaseModel: integral` и ревизию `8aa08d5`.

**Дальше.** Датасет для закона собираю заново на `integral` в `datasets/reference-integral/` (8 таргетов × 4 сида × 300 итераций, чекпоинты). Старый `reference-4` остаётся архивом на legacy.

**API.** Джобы матчинга и улучшения принимают `phaseModel=legacy|integral` в query. Матч, замеры движка, доводка, ограничение пика и финальные рендеры используют одну модель, выбор хранится в параметрах job'а. Без параметра — legacy. 62 теста зелёные. Смоук на живом API: джоб `db7ebe26` с `phaseModel=integral` завершился, global 42.74%, модель сохранена в параметрах.

**A/B по фазе.** Первый запуск убит внешним событием на 100/75 итерациях, результаты не сохранились. Перезапустил двумя независимыми процессами (`ab-one.ts legacy|integral`, 200 итераций, сид 1), каждый пишет свой `ab-<model>.json` с J, global и патчем. Цепочка датасета ждёт оба файла результатов, а не pid, и падает с ошибкой при FAILED в логе.

**Эталонный генератор.** `src/dataset/ground-truth.ts` рендерит компоненты с известными частотами и спадами прямым интегрированием фазы, независимо от синтезатора. Тесты: согласие с `integral`-синтезом на постоянном тоне в пределах 1 LSB, восстановление частоты по переходам через ноль, экспоненциальная траектория свипа, расхождение legacy/integral на свипе. Любая мера низа теперь обязана сначала пройти контроли на этом генераторе. 66 тестов зелёные.
- Enhance на integral тоже проверен end-to-end: джоб `4be9b9dc` завершён, phaseModel=integral, match global 42.74%, enhance global 41.51%, 56 правок, ошибок нет.

**API.** Джобы матча и улучшения принимают `phaseModel=legacy|integral` (коммит `ebdeb96`): модель идёт в worker, в замеры движка, в доводку и в рендеры, сохраняется в `params`. Без параметра всё по-прежнему legacy. 62 теста, сборка чистая.

**Тег v1.3.0.** Содержит модель фазы, раннер с `--phase`, журнал, инструкцию и описание версий.

**Батч на старой модели остановлен.** Прогоны techno_1 дошли до сидов 3–4, GrumU и LifeL не начинались. Чекпоинты сохранены в `datasets/reference-4/`, так что датасет можно досчитать на любой модели. Причина остановки: продолжать сбор на модели с неверной фазой не имеет смысла, а машина слабая (2 CPU).

## 2026-11-21: разбор ошибок измерений

- Индекс модуляции низа 1–8 Гц отозван: одиночный затухающий синус без биения даёт 0.35, а свипы сдвигают индекс на −0.2…+0.3 при той же огибающей. Он смешивает остаток спада и переходные процессы свипа.
- Все выводы на нём (общая нижняя граница 0.05, «в водном 12 нет биения», устойчивость глубины) отозваны в реестре.
- Неоднозначность разложений: одна волна даёт много наборов параметров. Утверждения о скрытых компонентах принимаем только если они держатся на всех допустимых разложениях.
- Зафиксированы проверенные факты: свипы в сырых бочках достигают килогерц в первые миллисекунды; у водного 15 тело после удара растёт с 46 до 63 Гц; у эталонов низ устроен из 14–22 компонентов в 35–200 Гц.

## 2026-11-21: версии улучшения

- v1.2.1: защита громкости меряет пик по выходу синтезатора бисекцией; старая формула делила на насыщенный пик и оставляла клиппинг.
- v1.2.2: перенос множителей тела по архетипу выключен в сервисе (`enrichBody: false`), потому что закон за ним не доказан.
- Измерено по полосам: доводка (refine) стирает 5–11 дБ низ-середины, которое прописал движок. Доводка выключена по умолчанию; переписывание по контракту C4 — отдельный кандидат T18.

## 2026-11-21: генератор эталонов и устойчивость прогонов

- `src/dataset/ground-truth.ts`: сигнал с известной траекторией частоты и спадом, независимый интеграл фазы. Тесты: совпадение с integral-синтезом ≤ 1 LSB на постоянном тоне, частота по переходам через ноль, экспоненциальный свип, различие моделей на свипе. Всего 66 тестов зелёных.
- API `phaseModel` проверен на живом джобе: завершён, модель сохранена в параметрах, global 42.74%.
- Первый A/B-процесс умер без результатов. Перезапустил двумя независимыми процессами (legacy и integral), каждый пишет свой JSON. Цепочка датасета теперь ждёт файлы результатов, а не pid, и падает с ошибкой, если прогон упал. Убран зависший `run-mangle-eval`.

## 2026-11-21: API модели фазы задеплоен и проверен

- Джобы `/api/match/job` и `/api/enhance/job` принимают `phaseModel=legacy|integral`; параметр сохраняется в `params`. Проведён через match, движок (громкость и пик), доводку, ограничение пика и финальные рендеры. По умолчанию legacy.
- Контейнер обновлён (`docker cp dist` + restart). Smoke match: `phaseModel: integral`, maxIterations=2, завершён, global 42.74%. Smoke enhance на той же модели запущен.
- Добавлен независимый генератор эталонов `src/dataset/ground-truth.ts` + 4 теста (всего 66): совпадение с integral-синтезом на постоянном тоне ≤ 1 LSB, частота по переходам через ноль, экспоненциальный свип, различие моделей на свипе.
- A/B BOg (200 итераций, сид 1) перезапущен двумя независимыми процессами, каждый пишет `ab-<model>.json`; цепочка датасета ждёт оба файла и падает при FAILED в логе.

## 2026-11-21: ревизия оптимизатора и устойчивость фазы

- Независимый ревизор проверил контракты: сигнатуры, детерминизм, onProgress и единая модель во всех оценках и финальном WAV — нарушений нет.
- По его замечанию ограничил таблицу фазы десятью секундами: дальше интеграл добирается Симпсоном с фиксированным числом шагов, а NaN и Infinity возвращают 0. Добавлены тесты границ и непрерывности через границу таблицы; всего 70 тестов, легаси-хэши прежние.
- `phaseModel` валидируется общим парсером; неверное значение даёт HTTP 400 вместо молчаливого legacy. Коммит d885a62.

## 2026-11-21: API модели фазы проверен на живых джобах

- Match job с `phaseModel=integral`: завершён, global 42.74%, модель сохранена в params.
- Enhance job с `phaseModel=integral`: завершён, 56 правок, match global 42.74%, enhance global 39.68%, ошибок нет.
- 70 тестов зелёные после исправлений по ревизору (границы таблицы фазы, HTTP 400 на неверный phaseModel).

## 2026-11-21: воспроизводимость проверена на чистом клоне

- `git clone` в пустой каталог, `npm ci`, `npm test` (70/70), `npm run build` — всё проходит. Node на хосте v18.19.1, в Docker зафиксирован 20.20.2; предупреждения EBADENGINE не мешают.
- A/B по фазе идёт: legacy 125/200 (J=60.71%), integral 100/200 (J=64.24%). После него цепочка соберёт `datasets/reference-integral`.

## 2026-11-21: чистый клон проверен, v1.3.1

- `git clone` в пустой каталог → `npm ci` → `npm test` (70/70) → `npm run build` проходит. На хосте Node v18.19.1, в Docker зафиксирован 20.20.2-alpine; предупреждения EBADENGINE на 18-й не мешают тестам и сборке.
- Тег v1.3.1: API `phaseModel`, HTTP 400 на неверное значение, ограничение таблицы фазы, генератор эталонов `ground-truth.ts` с тестами.

## 2026-11-21: проверка чистого клона

- `git clone` в пустой каталог, `npm ci`, `npm test` (70/70), `npm run build` — всё проходит. Значит, работу можно продолжить на личной машине с любого тега.
- Джобы через API с `phaseModel=integral` завершаются; неверное значение параметра даёт HTTP 400.
- A/B на BOg идёт: legacy 150/200 (J=65.58%), integral 100/200 (J=64.24%). Датасет `reference-integral` стартует цепочкой после A/B.

## 2026-11-21: чистый клон и API модели фазы

- Проверка воспроизводимости: `git clone` в пустой каталог → `npm ci` → `npm test` (70/70) → `npm run build` проходит полностью.
- API: `phaseModel=integral` принимается и сохраняется в параметрах джобы; джоб с 2 итерациями завершён. Неверное значение даёт HTTP 400.
- Контейнер обновлён до последнего кода.
- A/B на BOg 200 итераций идёт: legacy 150/200 (J=65.58%), integral 100/200 (J=64.24%). Цепочка датасета `reference-integral` ждёт его завершения.

## 2026-11-21: закон проверяется на отложенных таргетах

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. Это заменяет разведочные скрипты из /tmp.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6, energyHierarchy 4/6, bodyClusters 1/6 (Г2 отвергнуто).
- 76 тестов зелёные. Чистый клон проверен.

## 2026-11-21: закон проверяется leave-one-out

- `src/dataset/check-laws.ts` считает метрики прогонов и проверяет правила с порогами, построенными без проверяемого таргета. Отчёты law-check.json/md в каталоге датасета.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6, energyHierarchy 4/6, bodyClusters 1/6 (Г2 отвергнуто).
- 76 тестов, сборка чистая. Инструмент готов к датасету integral.

## 2026-11-21: A/B по модели фазы, промежуточно

- Legacy закончил 200 итераций за 90.5 мин: J=66.89%, global=62.91%.
- Integral на 150-й итерации: J=72.85% — выше, чем у legacy на всех 200. По скорости integral медленнее: на тех же итерациях он дороже по времени. Окончательные global и время запишу после его завершения.
- Вывод о качестве делать по global на одинаковом бюджете и по нескольким сидам; одиночный прогон — только первый сигнал.

## 2026-11-21: закон проверяется на отложенных таргетах

- `src/dataset/check-laws.ts` + `law-metrics.ts`: метрики по прогонам, пороги leave-one-out, отчёт law-report.json/md. Это заменяет разведочные скрипты из /tmp.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6 (Daft Punk чуть выше порога), energyHierarchy 4/6 (SpaceR и techno_1 на границе), bodyClusters 1/6 — правило Г2 не подтвердилось и снимается.
- 76 тестов зелёные. Тег v1.3.1 запушен с описанием версии.

## 2026-11-21: закон проверяется на отложенных таргетах

- `src/dataset/check-laws.ts` + `law-metrics.ts`: метрики по прогонам, пороги leave-one-out, отчёт law-report.json/md. Это заменяет разведочные скрипты из /tmp.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6 (Daft Punk чуть выше порога), energyHierarchy 4/6 (SpaceR и techno_1 на границе), bodyClusters 1/6 — правило Г2 не подтвердилось и снимается.
- 76 тестов зелёные. A/B: legacy закончил 200 итераций J=66.89% (global 62.91%), integral на 175-й итерации J=74.86%.

## 2026-11-21: закон проверяется на отложенных таргетах

- `src/dataset/check-laws.ts` + `law-metrics.ts`: метрики по прогонам, пороги leave-one-out, отчёт law-report.json/md. Это заменяет разведочные скрипты из /tmp.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6 (Daft Punk чуть выше порога), energyHierarchy 4/6 (SpaceR и techno_1 на границе), bodyClusters 1/6 — правило Г2 не подтвердилось и снимается.
- 76 тестов зелёные. A/B: legacy закончил 200 итераций J=66.89% (global 62.91%), integral на 175-й итерации J=74.86%.

## 2026-11-21: закон проверяется leave-one-out, A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свип тела и верха держатся у всех отложенных таргетов, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов.
- A/B BOg (200 итераций, сид 1): legacy закончил — J=66.89%, global=62.91%, 90.5 мин. Integral на 150-й итерации J=72.85%, на 175-й J=74.86% — выше legacy при том же бюджете. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: закон проверяется на отложенных таргетах

- `src/dataset/check-laws.ts` + `law-metrics.ts`: метрики по прогонам, пороги leave-one-out, отчёт law-report.json/md. Это заменяет разведочные скрипты из /tmp.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6 (Daft Punk чуть выше порога), energyHierarchy 4/6 (SpaceR и techno_1 на границе), bodyClusters 1/6 — правило Г2 не подтвердилось и снимается.
- 76 тестов зелёные. Тег v1.3.1 запушен с описанием версии.

## 2026-11-21: A/B по фазе — integral заметно сильнее на BOg

- Legacy, 200 итераций, 90.5 мин: J=66.89%, global=62.91%.
- Integral на 175-й итерации: J=74.86% — выше legacy на всех 200 итерациях. Жду его global и время.
- Инструмент `check-laws.ts` в репозитории: закон проверяется leave-one-out, а не на той же выборке. Это закрывает инфраструктурную часть T16; сами пороги будут пересчитаны на датасете integral.

## 2026-11-21: проверка закона и промежуточный A/B

- `src/dataset/check-laws.ts`: leave-one-out по таргетам, отчёты law-report.json/md. На reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6, energyHierarchy 4/6, bodyClusters 1/6 (Г2 отвергнуто). 76 тестов зелёные.
- A/B BOg (200 итераций, сид 1): legacy закончил J=66.89%, global=62.91%, 90.5 мин. Integral на 175-й итерации J=74.86% — выше legacy на всех 200 итерациях. Исправленная фаза помогает подгонке на этом эталоне; окончательный вывод — после global integral и повторов на других сидах.

## 2026-11-21: закон проверяется leave-one-out, A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свип тела и верха держатся у всех отложенных таргетов, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов.
- A/B BOg (200 итераций, сид 1): legacy закончил — J=66.89%, global=62.91%, 90.5 мин. Integral на 150-й итерации J=72.85%, на 175-й J=74.86% — выше legacy при том же бюджете. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: закон проверяется leave-one-out, A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свип тела и верха держатся у всех отложенных таргетов, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов.
- A/B BOg (200 итераций, сид 1): legacy закончил — J=66.89%, global=62.91%, 90.5 мин. Integral на 150-й итерации J=72.85%, на 175-й J=74.86% — выше legacy при том же бюджете. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: закон проверяется leave-one-out, A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свип тела и верха держатся у всех отложенных таргетов, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов.
- A/B BOg (200 итераций, сид 1): legacy закончил — J=66.89%, global=62.91%, 90.5 мин. Integral на 150-й итерации J=72.85%, на 175-й J=74.86% — выше legacy при том же бюджете. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: закон проверяется leave-one-out, A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свип тела и верха держатся у всех отложенных таргетов, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов.
- A/B BOg (200 итераций, сид 1): legacy закончил — J=66.89%, global=62.91%, 90.5 мин. Integral на 150-й итерации J=72.85%, на 175-й J=74.86% — выше legacy при том же бюджете. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: закон проверяется leave-one-out, A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свип тела и верха держатся у всех отложенных таргетов, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов.
- A/B BOg (200 итераций, сид 1): legacy закончил — J=66.89%, global=62.91%, 90.5 мин. Integral на 150-й итерации J=72.85%, на 175-й J=74.86% — выше legacy при том же бюджете. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: проверка закона leave-one-out и A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свипы тела и верха держатся на всех отложенных таргетах, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов зелёные.
- A/B BOg (200 итераций, сид 1): legacy закончил J=66.89%, global=62.91%, 90.5 мин. Integral на 175-й итерации J=74.86% — выше legacy при меньшем числе итераций. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: закон проверяется leave-one-out, A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свип тела и верха держатся у всех отложенных таргетов, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов.
- A/B BOg (200 итераций, сид 1): legacy закончил — J=66.89%, global=62.91%, 90.5 мин. Integral на 150-й итерации J=72.85%, на 175-й J=74.86% — выше legacy при том же бюджете. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: A/B по фазе — integral сильнее на BOg

- Legacy, 200 итераций, сид 1: J=66.89%, global=62.91%, 90.5 мин.
- Integral на 175-й итерации: J=74.86% — выше legacy на всех 200 итерациях. Жду его global и время.
- `src/dataset/check-laws.ts` в репозитории: проверка закона leave-one-out. На reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6, energyHierarchy 4/6, bodyClusters 1/6 (Г2 отвергнуто).

## 2026-11-21: закон проверяется на отложенных таргетах

- Добавлен `src/dataset/check-laws.ts`: метрики по прогонам, пороги leave-one-out, отчёт law-report.json/md. Это заменяет разведочные скрипты из /tmp.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6, energyHierarchy 4/6, bodyClusters 1/6 (Г2 отвергнуто).
- 76 тестов зелёные. A/B по фазе: legacy 200 итераций J=66.89% (global 62.91%), integral на 175-й J=74.86% — исправленная модель подгоняет лучше.

## 2026-11-21: закон проверяется на отложенных таргетах

- `src/dataset/check-laws.ts` + `law-metrics.ts`: метрики по прогонам, пороги leave-one-out, отчёт law-report.json/md. Это заменяет разведочные скрипты из /tmp.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6 (Daft Punk чуть выше порога), energyHierarchy 4/6 (SpaceR и techno_1 на границе), bodyClusters 1/6 — правило Г2 не подтвердилось и снимается.
- 76 тестов зелёные. A/B: legacy закончил 200 итераций J=66.89% (global 62.91%), integral на 175-й итерации J=74.86%.

## 2026-11-21: закон проверяется на отложенных таргетах

- `src/dataset/check-laws.ts` + `law-metrics.ts`: метрики по прогонам, пороги leave-one-out, отчёт law-report.json/md. Это заменяет разведочные скрипты из /tmp.
- Результат на reference-4: bodySweepDown 6/6, upperSweepFlat 6/6, nonHarmonic 5/6 (Daft Punk чуть выше порога), energyHierarchy 4/6 (SpaceR и techno_1 на границе), bodyClusters 1/6 — правило Г2 не подтвердилось и снимается.
- 76 тестов зелёные. Тег v1.3.1 запушен с описанием версии.

## 2026-11-21: закон проверяется leave-one-out, A/B по фазе

- Добавлен `src/dataset/check-laws.ts`: метрики прогонов, медианы по сидам, пороги leave-one-out, отчёт law-check.json/md. На reference-4: свип тела и верха держатся у всех отложенных таргетов, негармоничность — 5/6, иерархия энергии — 4/6, правило под-кластеров Г2 отвергнуто. 76 тестов.
- A/B BOg (200 итераций, сид 1): legacy закончил — J=66.89%, global=62.91%, 90.5 мин. Integral на 150-й итерации J=72.85%, на 175-й J=74.86% — выше legacy при том же бюджете. Это первый количественный аргумент за исправленную фазу.

## 2026-11-21: A/B по фазе завершён, запущены демо на integral

| Модель | J | Global | Время |
|---|---|---|---|
| legacy | 66.89% | 62.91% | 90.5 мин |
| integral | 75.40% | 71.45% | 119.6 мин |

BOg, 200 итераций, сид 1. Integral даёт +8.5 п.п. по обеим метрикам примерно за +30% времени. Это один таргет и один сид: вывод о семействе делается по нескольким сидам. Датасет `reference-integral` собирается одним процессом (8 таргетов × 4 сида × 300 итераций) и проверит результат на всех эталонах. Дублирующую цепочку сборки и лишний старый A/B-процесс остановили.

Сначала запустили enhance-джобы water_12 `c7da5709` и water_15 `f6794189`, затем пару water_12 `2e7e44d5` и water_15 `92127f0e` (200 итераций, integral, без доводки, сила 1). `check-laws.ts` проверяет закон leave-one-out; Г2 отвергнуто.

## 2026-11-21: первое вмешательство по закону

**Вмешательство по правилу «тело свипует вниз» (6/6 на отложенных эталонах).** У water_15 четыре партиала тела свипуют вверх. Сделана пара для прослушивания, рендер на legacy (модель, на которой подгонялся патч):
- `/sweep-water15-A-original.wav` — исходный match, suppression к оригиналу 93.23%.
- `/sweep-water15-B-flipped.wav` — восходящие свипы тела перевёрнуты с сохранением размаха, suppression 37.17% (это цена изменения, а не оценка качества).
Файлы отдаются статикой сервера. Решение о том, является ли это улучшением, — за прослушиванием пользователя.

Важно: патч, подогнанный на legacy, при рендере на integral даёт suppression 33.5% вместо 93.2%. Старые параметры на новой модели звучат иначе, поэтому датасет пересобирается, а не переносится.

## 2026-11-21: кандидат в закон — структура низа

Добавил две метрики по sustain-компонентам 35–200 Гц: долю энергии сильнейшего (`lowBandTop1Share`) и эффективное число компонентов (`lowBandEffectiveCount`, экспонента энтропии долей). Энергию оцениваю как квадрат стартового уровня, умноженный на время спада до −20 дБ, как в прежней метрике `top3Share`.

`check-laws.ts` на шести готовых таргетах `reference-4` дал:

| Правило | Прошло отложенных |
| --- | --- |
| bodySweepDown | 6/6 |
| upperSweepFlat | 6/6 |
| nonHarmonic | 5/6 |
| energyHierarchy | 4/6 |
| lowEndNotSingle | 5/6 |
| bodyClusters | 1/6 |

Кандидат `lowEndNotSingle` не прошёл Friend: его доля 0.543 превысила порог, посчитанный без Friend. Это не универсальный закон. Проверка старых legacy match-патчей с исходными WAV дала water_12 `top1=0.9986`, effective count 1.011, water_15 `top1=0.5284`, effective count 4.349. У медиан шести эталонов `top1` лежит в диапазоне 0.261–0.543. Поэтому water_12 теперь имеет измеримого кандидата в дефект низа, но число ещё не говорит, что слушатель услышит улучшение после его изменения.

Метрика не доказана вмешательством и зависит от разложения: оптимизатор может разделить один компонент на два и изменить энтропию без нужного тембрального эффекта. Следующая проверка — сигналы с известным числом компонентов, ансамбль сидов и слепое прослушивание. Автоматическую коррекцию по этому правилу не включал.

Заодно исправил индексацию результатов в `evaluateHoldoutRules`: прежде `clusters` указывал бы на новый результат `lowEndNotSingle`, а не на `bodyClusters`. Каждое правило теперь проверяет свой хелпер, а координатор обращается к результатам по имени. Оба CLI вызывают общий `medianLawMetrics`: при чётном числе сидов он усредняет два средних значения, поэтому отчёт пересчитан и диапазоны выше относятся к единой медиане. Тест leave-one-out теперь входит в `npm test`; всего 83 теста, сборка, ESLint без ошибок и Prettier проходят.

Во время проверки нашёл два сборщика `reference-integral`, запущенные разными цепочками. Остановил более позднюю цепочку `/tmp/opencode/integral-dataset-chain.sh` и её сборщик; оставил `/tmp/opencode/dataset-integral-chain.sh`. В worker-логах за период совместной работы встречаются повторные строки. Оба прогона использовали одинаковые код, модель и сиды, а чекпоинты пишутся атомарно; дальше файлы пишет только один процесс.
