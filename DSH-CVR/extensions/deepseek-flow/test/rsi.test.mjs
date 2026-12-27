import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DflowStore } from "../lib/dflow-store.js";
import { registerTools } from "../lib/index.js";
import {
  RSI_DEFAULTS,
  RSI_STATE_VERSION,
  compareRsiEvaluations,
  completeRsiRollback,
  getRsiEvaluations,
  markRsiCandidate,
  normalizeRsiConfig,
  normalizeRsiState,
  recordRsiEvaluation,
  resetRsiRollout,
  resetRsiState,
  rsiDecisionInstruction,
  summarizeRsi
} from "../lib/rsi.js";
import { UiStateStore } from "../lib/ui-state.js";

function createHost(root) {
  return {
    root,
    store: new DflowStore(root),
    uiState: new UiStateStore(root),
    assistControllers: new Map(),
    assistRuns: new Map(),
    assistResults: new Map(),
    agentFinalizeRequests: new Map(),
    agentKnownActiveFlows: new Map(),
    assistResultTtlMs: null,
    assistantTimeoutMs: 10_000
  };
}

function registeredTools(host) {
  const tools = new Map();
  registerTools({ tools: { register: (tool) => tools.set(tool.name, tool) } }, host);
  return tools;
}

const exec = { agent: { id: "session-rsi" } };

test("RSI config normalizes defaults and rejects malformed values", () => {
  assert.deepEqual(normalizeRsiConfig(null), RSI_DEFAULTS);
  assert.deepEqual(normalizeRsiConfig([]), RSI_DEFAULTS);
  assert.deepEqual(normalizeRsiConfig({
    benchmark: "  Tests pass  ",
    metric: " pass rate ",
    loss: " 1 - pass rate ",
    target: "0.25",
    window: 3
  }), {
    benchmark: "Tests pass",
    metric: "pass rate",
    loss: "1 - pass rate",
    target: 0.25
  });
  assert.equal(normalizeRsiConfig({ benchmark: "x".repeat(900) }).benchmark.length, 500);
  assert.equal(normalizeRsiConfig({ target: -1 }).target, 0);
});

test("RSI records baseline, promotes better candidate, and rolls back tie or regression", () => {
  const state = normalizeRsiState(null);
  assert.equal(state.version, RSI_STATE_VERSION);
  const config = { benchmark: "Tests pass", metric: "pass rate", loss: "1 - pass rate", target: 0.2 };
  const record = (revision, passed, loss, now) => recordRsiEvaluation(state, {
    flowId: "flow-1", revision, passed, loss, note: `run ${now}`, now, config
  });

  const baseline = record(1, false, 0.8, 100);
  assert.equal(baseline.decision, "recorded");
  assert.equal(baseline.summary.evaluations, 1);
  assert.equal(baseline.summary.current, "accepted");
  assert.equal(baseline.summary.accepted.revision, 1);

  assert.throws(() => markRsiCandidate(state, "flow-1", 2, 99), /does not match/);
  markRsiCandidate(state, "flow-1", 2, 1);
  assert.throws(() => markRsiCandidate(state, "flow-1", 3, 1), /still awaiting/);
  assert.equal(summarizeRsi(state, "flow-1", config, 2).current, "candidate");

  const promoted = record(2, true, 0.2, 200);
  assert.equal(promoted.decision, "promoted");
  assert.equal(promoted.summary.accepted.revision, 2);
  assert.equal(promoted.summary.candidate, null);
  assert.equal(promoted.summary.bestLoss, 0.2);

  markRsiCandidate(state, "flow-1", 3, 2);
  const tied = record(3, true, 0.2, 300);
  assert.equal(tied.decision, "rollback");
  assert.deepEqual(tied.rollback.toRevision, 2);
  completeRsiRollback(state, "flow-1", 4);
  assert.equal(summarizeRsi(state, "flow-1", config, 4).accepted.revision, 4);

  assert.equal(compareRsiEvaluations({ passed: true, loss: 0.5 }, { passed: false, loss: 0.1 }), 1);
  assert.equal(compareRsiEvaluations({ passed: true, loss: 0.1 }, { passed: true, loss: 0.2 }), 1);
  assert.equal(compareRsiEvaluations({ passed: true, loss: 0.2 }, { passed: true, loss: 0.2 }), 0);

  assert.match(rsiDecisionInstruction("recorded", config), /baseline evaluation is recorded/);
  assert.match(rsiDecisionInstruction("promoted", config), /beat the accepted baseline/);
  assert.match(rsiDecisionInstruction("rollback", config), /restored automatically/);
  assert.match(rsiDecisionInstruction("reset", config), /RSI history cleared/);
  assert.match(rsiDecisionInstruction("recorded", config), /Never append lessons/);
  assert.match(rsiDecisionInstruction("recorded", config), /candidate=true/);
});

