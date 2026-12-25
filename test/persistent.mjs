import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
let plugin;
new Function('window', code)({
  __ModuleLoader__: { load: entry => { plugin = entry.factory(() => ({})); } }
});

function store(value) {
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    set(next) { value = next; listeners.forEach(fn => fn()); }
  };
}

function fixture() {
  const state = store({ draft: 'Review @file', draftRev: 7, phase: 'plain' });
  const projection = store(null);
  const calls = [];
  const command = { name: 'goal', token: '/goal ' };
  const input = {
    state,
    beginCommand(claim, span) {
      if (span.draftRev !== state.getSnapshot().draftRev) return false;
      calls.push(['insert', claim, span]);
      state.set({ phase: 'claimed', claim, draft: '/goal Review @file', draftRev: 8 });
      return true;
    }
  };
  const binding = {
    ctx: { bail(ctx, key, request) { calls.push([key, request]); return true; } },
    session: { projections: { faceOf: () => projection } }
  };
  const mutations = verb => async (...args) => { calls.push([verb, ...args]); return { ok: true }; };
  const services = {
    conversation: { input: { for: () => input } },
    inputTriggers: { sessionOf: () => ({ resolveClaim: async token => token === '/goal' ? command : undefined }) },
    'remote.goals': {
      get: async () => ({ ok: true, value: { ...projection.getSnapshot()?.goal, activation: 'armed' } }),
      pause: mutations('pause'), resume: mutations('resume')
    }
  };
  let entry, activation;
  plugin.apply({
    get: key => services[key],
    remote: { $on(key, fn) { activation = fn; return () => { activation = null; }; } },
    on: () => () => {},
    sessions: { binding: () => binding, subagentAddress: () => undefined },
    slots: { inject: (_, fn) => fn(), register: def => { entry = def; } },
    modelDirectories: { directoryFor: () => ({}) }, effect() {}
  });
  const goal = entry.inject('s').goal;
  const dispose = goal.subscribe(() => {});
  return { goal, command, state, projection, calls, emit: event => activation?.(event), dispose };
}

test('Persistent inserts and removes only the native command and separator', async () => {
  const { goal, calls, command, dispose } = fixture();
  const { signal } = new AbortController();
  assert.equal(goal.getSnapshot(), 'off');
  assert.equal(await goal.change('off', signal), true);
  assert.equal(goal.getSnapshot(), 'draft');
  assert.equal(await goal.change('draft', signal), true);
  assert.deepEqual(calls, [
    ['insert', command, { start: 0, end: 0, draftRev: 7 }],
    ['slash/input-consume-token', { guard: { kind: 'span', span: { start: 0, end: 2, draftRev: 8 } } }]
  ]);
  dispose();
});

test('a different slash command, an edited draft or an aborted lookup is left alone', async () => {
  const { goal, state, calls, dispose } = fixture();
  const request = new AbortController();
  const change = () => goal.change('off', request.signal);
  const pending = change();
  state.set({ draft: 'changed', draftRev: 8, phase: 'plain' });
  assert.equal(await pending, false);
  state.set({ draft: '/plan ', draftRev: 9, phase: 'claimed', claim: { name: 'plan' } });
  assert.equal(await change(), false);
  state.set({ draft: '', draftRev: 10, phase: 'plain' });
  const aborted = change();
  request.abort();
  assert.equal(await aborted, false);
  assert.deepEqual(calls, []);
  dispose();
});

test('goal activation follows this session and pause/resume use the current revision', async () => {
  const { goal, projection, calls, emit, dispose } = fixture();
  const { signal } = new AbortController();
  const ref = { id: 'a', revision: 3 };
  projection.set({ goal: { ...ref, phase: 'active' } });
  await Promise.resolve();
  assert.equal(goal.getSnapshot(), 'active');
  emit({ sessionId: 'other', goal: undefined });
  assert.equal(await goal.change('active', signal), true);
  emit({ sessionId: 's', goal: { ...ref, activation: 'disarmed' } });
  assert.equal(goal.getSnapshot(), 'paused');
  projection.set({ goal: { ...ref, revision: 4, phase: 'paused' } });
  assert.equal(await goal.change('paused', signal), true);
  assert.deepEqual(calls, [['pause', 's', ref], ['resume', 's', { id: 'a', revision: 4 }]]);
  projection.set({ goal: { ...ref, phase: 'complete' } });
  assert.equal(goal.getSnapshot(), 'off');
  dispose();
});
