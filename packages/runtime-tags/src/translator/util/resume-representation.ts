import {
  getFile,
  getProgram,
  getTemplateId,
} from "@marko/compiler/babel-utils";

import {
  ResumeRepresentation,
  type ExperimentalResumeBindingConfig,
} from "./constants/resume-representation";
import { forEach } from "./optional";
import {
  type Binding,
  BindingType,
  getBindingValueReferencedBindings,
} from "./references";
import { forEachSection } from "./sections";
import {
  addOwnerSerializeReason,
  addSerializeReason,
  finalizeSerializeReason,
  getSerializeReason,
} from "./serialize-reasons";

declare module "@marko/compiler/dist/types" {
  export interface ProgramExtra {
    resumeRepresentationDecisions?: ResumeRepresentationDecision[];
  }
}

export interface ResumeRepresentationDecision {
  id: string;
  binding: string;
  requested: ResumeRepresentation;
  selected:
    | typeof ResumeRepresentation.Persist
    | typeof ResumeRepresentation.Rematerialize;
  fallbackReason?: string;
  inputs: string[];
}

export function finalizeResumeRepresentations() {
  const file = getFile();
  const config = file.markoOpts.__experimentalResumeRepresentations;
  if (!config) return;

  const decisions: ResumeRepresentationDecision[] = [];
  const candidates: Array<{
    binding: Binding;
    bindingConfig: ExperimentalResumeBindingConfig;
  }> = [];

  forEachSection((section) => {
    forEach(section.bindings, (binding) => {
      const bindingConfig =
        config.bindings?.[binding.originalName || binding.name];
      if (bindingConfig) candidates.push({ binding, bindingConfig });
    });
  });

  for (const { binding, bindingConfig } of candidates) {
    const id = getBindingDecisionId(binding);
    const requested = bindingConfig.representation;
    const selected =
      requested === ResumeRepresentation.Auto
        ? config.decisions?.[id] || ResumeRepresentation.Persist
        : requested;
    binding.resumeDecisionId = id;
    binding.resumeRepresentationRequested = requested;

    const fallbackReason = getFallbackReason(binding, bindingConfig, selected);
    binding.resumeFallbackReason = fallbackReason;
    binding.resumeRepresentation = fallbackReason
      ? ResumeRepresentation.Persist
      : selected;
    binding.rematerializeInputs = getBindingValueReferencedBindings(binding);

    decisions.push({
      id,
      binding: binding.originalName || binding.name,
      requested,
      selected: binding.resumeRepresentation,
      fallbackReason,
      inputs: getInputNames(binding.rematerializeInputs),
    });
  }

  for (const { binding } of candidates) {
    if (binding.resumeRepresentation !== ResumeRepresentation.Rematerialize) {
      continue;
    }

    const reason = getSerializeReason(binding.section, binding)!;
    forEach(binding.rematerializeInputs, (input) => {
      if (
        input.resumeRepresentation !== ResumeRepresentation.Rematerialize &&
        input.type !== BindingType.constant &&
        input.type !== BindingType.global
      ) {
        addSerializeReason(input.section, reason, input);
        if (input.section !== binding.section) {
          addOwnerSerializeReason(binding.section, input.section, reason);
        }
      }
    });
  }

  forEachSection(finalizeSerializeReason);
  getProgram().node.extra!.resumeRepresentationDecisions = decisions;
}

function getFallbackReason(
  binding: Binding,
  config: ExperimentalResumeBindingConfig,
  selected: ResumeRepresentation,
) {
  if (selected !== ResumeRepresentation.Rematerialize) {
    return config.representation === ResumeRepresentation.Auto
      ? "auto-no-rematerialize-decision"
      : undefined;
  }
  if (!getSerializeReason(binding.section, binding)) {
    return "not-semantically-required";
  }
  if (binding.type !== BindingType.derived || binding.upstreamAlias) {
    return "not-a-direct-derived-binding";
  }
  if (!config.pure) return "purity-not-asserted";

  const inputs = getBindingValueReferencedBindings(binding);
  let unsafeInput = false;
  forEach(inputs, (input) => {
    if (
      input.noSerialize ||
      input.type === BindingType.dom ||
      input.type === BindingType.local ||
      input.section.depth > binding.section.depth
    ) {
      unsafeInput = true;
    }
  });
  return unsafeInput ? "input-not-reconstructable" : undefined;
}

function getBindingDecisionId(binding: Binding) {
  const file = getFile();
  return getTemplateId(
    file.markoOpts,
    file.opts.filename,
    `resume:${binding.section.id}:${binding.id}`,
  );
}

function getInputNames(inputs: Binding["rematerializeInputs"]) {
  const names: string[] = [];
  forEach(inputs, (binding) => {
    names.push(binding.originalName || binding.name);
  });
  return names;
}
