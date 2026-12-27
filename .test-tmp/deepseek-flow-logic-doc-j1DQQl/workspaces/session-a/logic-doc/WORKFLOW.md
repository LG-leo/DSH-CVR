# 逻辑语义

A Markdown workflow managed by DeepSeek Flow.

## Routing gate

Follow the graph in this Session. Read only the current STEP.md returned by flow_progress(status=running). Report done, failed or skipped for each step. Use flow_evaluate for gates. Never treat AND/OR/XOR as labels.

<!-- deepseek-flow:structure:start -->
## Workflow

- ID: `logic-doc`
- Format version: `1`
- Nodes: 5

## RSI

- Benchmark gate: Every hard gate in the workflow documents passes with verifiable evidence.
- Metric: benchmark pass rate
- Loss: 1 - pass rate (target <= 0, lower is better)
- Cadence: run the active workflow once per invocation and deliver its result. After `flow_rsi`, prepare exactly one candidate for the NEXT run with `flow_put(candidate=true)`; never loop RSI inside one run.
- Rollout: a candidate becomes the accepted baseline only when its next run beats the accepted result; otherwise the accepted baseline is restored automatically.

## Execution order

1. [Input](01-input/STEP.md) `input` (input) · start
2. [是否通过](02-是否通过/STEP.md) `route` (condition:ifElse) · from Input
3. [通过处理](03-通过处理/STEP.md) `yes` (agent) · from 是否通过
4. [失败处理](04-失败处理/STEP.md) `no` (agent) · from 是否通过
5. [Output](05-output/STEP.md) `output` (output) · from 通过处理, 失败处理

## Logic gate contract

> Each incoming edge supplies an operand. Apply the predicates before evaluating the truth table.

- **是否通过** · `ifElse` · `A` · inputs: Input [nonEmpty] · output: true -> yes, false -> no
<!-- deepseek-flow:structure:end -->

## Benchmark gate

Run the active workflow once per invocation and deliver its result; never rerun to optimize inside the same invocation. Require evidence for every hard check. Report the run outcome without a step ID, then call flow_rsi once with loss, passed and evidence. If flow_rsi returns nextCall, prepare exactly one candidate for the NEXT run via flow_read(view=edit) and flow_put(candidate=true, expected_revision); never append lessons and never execute that candidate now. A tested candidate is promoted only if it beats the accepted baseline; otherwise the accepted baseline is restored automatically.
