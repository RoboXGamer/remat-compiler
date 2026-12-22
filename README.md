# ReMat for Marko 6

ReMat is an experimental extension to the Marko compiler and browser runtime. For each configured value computed on the server, it chooses whether to send the result with the page or rebuild it in the browser on first use.

Suppose a product catalogue already includes names and prices. The browser can cheaply filter it to build a long list of shoes under ₹2,000. A stock risk score might take thousands of operations to produce and occupy only a few bytes. ReMat can rebuild the list and send the score on the same page.

**[Review the ReMat changes](https://github.com/RoboXGamer/remat-compiler/commit/89d4f65165eed5cbf12b319f572a8356ef50f6de)** · [Compiler decision logic](packages/runtime-tags/src/translator/util/resume-representation.ts) · [Cost model](selector/cost-model.mjs) · [Runtime reader](packages/runtime-tags/src/dom/signals.ts#L99)

## What the compiler does

This repository contains the changed source files for [Marko 6.3.34 at a59fdb16](https://github.com/marko-js/marko/tree/a59fdb16aec92b0517f5d3e162e21b71017f3589), the offline selector, and focused tests. The files under `packages/` follow Marko’s directory structure so you can copy them into a clean checkout. The full Marko workspace supplies the rest of the compiler.

| Mode | How the browser gets the value |
| --- | --- |
| `persist` | The server sends the computed result in the page’s resumable state. |
| `rematerialize` | For an eligible binding, the compiler keeps the required inputs and emits a reader that computes the result on first use. |
| `auto` | The compiler looks up a decision prepared offline for the binding. Missing decisions default to `persist`. |

The [translator](packages/runtime-tags/src/translator/util/resume-representation.ts#L42) checks eligibility before changing which values are sent. The [code generator](packages/runtime-tags/src/translator/util/signals.ts#L463) emits the reconstruction logic. In the browser, `_remat` checks the current scope first. If an earlier update already supplied the value, the reader uses it. Otherwise it computes once, stores the result in the signal and lets normal reactive updates take over.

## Run the selector tests

With Git and Node.js installed, run these commands in a new working directory.

```sh
git clone https://github.com/RoboXGamer/remat-compiler.git
cd remat-compiler
node selector/cost-model.test.mjs
```

The [six assertions](selector/cost-model.test.mjs) run without installing packages. They cover the probability of needing a value, transfer size, expensive calculations and the effect of extra browser code on a decision.

## Run the compiler tests

Start in the cloned `remat-compiler` directory. Use a fresh sibling directory named `marko` because the copy step replaces Marko source files. The tested toolchain is Node.js 26.13.0 and pnpm 11.15.1. Use the pnpm version pinned in the Marko checkout.

```sh
git init ../marko
git -C ../marko fetch --depth=1 https://github.com/marko-js/marko.git a59fdb16aec92b0517f5d3e162e21b71017f3589
git -C ../marko checkout --detach FETCH_HEAD
node -e "require('node:fs').cpSync('packages', '../marko/packages', {recursive:true})"
cd ../marko
pnpm install --frozen-lockfile
pnpm exec mocha --no-config --require "~ts" packages/runtime-tags/src/__tests__/translator-api.test.ts --grep "experimental resume representations"
```

Expect **4 passing**. The tests check explicit persistence, generation of a lazy reader, fallback when purity is missing, and Auto with and without a decision. Run `git diff` inside the Marko checkout to inspect edits to existing upstream files. The linked ReMat commit also shows the new files.

## Configure a derived value

For a Marko template with a derived binding named `result`, pass this option to `compiler.compileSync` with the modified translator. The [translator tests](packages/runtime-tags/src/__tests__/translator-api.test.ts#L348) contain a complete example for HTML and DOM output.

```js
const options = {
  ast: true,
  __experimentalResumeRepresentations: {
    bindings: {
      result: { representation: "auto", pure: true },
    },
  },
};
```

1. Compile with these options. Read `ast.program.extra.resumeRepresentationDecisions` from the compilation result. Each entry reports the binding name, build-local ID, requested mode, selected mode, input names and any fallback reason.
2. Use the [selector](selector/cost-model.mjs) offline to compare the two representations. The [test fixture](selector/cost-model.test.mjs) shows the input format. Supply the compressed HTML and JavaScript sizes, timing estimates, expected usage, cache state, bandwidth and CPU slowdown.
3. Set `options.__experimentalResumeRepresentations.decisions` to a map such as `{ [id]: "rematerialize" }`. Recompile HTML and DOM with consistent decisions and fresh compiler caches. Regenerate the map when the build changes.

The code-aware policy chooses reconstruction only when its estimated cost is lower. The default on a tie is persistence. The selector supports latency, transfer size and a weighted combination. Profiling and collecting production usage estimates are the caller’s responsibility.

## Scope and limitations

- The prototype handles a subset of direct, synchronous derived bindings. A developer must explicitly assert purity. The compiler cannot prove that a function is safe to repeat.
- Keep server-only inputs and side effects out of reconstruction functions. ReMat falls back to persistence for unsupported bindings and inputs it identifies as unreconstructable.
- Decisions are prepared before compilation. The browser does not benchmark each visitor or rerun the cost model on each click.
- These changes target the pinned Marko revision. The repository provides a research implementation, with no standalone npm release or guarantee of compatibility with other versions.

## Attribution

Developed for *ReMat: When a Resumable Web Application Should Transfer a Value or Recompute It* by Dr. Ravinder Singh and Ishrit Madaan.

The Marko sources are copyright eBay Inc. and contributors and retain their [MIT license notice](LICENSE.marko). ReMat is an independent research extension.
