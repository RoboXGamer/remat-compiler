import {
  estimateRepresentations,
  selectCodeAware,
  transferMs,
} from "./cost-model.mjs";

export function selectPolicy(policy, candidate, environment, objective, parameters = {}) {
  switch (policy) {
    case "current-marko":
    case "always-persist":
      return decision(candidate, "persist", policy);
    case "always-rematerialize":
      return decision(candidate, "rematerialize", policy);
    case "value-size-threshold":
      return decision(
        candidate,
        candidate.valueBrotliBytes > parameters.valueBytes
          ? "rematerialize"
          : "persist",
        policy,
      );
    case "compute-time-threshold":
      return decision(
        candidate,
        candidate.rematerialize.computeP50Ms > parameters.computeMs
          ? "persist"
          : "rematerialize",
        policy,
      );
    case "size-vs-compute": {
      const savedTransferMs = transferMs(
        candidate.valueBrotliBytes - candidate.sourceBrotliBytes,
        environment.networkMbps,
      );
      const expectedCompute =
        (candidate.use.pUse ?? 1) *
        candidate.rematerialize.computeP50Ms *
        environment.cpuSlowdown;
      return decision(
        candidate,
        savedTransferMs > expectedCompute ? "rematerialize" : "persist",
        policy,
        { savedTransferMs, expectedCompute },
      );
    }
    case "code-blind": {
      const codeBlind = structuredClone(candidate);
      codeBlind.persist.clientJsBrotliBytes = 0;
      codeBlind.rematerialize.clientJsBrotliBytes = 0;
      codeBlind.persist.moduleEvalP50Ms = 0;
      codeBlind.rematerialize.moduleEvalP50Ms = 0;
      const estimated = estimateRepresentations(codeBlind, environment, objective);
      return decision(
        candidate,
        estimated.rematerialize.cost < estimated.persist.cost
          ? "rematerialize"
          : "persist",
        policy,
        { estimated },
      );
    }
    case "code-aware":
      return { policy, ...selectCodeAware(candidate, environment, objective) };
    case "oracle": {
      const measured = estimateRepresentations(candidate, environment, objective);
      return decision(
        candidate,
        measured.rematerialize.cost < measured.persist.cost
          ? "rematerialize"
          : "persist",
        policy,
        { measured },
      );
    }
    default:
      throw new Error(`Unknown policy ${policy}`);
  }
}

function decision(candidate, representation, policy, detail) {
  return { bindingId: candidate.bindingId, representation, policy, ...detail };
}
