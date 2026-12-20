#!/usr/bin/env node
// The repository runner for the Kvadrat CLI.
//
// The workspace packages publish TypeScript source (their exports point at
// src/*.ts, and tsconfig.base.json states erasableSyntaxOnly), and Node 24
// strips types natively, so no build step or dependency stands between a
// clone and the CLI. This runner is TypeScript for the same reason: the
// one file that starts the typed sources is not itself untyped. Its own
// import below states the .ts file that stands there, which Node runs as
// written and the root tsconfig's allowImportingTsExtensions typechecks.
//
// One gap remains in the sources: they import each other by the .js
// specifier TypeScript's NodeNext resolution states, and Node does not
// rewrite that to the .ts file that stands there. The resolve hook below
// states exactly that one rewrite, only where the .js file is absent and
// the .ts file stands, so real JavaScript (fp-ts included) is untouched.
//
// This is a runner for a checkout, not packaging: a published CLI is a
// build and release decision this file does not pretend to have taken.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, URL } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      specifier.endsWith('.js') &&
      context.parentURL !== undefined
    ) {
      const stated = new URL(specifier, context.parentURL);
      const source = new URL(`${specifier.slice(0, -3)}.ts`, context.parentURL);
      if (!existsSync(fileURLToPath(stated)) && existsSync(fileURLToPath(source))) {
        return { url: source.href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

await import('../src/main.ts');
