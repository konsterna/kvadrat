import { describe, expect, it } from 'vitest';

import { deployedProblems, scriptPathsOf } from '../deployed-check.mts';

/**
 * The live check a release waits for, judged purely over fetched
 * answers: the document, manifest, and worker standing at 200, and
 * the version being released carried by a script the worker
 * precaches. The shell fetches; nothing here touches the network.
 */

const ok = { status: 200, body: '' };

describe('the deployed check', () => {
  it('names every script the worker precaches, once', () => {
    expect(
      scriptPathsOf('const a=["index.html","_next/x.js","_next/x.js","demos/a.json"];'),
    ).toEqual(['_next/x.js']);
  });

  it('passes a live release carrying its version', () => {
    expect(
      deployedProblems({
        version: '0.1.0',
        document: { status: 200, body: '<title>Kvadrat</title>' },
        manifest: { status: 200, body: '{"name":"Kvadrat"}' },
        worker: { status: 200, body: '["_next/x.js"]' },
        scripts: [{ status: 200, body: 'const v="0.1.0";' }],
      }),
    ).toEqual([]);
  });

  it('names each failure, an old bundle among them', () => {
    const problems = deployedProblems({
      version: '0.2.0',
      document: ok,
      manifest: { status: 404, body: '' },
      worker: { status: 200, body: '[]' },
      scripts: [{ status: 200, body: 'const v="0.1.0";' }],
    });
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain('manifest.webmanifest');
    expect(problems.join('\n')).toContain('0.2.0');
  });
});
