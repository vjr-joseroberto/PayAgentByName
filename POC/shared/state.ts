import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const file = resolve(import.meta.dirname, '..', '.state.json');

export function readState(): Record<string, any> {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}
export function writeState(patch: Record<string, any>) {
  writeFileSync(file, JSON.stringify({ ...readState(), ...patch }, null, 2));
}
