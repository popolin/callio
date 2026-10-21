import React, { useRef, useState } from 'react';
import { execute, seedTokens, type Role, type RequestData } from '../../lib/spike';
import { connectSandbox } from '../../lib/sandbox';
import './style.css';

export function Phase0() {
  const runner = useRef<ReturnType<typeof connectSandbox> | null>(null);
  const [role, setRole] = useState<Role>('admin');
  const [output, setOutput] = useState(
    'Run the spike against Postman Echo with synthetic credentials.',
  );
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      await seedTokens(browser.storage.session);
      if (!runner.current) throw new Error('Sandbox not ready');
      const sandbox = await runner.current;
      const request = (await sandbox(
        `context.headers['X-Callio-Script'] = 'pre-request'; return context;`,
        {
          url: 'https://postman-echo.com/post',
          headers: { 'X-Callio-Spike': 'phase-0' },
          body: { message: 'Hello from Callio', role },
        },
      )) as RequestData;
      const response = await execute(request, role, browser.storage.session);
      const result = await sandbox(
        `return {
        status: context.status,
        body: context.body,
        assertions: {
          statusOk: context.status === 200,
          payloadEchoed: context.body.json?.message === 'Hello from Callio' && context.body.json?.role === context.role,
          tokenEchoed: context.body.headers?.authorization === 'Bearer synthetic-' + context.role,
          customHeaderEchoed: context.body.headers?.['x-callio-spike'] === 'phase-0',
          preRequestRan: context.body.headers?.['x-callio-script'] === 'pre-request',
          chromeUnavailable: typeof chrome === 'undefined' || !chrome.runtime,
        },
      };`,
        { ...response, role },
      );
      setOutput(JSON.stringify(result, null, 2));
    } catch (error) {
      setOutput(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main>
      <h1>Callio · Phase 0</h1>
      <p>Technical feasibility spike · synthetic credentials only</p>
      <label>
        Token role{' '}
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="admin">Admin</option>
          <option value="customer">Customer</option>
        </select>
      </label>
      <button
        disabled={busy}
        onClick={() => {
          void run();
        }}
      >
        {busy ? 'Running…' : 'Run pre → HTTP → post'}
      </button>
      <pre aria-live="polite">{output}</pre>
      <iframe
        hidden
        title="Isolated script sandbox"
        src="/sandbox.html"
        onLoad={(e) => {
          runner.current = connectSandbox(e.currentTarget);
          void runner.current.catch(() => undefined);
        }}
      />
    </main>
  );
}
