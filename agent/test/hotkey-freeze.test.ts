import { describe, expect, it } from 'vitest';
import { applyToProgram } from '../src/program.js';
import type { Program } from '../src/schema.js';

const baseProgram: Program = {
  id: 'P1',
  version: 0,
  owner: 'u-p1',
  role: 'physician',
  specVersion: 'v1',
  start: 'home',
  screens: [
    {
      id: 'home',
      title: 'Home',
      workflow: 'W1',
      components: [
        { id: 'home.banner', kind: 'banner', label: 'Patient', tab: 0, visibility: 'always', size: 'normal', tag: 'banner' },
        { id: 'home.dx', kind: { field: { element: 'diagnosis', slot: 'current', prefill: 'none' } }, label: 'Diagnosis', tab: 0, visibility: 'always', size: 'normal', tag: 'diagnosis' },
        { id: 'home.sign', kind: { button: { action: { commit: { commit: 'signOrders' } } } }, label: 'Sign', tab: 0, visibility: 'always', size: 'normal', hotkey: 'Ctrl+Enter', tag: 'signOrders' },
      ],
    },
  ],
  macros: [],
};

describe('hotkey immutability in applyToProgram', () => {
  it('allows non-hotkey edits while preserving existing hotkeys', () => {
    const { program } = applyToProgram(
      baseProgram,
      [{ op: 'replace', path: '/screens/[id=home]/components/[id=home.dx]/size', value: 'compact' }],
      { version: 1 },
    );
    expect(program.screens[0]?.components[1]?.size).toBe('compact');
    expect(program.screens[0]?.components[2]?.hotkey).toBe('Ctrl+Enter');
  });

  it('rejects adding a hotkey to an existing component', () => {
    expect(() =>
      applyToProgram(
        baseProgram,
        [{ op: 'add', path: '/screens/[id=home]/components/[id=home.dx]/hotkey', value: 'Alt+D' }],
        { version: 1 },
      ),
    ).toThrow(/hotkey/i);
  });

  it('rejects modifying an existing hotkey', () => {
    expect(() =>
      applyToProgram(
        baseProgram,
        [{ op: 'replace', path: '/screens/[id=home]/components/[id=home.sign]/hotkey', value: 'Alt+S' }],
        { version: 1 },
      ),
    ).toThrow(/hotkey/i);
  });

  it('rejects removing an existing hotkey', () => {
    expect(() =>
      applyToProgram(
        baseProgram,
        [{ op: 'remove', path: '/screens/[id=home]/components/[id=home.sign]/hotkey' }],
        { version: 1 },
      ),
    ).toThrow(/hotkey/i);
  });

  it('rejects adding a new component with a hotkey', () => {
    expect(() =>
      applyToProgram(
        baseProgram,
        [
          {
            op: 'add',
            path: '/screens/[id=home]/components/-',
            value: {
              id: 'home.back',
              kind: { button: { action: 'back' } },
              label: 'Back',
              tab: 0,
              visibility: 'always',
              size: 'normal',
              hotkey: 'Alt+Z',
              tag: 'back',
            },
          },
        ],
        { version: 1 },
      ),
    ).toThrow(/hotkey/i);
  });
});
