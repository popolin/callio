export type SandboxConsoleEvent = {
  level?: 'log' | 'info' | 'warn' | 'error' | 'debug';
  message?: string;
  timestamp?: number;
  clear?: boolean;
};
export type SandboxRunner = (
  script: string,
  context: unknown,
  onConsole?: (entry: SandboxConsoleEvent) => void,
) => Promise<unknown>;
export function connectSandbox(frame: HTMLIFrameElement): Promise<SandboxRunner> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const pending = new Map<
      string,
      {
        resolve: (value: unknown) => void;
        reject: (error: Error) => void;
        onConsole?: (entry: SandboxConsoleEvent) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    >();
    const readyTimer = setTimeout(() => reject(new Error('Sandbox failed to initialize')), 3000);
    channel.port1.onmessage = ({ data: raw }) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as Record<string, unknown>;
      if (data.ready) {
        clearTimeout(readyTimer);
        resolve(
          (script, context, onConsole) =>
            new Promise((resolve, reject) => {
              const id = crypto.randomUUID();
              const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error('Sandbox response timed out'));
              }, 2000);
              pending.set(id, { resolve, reject, timer, onConsole });
              channel.port1.postMessage({ id, script, context });
            }),
        );
        return;
      }
      if (typeof data.id !== 'string') return;
      const entry = pending.get(data.id);
      if (!entry) return;
      if (data.console && typeof data.console === 'object') {
        const consoleEvent = data.console as Record<string, unknown>;
        if (consoleEvent.clear === true) entry.onConsole?.({ clear: true });
        else if (
          ['log', 'info', 'warn', 'error', 'debug'].includes(String(consoleEvent.level)) &&
          typeof consoleEvent.message === 'string' &&
          typeof consoleEvent.timestamp === 'number'
        )
          entry.onConsole?.({
            level: consoleEvent.level as SandboxConsoleEvent['level'],
            message: consoleEvent.message.slice(0, 8000),
            timestamp: consoleEvent.timestamp,
          });
        return;
      }
      clearTimeout(entry.timer);
      pending.delete(data.id);
      if (data.ok === true) entry.resolve(data.value);
      else entry.reject(new Error(typeof data.error === 'string' ? data.error : 'Sandbox failed'));
    };
    frame.contentWindow!.postMessage('callio:connect', '*', [channel.port2]);
  });
}
