const allow = document.querySelector('#allow');
const status = document.querySelector('#status');
allow.addEventListener('click', async () => {
  allow.disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(track => track.stop());
    status.textContent = 'Microphone ready. Return to your YouTube tab. Dictation will start in the capture editor.';
  } catch {
    status.textContent = 'Chrome could not access your microphone. Check microphone permissions and your selected input device, then try again.';
    allow.disabled = false;
  }
});
