export function connectSandbox(frame: HTMLIFrameElement): Promise<(script: string, context: unknown) => Promise<unknown>> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
    const readyTimer = setTimeout(() => reject(new Error('Sandbox failed to initialize')), 3000);
    channel.port1.onmessage = ({ data }) => {
      if (data.ready) {
        clearTimeout(readyTimer);
        resolve((script, context) => new Promise((resolve, reject) => {
          const id = crypto.randomUUID();
          const timer = setTimeout(() => { pending.delete(id); reject(new Error('Sandbox response timed out')); }, 2000);
          pending.set(id, { resolve, reject, timer });
          channel.port1.postMessage({ id, script, context });
        }));
        return;
      }
      const entry = pending.get(data.id);
      if (!entry) return;
      clearTimeout(entry.timer); pending.delete(data.id);
      if (data.ok) entry.resolve(data.value);
      else entry.reject(new Error(data.error));
    };
    frame.contentWindow!.postMessage('callio:connect', '*', [channel.port2]);
  });
}
