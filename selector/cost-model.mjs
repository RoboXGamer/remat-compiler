export const OBJECTIVES = Object.freeze({
  LATENCY: "latency",
  TRANSFER: "transfer",
  BALANCED: "balanced",
});

/** Convert compressed transfer bytes to serialization time under an explicit link model. */
export function transferMs(bytes, megabitsPerSecond) {
  return (bytes * 8) / (megabitsPerSecond * 1_000);
}

/**
 * Estimates both representations from offline profiles and paired optimized-build metadata.
 * No term is collected during an ordinary SSR request.
 */
export function estimateRepresentations(candidate, environment, objective) {
  const cacheMiss = environment.cache === "cold" ? 1 : 0;
  const cpu = environment.cpuSlowdown ?? 1;
  const pMaterialize = materializationProbability(candidate.use);
  const persistBytes = candidate.persist.htmlBrotliBytes +
    cacheMiss * candidate.persist.clientJsBrotliBytes;
  const rematerializeBytes = candidate.rematerialize.htmlBrotliBytes +
    cacheMiss * candidate.rematerialize.clientJsBrotliBytes;
  const persist = {
    transferBytes: persistBytes,
    transferMs: transferMs(persistBytes, environment.networkMbps),
    moduleEvalMs: candidate.persist.moduleEvalP50Ms * cpu,
    restoreMs: candidate.persist.restoreP50Ms * cpu,
    computeMs: 0,
    runtimeMs: 0,
  };
  const rematerialize = {
    transferBytes: rematerializeBytes,
    transferMs: transferMs(rematerializeBytes, environment.networkMbps),
    moduleEvalMs: candidate.rematerialize.moduleEvalP50Ms * cpu,
    restoreMs: candidate.rematerialize.restoreP50Ms * cpu,
    computeMs:
      pMaterialize * candidate.rematerialize.computeP50Ms * cpu,
    runtimeMs:
      pMaterialize * candidate.rematerialize.runtimeP50Ms * cpu,
  };
  persist.latencyMs =
    persist.transferMs + persist.moduleEvalMs + persist.restoreMs;
  rematerialize.latencyMs =
    rematerialize.transferMs +
    rematerialize.moduleEvalMs +
    rematerialize.restoreMs +
    rematerialize.computeMs +
    rematerialize.runtimeMs;
  persist.cost = objectiveCost(persist, objective);
  rematerialize.cost = objectiveCost(rematerialize, objective);
  return {
    persist,
    rematerialize,
    pMaterialize,
    deltaRematerializeMinusPersist: {
      transferBytes: rematerialize.transferBytes - persist.transferBytes,
      latencyMs: rematerialize.latencyMs - persist.latencyMs,
      cost: rematerialize.cost - persist.cost,
    },
  };
}

export function selectCodeAware(candidate, environment, objective) {
  const estimated = estimateRepresentations(candidate, environment, objective);
  const representation =
    estimated.rematerialize.cost < estimated.persist.cost
      ? "rematerialize"
      : "persist";
  return {
    bindingId: candidate.bindingId,
    representation,
    objective: objective.mode,
    estimated,
    confidence: candidate.profileSamples >= 20 ? "profiled" : "low-sample",
    reason:
      representation === "persist"
        ? "estimated persistence cost is lower or tied"
        : "estimated rematerialization cost is lower",
  };
}

export function materializationProbability(use = {}) {
  const pUse = clampProbability(use.pUse ?? 1);
  const pMutation = clampProbability(use.pMutationBeforeRead ?? 0);
  // A mutation can populate the ordinary signal before an explicit read.
  return 1 - (1 - pUse) * (1 - pMutation);
}

function objectiveCost(value, objective) {
  switch (objective.mode) {
    case OBJECTIVES.LATENCY:
      return value.latencyMs;
    case OBJECTIVES.TRANSFER:
      return value.transferBytes;
    case OBJECTIVES.BALANCED:
      return value.latencyMs + objective.msPerKilobyte * (value.transferBytes / 1024);
    default:
      throw new Error(`Unknown objective ${objective.mode}`);
  }
}

function clampProbability(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`Probability must be in [0, 1], received ${value}`);
  }
  return value;
}
