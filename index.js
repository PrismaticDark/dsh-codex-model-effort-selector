// Host-only guidance. The named section follows the plugin's Cordis lifetime.
const progress = `需要调用工具或执行操作时，先用用户可见的简短中文正文说明你理解的目标、准备先检查什么、接下来要做什么。第一条输出禁止直接调用工具、执行命令或改动文件，内部思考和工具说明不能代替汇报。汇报后立即继续，不必等回复，但仍须遵守授权和安全要求。
优先检查现有设置和最简单的解决办法。设置能解决就不要大改代码。确实需要安装依赖时，先说明要装什么、为什么需要，不需要就不安装，也不用提安装。
每完成一个小阶段，先用一两句中文说明已完成什么、还有什么没完成、接下来做什么，再继续。耗时较长、遇到阻碍或改变方案时也要及时汇报，避免长时间沉默。只报告实际进展，不要逐条复述工具调用。
结束时用中文总结结果、验证情况、遗留问题及必要的后续操作。无需工具的简单问答直接回答。`;

export function apply(ctx) {
  ctx.inject?.(['systemPrompt'], scope => {
    scope.systemPrompt?.section?.({
      name: 'dsh-codex-model-effort-selector:progress',
      order: 130,
      interpolate: false,
      text: ({ agent, session }) => {
        const current = agent?.session ?? session;
        return current && current.header?.origin !== 'subagent' ? progress : '';
      },
      retirement: '此前由模型选择插件添加的中文阶段汇报要求已移除。'
    });
  });
}
