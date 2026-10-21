// Opaque-origin manifest sandbox: no extension APIs. Each script gets a disposable worker.
window.addEventListener('message', (event) => {
  if (event.source !== parent || event.data !== 'callio:connect' || !event.ports[0]) return;
  const port = event.ports[0];
  port.onmessage = ({ data }) => {
    const source = `onmessage = async ({data}) => {
      let count = 0;
      const describe = (value, depth = 0, seen = new WeakSet()) => {
        if (typeof value === 'string') return value.slice(0, 2048);
        if (value instanceof Error) return (value.name + ': ' + value.message + (value.stack ? '\\n' + value.stack : '')).slice(0, 2048);
        if (value === null || typeof value !== 'object') return String(value);
        if (seen.has(value)) return '[Circular]';
        if (depth >= 3) return '[Depth limit]';
        seen.add(value);
        const keys = [];
        if (!Array.isArray(value)) for (const key in value) if (Object.hasOwn(value, key)) { keys.push(key); if (keys.length > 10) break; }
        const entries = Array.isArray(value) ? value.slice(0, 10).map(item => describe(item, depth + 1, seen)) :
          keys.slice(0, 10).map(key => JSON.stringify(key) + ': ' + describe(value[key], depth + 1, seen));
        return ((Array.isArray(value) ? '[' : '{') + entries.join(', ') + ((Array.isArray(value) ? value.length : keys.length) > 10 ? ', …' : '') + (Array.isArray(value) ? ']' : '}')).slice(0, 2048);
      };
      const capture = (level, args) => {
        if (count++ >= 100) return;
        let message;
        try { message = args.slice(0, 10).map(arg => describe(arg)).join(' '); } catch { message = '[Unable to format console value]'; }
        postMessage({ console: { level, message: message.slice(0, 8000), timestamp: Date.now() } });
      };
      const scriptConsole = {
        log: (...args) => capture('log', args), info: (...args) => capture('info', args),
        warn: (...args) => capture('warn', args), error: (...args) => capture('error', args),
        debug: (...args) => capture('debug', args), clear: () => postMessage({ console: { clear: true } })
      };
      try {
        const run = new Function('context', 'console', '"use strict"; return (async () => {' + data.script + '\\n})()');
        postMessage({ok:true, value:await run(data.context, scriptConsole)});
      } catch (error) { postMessage({ok:false, error:String(error)}); }
    };`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const worker = new Worker(url);
    let finished = false;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      port.postMessage({ id: data.id, ...result });
    };
    const timer = setTimeout(() => finish({ ok: false, error: 'Script timed out' }), 1000);
    worker.onmessage = ({ data: result }) => {
      if (result.console) {
        port.postMessage({ id: data.id, console: result.console });
        return;
      }
      finish(result);
    };
    worker.onerror = () => finish({ ok: false, error: 'Script worker failed' });
    worker.postMessage(data);
  };
  port.postMessage({ ready: true });
});
