import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../index.js';

function register() {
  const sections = new Map();
  const ctx = {
    inject(keys, mount) {
      assert.deepEqual(keys, ['systemPrompt']);
      mount({ systemPrompt: { section: def => sections.set(def.name, def) } });
    }
  };
  apply(ctx);
  apply(ctx);
  assert.equal(sections.size, 1);
  return [...sections.values()][0];
}

test('stable additive section for the main conversation', () => {
  const def = register();
  const session = { header: { origin: 'user' } };
  const text = def.text({ agent: { session } });
  assert.equal(text, def.text({ session }));
  assert.ok(!def.complete && def.retirement);
  for (const part of ['中文正文', '禁止直接调用工具', '不必等回复', '设置', '安装', '每完成一个小阶段', '验证情况']) {
    assert.ok(text.includes(part), part);
  }
});

test('skip workers and non-conversation assemblies', () => {
  const def = register();
  const session = { header: { origin: 'subagent' } };
  assert.equal(def.text({ agent: { session } }), '');
  assert.equal(def.text({}), '');
});

test('missing prompt registry does not break the selector', () => {
  apply({});
  apply({ inject: (_, mount) => mount({}) });
});
