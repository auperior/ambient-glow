// Keyboard shortcut + "off" badge.
const setBadge = (enabled) => {
  chrome.action.setBadgeText({ text: enabled === false ? 'off' : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#555555' });
};

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-glow') return;
  const { enabled = true } = await chrome.storage.local.get('enabled');
  await chrome.storage.local.set({ enabled: !enabled });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabled) setBadge(changes.enabled.newValue);
});

const refresh = async () => {
  const { enabled = true } = await chrome.storage.local.get('enabled');
  setBadge(enabled);
};
chrome.runtime.onStartup.addListener(refresh);
chrome.runtime.onInstalled.addListener(refresh);
