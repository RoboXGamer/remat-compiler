export const ResumeRepresentation = {
  Persist: "persist",
  Rematerialize: "rematerialize",
  Auto: "auto",
} as const;
export type ResumeRepresentation =
  (typeof ResumeRepresentation)[keyof typeof ResumeRepresentation];

export interface ExperimentalResumeBindingConfig {
  representation: ResumeRepresentation;
  pure?: true;
}

export interface ExperimentalResumeRepresentationConfig {
  bindings?: Record<string, ExperimentalResumeBindingConfig>;
  decisions?: Record<
    string,
    | typeof ResumeRepresentation.Persist
    | typeof ResumeRepresentation.Rematerialize
  >;
}

declare module "@marko/compiler" {
  export interface Config {
    /** @internal Research-only representation selector. */
    __experimentalResumeRepresentations?: ExperimentalResumeRepresentationConfig;
  }
}
