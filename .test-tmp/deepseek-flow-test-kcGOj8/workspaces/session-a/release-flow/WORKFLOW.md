# 发布工作流

实现、调试并质检

## Routing gate

Follow the graph in this Session. Read only the current STEP.md returned by flow_progress(status=running). Report done, failed or skipped for each step. Use flow_evaluate for gates. Never treat AND/OR/XOR as labels.

<!-- deepseek-flow:structure:start -->
## Workflow

- ID: `release-flow`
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
2. [实现](02-实现/STEP.md) `step-01` (agent) · from Input
3. [截图调试](03-截图调试/STEP.md) `step-02` (agent) · from 实现
4. [质量检查](04-质量检查/STEP.md) `step-03` (agent) · from 截图调试
5. [Output](05-output/STEP.md) `output` (output) · from 质量检查

## Bounded feedback loops

> The Session checks the exit condition before each retry. Stop and report failure at the limit. Feedback edges are excluded from single-pass gate evaluation.

- **质量检查 -> 截图调试** · up to 3 retries · exit when quality checks pass
<!-- deepseek-flow:structure:end -->

## Benchmark gate

Run the active workflow once per invocation and deliver its result; never rerun to optimize inside the same invocation. Require evidence for every hard check. Report the run outcome without a step ID, then call flow_rsi once with loss, passed and evidence. If flow_rsi returns nextCall, prepare exactly one candidate for the NEXT run via flow_read(view=edit) and flow_put(candidate=true, expected_revision); never append lessons and never execute that candidate now. A tested candidate is promoted only if it beats the accepted baseline; otherwise the accepted baseline is restored automatically.
