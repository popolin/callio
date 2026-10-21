// Opaque-origin manifest sandbox: no extension APIs. Each script gets a disposable worker.
window.addEventListener('message', (event) => {
  if (event.source !== parent || event.data !== 'callio:connect' || !event.ports[0]) return;
  const port = event.ports[0];
  port.onmessage = ({ data }) => {
    const source = `onmessage = async ({data}) => {
      try {
        const run = new Function('context', '"use strict"; return (async () => {' + data.script + '\\n})()');
        postMessage({ok:true, value:await run(data.context)});
      } catch (error) { postMessage({ok:false, error:String(error)}); }
    };`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const finish = (result) => {
      clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url);
      port.postMessage({ id: data.id, ...result });
    };
    const timer = setTimeout(() => finish({ ok: false, error: 'Script timed out' }), 1000);
    worker.onmessage = ({ data: result }) => finish(result);
    worker.onerror = () => finish({ ok: false, error: 'Script worker failed' });
    worker.postMessage(data);
  };
  port.postMessage({ ready: true });
});
