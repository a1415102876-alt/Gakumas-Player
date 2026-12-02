/**
 * 沙盒的 AI 请求排队，一次只发一个。
 *
 * 反代 AI Studio playground 这类接口一次只能处理一个请求，几个请求同时发出去，
 * 排在后面的会在等待中超时。这里把请求串起来：玩家正在等的（对话、演出）排在
 * 后台请求（委托、故事指导、支线线索、当天记忆）前面，但不会打断正在进行的那个。
 * 每个请求的超时由调用方在任务开始执行后才计时，排队的时间不算。
 */
export function createAiQueue() {
  const waiting = [];
  let running = null;

  function pump() {
    if (running || !waiting.length) return;
    const item = waiting.shift();
    running = item;
    const settle = (finish) => (value) => {
      running = null;
      finish(value);
      pump();
    };
    Promise.resolve().then(item.task).then(settle(item.resolve), settle(item.reject));
  }

  function run(task, { foreground = false, label = '' } = {}) {
    return new Promise((resolve, reject) => {
      const item = { task, resolve, reject, foreground: Boolean(foreground), label: String(label || '') };
      if (item.foreground) {
        const firstBackground = waiting.findIndex((entry) => !entry.foreground);
        if (firstBackground < 0) waiting.push(item);
        else waiting.splice(firstBackground, 0, item);
      } else {
        waiting.push(item);
      }
      pump();
    });
  }

  return {
    run,
    /** 正在进行的请求名，以及排队中的请求名，调试用。 */
    snapshot() {
      return { running: running ? running.label : '', waiting: waiting.map((item) => item.label) };
    },
  };
}
