# Automatic late-onset discovery для native structural atoms

## Зачем

Real BOg replay показал, что текущий native joint-K solver воспроизводит
сильное семейство поздних атомов: четыре сида улучшились в среднем на
7.354279 п.п. global, residual RMS снизился на 29.542340%. Но replay получил
slots и формы из сохранённого oracle report. Следующий эксперимент проверит,
может ли proposer сам найти такие формы по остатку.

Automatic beam до этого почти повторял width 1. Он менял onset только на
0, 3 и 11 отсчётов от начала окна, а четыре retained ветки часто описывали
один slot и близкие shapes. Поэтому новый эксперимент расширяет словарь и
диапазон onset, а не увеличивает глубину, W или бюджет локальной доводки.

## Зафиксированный real-вход

- Используем четыре исходных pre-delay BOg match из `reference-integral`,
  сиды 1–4. Нельзя подставлять уже улучшенные BOg400 patches.
- `injectedCandidates` пуст. Proposer получает только canonical parent и
  target, как в обычном automatic runner.
- Ищем K1 и K2 на одной глубине. K2 проверяет both-delayed и смешанные
  delayed+zero пары. Коэффициенты каждого exact candidate решает текущий
  native joint-K solver.
- `maxDepth=1`, `maxGroupSize=2`, `maxInner=12`, `maxBacktracks=16`.
- Основная ветвь получает `beamWidth=4`, control — width 1. На одной глубине
  они могут совпасть; это не считается самостоятельным преимуществом beam.
- W равен 20000000000 на сид на ветвь. После чтения результата бюджет не
  увеличиваем.
- Каждая ветвь оценивает не более 38 exact native proposals на сид, включая
  paired-zero controls. K1 получает не более 6 calls, K2 — не более 32:
  восемь delayed и восемь paired zero на каждый из двух K2 slot sets.
  Предел относится к evaluator calls, а не к числу дешёвых coarse-проб.

## Поиск onset и словарь

Словарь строим по остатку на окнах 20 мс, 100 мс и всём сигнале. Он включает
одиночные sustain-формы и низкие sweep-формы из общего pursuit dictionary,
20 Гц–16 кГц. Нельзя ограничить automatic discovery тремя старыми variants:
BOg400 использовал длительности до 0.45 с, sweep ratio и огибающие, которых
в них нет.

Для каждой выбранной формы сначала сканируем onset с шагом 44 отсчёта, около
1 мс, до min(400 мс, конца полезной зоны). Затем уточняем окрестность лучшего
ненулевого coarse-onset с точностью до одного отсчёта. Delay 0 остаётся
обязательным paired control. Синтезатор ограничивает onset 0.5 с, поэтому
более поздние формы отклоняются до evaluator.

После onset scan stationary-форма заново перебирает свой window envelope bank
уже на найденном delayed onset. Затем proposer уточняет базовую частоту пятью
шагами с сохранением sweep ratio и проверяет соседние onset ±1/2/4 отсчёта.
Paired zero строится заново из финальной формы. Это нужно потому, что ranking
при delay 0 может выбрать слишком длинную огибающую, а FFT-интерполяция —
частоту, которая не даёт 98% даже при правильном onset. Все дополнительные
basis/fits входят в тот же ledger и estimate.

До exact shortlist можно ранжировать по continuous raw RSS, но сохранённый
результат выбирает только canonical quantized global/J. Старые fitted levels
и фазы из oracle не переносятся.

## Учёт работы

Expansion ledger измеряет residual, окна/FFT, словарь, slot ranking, каждый
basis render или shift, dot/fit, coarse и refined onset-пробы, shortlist и
создание proposals. `estimateExpansion` обязан заранее дать conservative
верхний предел. Нельзя вызывать старый onset oracle и выносить его анализ за
W: это дало бы automatic-ветке скрытый бюджет.

Native evaluator продолжает отдельно учитывать basis, solver, canonical
render/assert и метрики. Dense-операции его solver остаются вне W и в отдельном
поле аудита по прежнему контракту. Новый proposer не наследует это исключение:
его bounded-fit states, scalar solves и refinement probes нужно измерять или
покрывать явным conservative bound. Root и существующий finalization
сохраняют прежние исключения из W. Фактическая работа выше estimate или W
останавливает seed.

Raw-navigation использует заранее зафиксированный bounded-fit profile:
grid 24/6, четыре refinement passes, 12 golden iterations и два seeds. Это
уменьшает только предварительный fit во время coarse/refined shortlist.
Exact native evaluator заново решает коэффициенты полным solver со старыми
пределами 128/20, 6/24/4. До real-запуска проверяем достаточный certificate:
`expansion estimate + 6*K1 estimate + 32*K2 estimate <= W`; без него прогон
не стартует, потому что delayed мог бы остаться без evaluated paired zero.

## Gate, зафиксированный до запуска

1. Ровно четыре completed сида, errors=0, skips=0.
2. Минимум три improved saved beam.
3. Средний прирост global не ниже 4.6 п.п.
4. Среднее снижение residual RMS не ниже 25%.
5. Все canonical/global/J/immutable/work guards проходят.
6. Минимум три saved beam содержат атом с onset выше нуля, найденный
   automatic proposer. Каждая history proposal хранит `origin=pursuit-onset`;
   внешнего boolean недостаточно, replay/injected origin отклоняется. Saved
   identity берётся из canonical `bestAny` только при refined, unchanged не
   может заимствовать delayed proposed.
7. Для каждого evaluated delayed candidate сохраняется paired zero с теми же
   slots и остальными полями формы.

Первые пять пунктов повторяют прежний structural gate. Шестой и седьмой
заранее добавляют проверку automatic provenance; после результатов их нельзя
ослаблять. PASS не означает преимущество beamWidth, достижение 98%, Q4 или
закон качества.

## Known-answer до real-запуска

- Ранний атом 6 кГц при onset 0 и поздний атом 80 Гц при 9000 отсчётов
  восстанавливаются автоматически с global выше 98%; paired zero хуже.
- Отдельный короткий K2 с onset 300/0 проверяет смешанную пару.
- Delay 0 не получает optional `delay`, а положительный onset переживает
  canonical patch/WAV round-trip.
- Повторный parent даёт тот же proposal order и заново оплачивает работу;
  независимые sessions не делят ledger.
- Пустой остаток не создаёт фиктивных пиков.
- Фактическая expansion и evaluator work не превышают estimates и W.
- Повреждённые shapes, дубли slots и onset выше нормы отклоняются до solver.

## Артефакты и дальнейшие проверки

Runner сохраняет automatic protocol, paired proposals, canonical patch/WAV,
history/checkpoints, global/J, residual RMS, character/bands и полный work
ledger. После прогона независимый render перечитывает все saved patch/WAV.

BOg участвовал в построении гипотезы, поэтому не является holdout. После
завершения текущей очереди structural screenings проверяем water_15 как
отложенный реальный таргет, а GrumU используем как прежний negative control
для поздних onset. Q1–Q5 и слепое прослушивание остаются отдельными критериями.
