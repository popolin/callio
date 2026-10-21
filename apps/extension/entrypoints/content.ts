export default defineContentScript({
  matches: ['https://github.com/*/*/pull/*'],
  main() {
    if (!/^\/[^/]+\/[^/]+\/pull\/\d+(?:\/|$)/.test(location.pathname)) return;
    const button = document.createElement('button');
    button.textContent = 'Open Callio spike';
    button.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483647;padding:10px';
    button.addEventListener('click', () => {
      browser.runtime.sendMessage({ type: 'callio:open' }).then((result) => {
        if (result?.error) button.textContent = result.error;
      }).catch(() => { button.textContent = 'Reload page after extension reload'; });
    });
    document.documentElement.append(button);
  },
});
