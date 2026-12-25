// Recent DSH builds ship SlotCore as a standalone browser module again.
export function desktopSlots(asar) {
  const path = asar.walk().find(name => name.endsWith('/@deepseek-ai/dsh-client-ui-slots/lib/client.js'));
  if (!path) return;
  const source = asar.read(path);
  if (!source.includes('exports.SlotCore=')) return;
  let slots;
  const load = definition => { slots = definition.factory(); };
  new Function('window', source)({ __ModuleLoader__: { load } });
  return slots;
}
