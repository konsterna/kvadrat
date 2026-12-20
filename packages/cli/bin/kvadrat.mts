#!/usr/bin/env node
// The repository runner for the Kvadrat CLI.
//
// The workspace packages publish TypeScript source (their exports point at
// src/*.ts, and tsconfig.base.json states erasableSyntaxOnly), relative
// imports state the .ts file that stands there (ADR 0017), and Node 24
// strips types natively, so no build step, resolve hook, or dependency
// stands between a clone and the CLI. This runner is TypeScript for the
// same reason: the one file that starts the typed sources is not itself
// untyped.
//
// This is a runner for a checkout, not packaging: a published CLI is a
// build and release decision this file does not pretend to have taken.
await import('../src/main.ts');
