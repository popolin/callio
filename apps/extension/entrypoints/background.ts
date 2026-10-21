export default defineBackground(() => {
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  browser.runtime.onMessage.addListener((rawMessage, sender, reply) => {
    const message: unknown = rawMessage;
    if (
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      message.type !== 'callio:open' ||
      !sender.tab?.id ||
      !/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+(?:[/?#]|$)/.test(sender.url ?? '')
    )
      return;
    // Invoke immediately while the content-script click's user gesture is active.
    browser.sidePanel.open({ tabId: sender.tab.id }).then(
      () => reply({ ok: true }),
      (error: Error) => reply({ error: error.message }),
    );
    return true;
  });
});
