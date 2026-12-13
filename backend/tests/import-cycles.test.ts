/**
 * Import-Zyklen zwischen den Wirtschaftsmodulen blockieren den gebündelten Offline-Server
 * (ESM + Top-Level-Await). Neue Zyklen schlagen hier fehl.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(import.meta.dirname, '..', 'src', 'game', 'economy');
// bestehende, geprüfte Zyklen (laufen im Bündel)
const KNOWN = new Set(['build>cases']);

describe('Wirtschaftsmodule', () => {
  it('haben keine neuen Laufzeit-Import-Zyklen', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
    const deps = new Map<string, string[]>();
    for (const f of files) {
      const src = readFileSync(join(dir, `${f}.ts`), 'utf8');
      const out: string[] = [];
      for (const m of src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'\.\/([\w-]+)\.js';/gms)) out.push(m[1]);
      for (const m of src.matchAll(/^export\s+\{[^}]*\}\s+from\s+'\.\/([\w-]+)\.js';/gm)) out.push(m[1]);
      deps.set(f, out.filter((d) => files.includes(d)));
    }
    const cycles = new Set<string>();
    const walk = (start: string, cur: string, path: string[]) => {
      for (const d of deps.get(cur) ?? []) {
        if (d === start) cycles.add([...path].sort().join('>'));
        else if (!path.includes(d) && path.length < 8) walk(start, d, [...path, d]);
      }
    };
    for (const f of files) walk(f, f, [f]);
    expect([...cycles].filter((c) => !KNOWN.has(c))).toEqual([]);
  });
});