test("user feedback is recorded as a failed evaluation and rolls back a candidate", () => {
  const state = normalizeRsiState(null);
  const config = { target: 0.2 };
  recordRsiEvaluation(state, { flowId: "flow-1", revision: 1, passed: true, loss: 0, now: 1, config });
  markRsiCandidate(state, "flow-1", 2, 1);

  const rejected = recordRsiEvaluation(state, {
    flowId: "flow-1",
    revision: 2,
    passed: true,
    loss: 0,
    note: "looks fine numerically",
    feedback: "The report missed the top risks.",
    source: "user_feedback",
    now: 2,
    config
  });
  assert.equal(rejected.decision, "rollback");
  assert.equal(rejected.entry.passed, false);
  assert.equal(rejected.entry.loss, 0);
  assert.equal(rejected.entry.source, "user_feedback");
  assert.equal(rejected.entry.feedback, "The report missed the top risks.");
  assert.equal(rejected.entry.note, "looks fine numerically");
  assert.match(rsiDecisionInstruction("rollback", config, { source: "user_feedback" }), /user's feedback/);
  assert.match(rsiDecisionInstruction("rollback", config, { source: "user_feedback" }), /directly address/);

  const defaulted = recordRsiEvaluation(state, {
    flowId: "flow-1", revision: 1, feedback: "Not usable yet.", source: "user_feedback", now: 3, config
  });
  assert.equal(defaulted.entry.loss, 1);
  assert.equal(defaulted.entry.note, "Not usable yet.");
  assert.equal(defaulted.decision, "recorded");
  assert.deepEqual(resetRsiRollout(state, "flow-1"), { cleared: true });
  assert.deepEqual(resetRsiRollout(state, "flow-1"), { cleared: false });
  assert.equal(getRsiEvaluations(state, "flow-1").length, 3);
});

test("RSI history is capped and malformed persisted entries are discarded", () => {
  const state = normalizeRsiState(null);
  for (let index = 0; index < 60; index += 1) {
    recordRsiEvaluation(state, {
      flowId: "flow-1",
      revision: 1,
      passed: index % 2 === 0,
      loss: index / 100,
      now: index,
      config: { target: 0 }
    });
  }
  assert.equal(getRsiEvaluations(state, "flow-1").length, 50);
  assert.equal(getRsiEvaluations(state, "flow-1")[0].at, 10);
  assert.equal(getRsiEvaluations(state, "missing").length, 0);

  const raw = {
    version: 1,
    flows: {
      keep: {
        evaluations: [
          { at: 1, revision: 1, loss: 0.4, passed: true, note: "good" },
          { at: 2, revision: 1, loss: -1, passed: true },
          { at: 3, revision: 1, loss: "bad", passed: true },
          null
        ]
      },
      drop: { evaluations: [{ loss: -2 }] }
    }
  };
  const normalized = normalizeRsiState(raw);
  assert.equal(normalized.flows.keep.evaluations.length, 1);
  assert.equal(normalized.flows.drop, undefined);
  assert.deepEqual(resetRsiState(state, "flow-1"), { cleared: true });
  assert.deepEqual(resetRsiState(state, "flow-1"), { cleared: false });
  assert.equal(summarizeRsi(normalizeRsiState(null), "none", null, 1).latest, null);
});

test("ui-state RSI history persists across reopen and rejects a missing session", async () => {
  const root = await mkdtemp(join(tmpdir(), "dflow-rsi-"));
  const store = new UiStateStore(root);
  const outcome = await store.updateRsiState("s1", (state) => recordRsiEvaluation(state, {
    flowId: "flow-1",
    revision: 2,
    passed: true,
    loss: 0,
    note: "  good run  ",
    now: 123,
    config: { target: 0 }
  }));
  assert.equal(outcome.decision, "recorded");
  assert.equal(outcome.entry.note, "good run");

  const reopened = new UiStateStore(root);
  const persisted = await reopened.getRsiState("s1");
  assert.equal(persisted.flows["flow-1"].evaluations.length, 1);
  assert.equal(persisted.flows["flow-1"].evaluations[0].loss, 0);
  const summary = summarizeRsi(persisted, "flow-1", { target: 0 }, 2);
  assert.equal(summary.current, "accepted");
  assert.equal(summary.accepted.revision, 2);
  await assert.rejects(() => reopened.updateRsiState("", () => {}), /requires sessionId/);
});

test("flow_rsi tool records baseline, promotes better candidate, rolls back feedback, and resets", async () => {
  const root = await mkdtemp(join(tmpdir(), "dflow-rsi-tool-"));
  const host = createHost(root);
  const tools = registeredTools(host);
  const created = await tools.get("flow_create").execute({
    name: "RSI flow",
    steps: JSON.stringify([{ id: "work", label: "Work", kind: "agent" }]),
    connections: JSON.stringify([{ source: "input", target: "work" }, { source: "work", target: "output" }]),
    rsi: {
      benchmark: "Tests pass",
      metric: "pass rate",
      loss: "1 - pass rate",
      target: 0.1
    }
  }, exec);
  assert.equal(created.rsi.benchmark, "Tests pass");
  assert.equal(created.language, "zh");

  const readBefore = await tools.get("flow_read").execute({ id: created.id }, exec);
  assert.equal(readBefore.rsi.benchmark, "Tests pass");
  assert.equal(readBefore.rsiState.evaluations, 0);
  assert.equal(readBefore.rsiState.accepted, null);
  assert.equal(readBefore.rsiState.candidate, null);

  await assert.rejects(
    () => tools.get("flow_rsi").execute({ loss: 0.2 }, exec),
    /requires boolean passed/
  );
  await assert.rejects(
    () => tools.get("flow_rsi").execute({ passed: true, loss: -1 }, exec),
    /requires numeric loss >= 0/
  );
  await assert.rejects(
    () => tools.get("flow_rsi").execute({ action: "bogus", passed: true, loss: 0 }, exec),
    /record, feedback or reset/
  );

  const baseline = await tools.get("flow_rsi").execute({ passed: false, loss: 0.6, note: "failed gates" }, exec);
  assert.equal(baseline.decision, "recorded");
  assert.equal(baseline.action, "record");
  assert.equal(baseline.promoted, false);
  assert.equal(baseline.rolledBack, false);
  assert.equal(baseline.accepted.revision, 1);

  const edit1 = await tools.get("flow_read").execute({ id: created.id, view: "edit", expected_revision: 1 }, exec);
  edit1.flow.workflowContent = "# Candidate 2";
  const cand2 = await tools.get("flow_put").execute({ flow: edit1.flow, expected_revision: 1, candidate: true }, exec);
  assert.equal(cand2.revisionSource, "rsi");
  assert.equal(cand2.candidate, true);

  const promoted = await tools.get("flow_rsi").execute({ passed: true, loss: 0.1, note: "passed" }, exec);
  assert.equal(promoted.decision, "promoted");
  assert.equal(promoted.promoted, true);
  assert.equal(promoted.accepted.revision, 2);
  assert.equal(promoted.candidate, null);

  const readAfter = await tools.get("flow_read").execute({ id: created.id }, exec);
  assert.equal(readAfter.rsiState.evaluations, 2);
  assert.equal(readAfter.rsiState.accepted.revision, 2);
  assert.equal(readAfter.rsiState.latest.loss, 0.1);

  await assert.rejects(
    () => tools.get("flow_rsi").execute({ action: "feedback", loss: 0 }, exec),
    /requires non-empty feedback/
  );
  await assert.rejects(
    () => tools.get("flow_rsi").execute({ action: "feedback", feedback: "bad", loss: -1 }, exec),
    /feedback loss must be numeric >= 0/
  );

  const edit2 = await tools.get("flow_read").execute({ id: created.id, view: "edit", expected_revision: 2 }, exec);
  edit2.flow.workflowContent = "# Candidate 3";
  await tools.get("flow_put").execute({ flow: edit2.flow, expected_revision: 2, candidate: true }, exec);

  const feedback = await tools.get("flow_rsi").execute({
    action: "feedback",
    feedback: "The action list missed the owner column.",
    loss: 0,
    note: "user rejected the result"
  }, exec);
  assert.equal(feedback.decision, "rollback");
  assert.equal(feedback.rolledBack, true);
  assert.equal(feedback.rollback.fromRevision, 3);
  assert.equal(feedback.rollback.toRevision, 2);
  assert.equal(feedback.action, "feedback");
  assert.equal(feedback.evaluation.passed, false);
  assert.equal(feedback.evaluation.source, "user_feedback");
  assert.equal(feedback.evaluation.feedback, "The action list missed the owner column.");
  assert.equal(feedback.evaluation.loss, 0);
  assert.match(feedback.next, /user's feedback/);

  const withFeedback = await tools.get("flow_read").execute({ id: created.id }, exec);
  assert.equal(withFeedback.rsiState.evaluations, 3);
  assert.equal(withFeedback.rsiState.latest.source, "user_feedback");

  const reset = await tools.get("flow_rsi").execute({ action: "reset" }, exec);
  assert.equal(reset.cleared, true);
  assert.equal(reset.decision, "reset");
  assert.equal((await tools.get("flow_read").execute({ id: created.id }, exec)).rsiState.evaluations, 0);
});
