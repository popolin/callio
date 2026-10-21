import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Callio — API Client',
    minimum_chrome_version: '116',
    permissions: [
      'sidePanel',
      'storage'
    ],
    host_permissions: [
      "http://localhost/*",
      "http://127.0.0.1/*",
      "https://postman-echo.com/*",
    ],
    // Declare eligibility for arbitrary APIs; Send requests only the chosen host.
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    action: {
      default_title: 'Open Callio'
    },
    sandbox: {
      pages: ['sandbox.html']
    },
    content_security_policy: {
      sandbox: "sandbox allow-scripts; script-src 'self' 'unsafe-eval'; worker-src blob:; child-src blob:; connect-src 'none'; default-src 'none'",
    },
  },
});
