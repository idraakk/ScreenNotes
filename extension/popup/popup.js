const status = document.querySelector('#status');
const captureButtons = [document.querySelector('#frame'), document.querySelector('#snip')];
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const supported = /^https:\/\/(www|m)\.youtube\.com\/(watch(?:\?|$)|shorts\/)/.test(tab?.url || '');
status.textContent = supported ? 'On the video page, use Shift+S for a frame or Shift+U to snip. If Chrome asks for permission, use the buttons above.'
  : 'Open a YouTube video to start a capture.';
for (const button of captureButtons) {
  button.disabled = !supported;
  button.addEventListener('click', () => request({ type: 'popup-capture', mode: button.id }));
}
document.querySelector('#library').addEventListener('click', () => request({ type: 'open-library' }));
document.querySelector('#shortcuts').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});
for (const command of await chrome.commands.getAll()) {
  const key = document.querySelector(command.name === 'capture-frame' ? '#frame-key' : '#snip-key');
  if (command.shortcut) key.textContent = command.shortcut;
  else key.hidden = true;
}

async function request(message) {
  try {
    const result = await chrome.runtime.sendMessage(message);
    if (!result?.ok) throw new Error(result?.error || 'ScreenNotes is unavailable.');
    window.close();
  } catch (error) {
    status.textContent = error.message;
  }
}
