import assert from "node:assert/strict";

import { estimateRepresentations, materializationProbability } from "./cost-model.mjs";
import { selectPolicy } from "./policies.mjs";

const candidate = {
  bindingId: "build/a0",
  profileSamples: 30,
  valueBrotliBytes: 10_000,
  sourceBrotliBytes: 20,
  use: { pUse: 0.25, pMutationBeforeRead: 0.1 },
  persist: {
    htmlBrotliBytes: 10_500,
    clientJsBrotliBytes: 1_000,
    moduleEvalP50Ms: 0.1,
    restoreP50Ms: 0.05,
  },
  rematerialize: {
    htmlBrotliBytes: 520,
    clientJsBrotliBytes: 1_400,
    moduleEvalP50Ms: 0.15,
    restoreP50Ms: 0.04,
    computeP50Ms: 1,
    runtimeP50Ms: 0.02,
  },
};
const environment = { cache: "cold", cpuSlowdown: 1, networkMbps: 10 };
const objective = { mode: "latency" };

assert.ok(Math.abs(materializationProbability(candidate.use) - 0.325) < 1e-12);
const estimate = estimateRepresentations(candidate, environment, objective);
assert.ok(estimate.persist.transferBytes > estimate.rematerialize.transferBytes);
assert.equal(
  selectPolicy("code-aware", candidate, environment, objective).representation,
  "rematerialize",
);

const expensive = structuredClone(candidate);
expensive.rematerialize.computeP50Ms = 100;
assert.equal(
  selectPolicy("code-aware", expensive, environment, objective).representation,
  "persist",
);

const codeBlind = structuredClone(candidate);
codeBlind.valueBrotliBytes = 100;
codeBlind.persist.htmlBrotliBytes = 600;
codeBlind.rematerialize.htmlBrotliBytes = 500;
codeBlind.rematerialize.clientJsBrotliBytes = 20_000;
codeBlind.rematerialize.computeP50Ms = 0.01;
assert.equal(
  selectPolicy("code-blind", codeBlind, environment, objective).representation,
  "rematerialize",
);
assert.equal(
  selectPolicy("code-aware", codeBlind, environment, objective).representation,
  "persist",
);

console.log(JSON.stringify({ passed: true, assertions: 6 }));
