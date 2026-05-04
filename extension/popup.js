document.addEventListener('DOMContentLoaded', () => {
  const toggleReader = document.getElementById('toggle-reader');
  const toggleRuler = document.getElementById('toggle-ruler');
  const fontSize = document.getElementById('font-size');
  const lineHeight = document.getElementById('line-height');
  const letterSpacing = document.getElementById('letter-spacing');
  const themeBtns = document.querySelectorAll('[data-theme]');
  const simplifyBtn = document.getElementById('simplify-btn');
  const status = document.getElementById('status');

  // Load saved settings
  chrome.storage.local.get([
    'readerEnabled',
    'rulerEnabled',
    'fontSize',
    'lineHeight',
    'letterSpacing',
    'theme'
  ], (result) => {
    if (result.readerEnabled !== undefined) toggleReader.checked = result.readerEnabled;
    if (result.rulerEnabled !== undefined) toggleRuler.checked = result.rulerEnabled;
    if (result.fontSize) fontSize.value = result.fontSize;
    if (result.lineHeight) lineHeight.value = result.lineHeight;
    if (result.letterSpacing) letterSpacing.value = result.letterSpacing;
  });

  function updateContentString(key, value) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, {
          action: 'updateStyle',
          key: key,
          value: value
        });
      }
    });
  }

  function saveAndApply(key, value) {
    const obj = {};
    obj[key] = value;
    chrome.storage.local.set(obj);
    updateContentString(key, value);
  }

  toggleReader.addEventListener('change', (e) => saveAndApply('readerEnabled', e.target.checked));
  toggleRuler.addEventListener('change', (e) => saveAndApply('rulerEnabled', e.target.checked));
  fontSize.addEventListener('input', (e) => saveAndApply('fontSize', e.target.value));
  lineHeight.addEventListener('input', (e) => saveAndApply('lineHeight', e.target.value));
  letterSpacing.addEventListener('input', (e) => saveAndApply('letterSpacing', e.target.value));

  themeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      saveAndApply('theme', btn.dataset.theme);
    });
  });

  // --- Helper: Ensure Content Script & Send Message ---
  function sendMessageWithInjection(message, callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        const tabId = tabs[0].id;

        // Always try to inject first to ensure script is present and updated
        chrome.scripting.executeScript({
          target: { tabId: tabId },
          files: ['content.js']
        }, () => {
          // Ignore "already exists" errors or permission warnings, just try sending the message
          if (chrome.runtime.lastError) {
            console.log("Injection warning:", chrome.runtime.lastError.message);
          }

          // Small delay to ensure initialization if it was just injected
          setTimeout(() => {
            chrome.tabs.sendMessage(tabId, message, (response) => {
              if (chrome.runtime.lastError) {
                console.error("Message error:", chrome.runtime.lastError);
                status.textContent = "Error: " + chrome.runtime.lastError.message;
              } else {
                if (callback) callback(response);
              }
            });
          }, 50);
        });
      }
    });
  }

  simplifyBtn.addEventListener('click', () => {
    status.textContent = "Requesting simplification...";
    simplifyBtn.disabled = true;

    sendMessageWithInjection({ action: 'simplifyPage' }, (response) => {
      status.textContent = "Simplification started...";
      setTimeout(() => { simplifyBtn.disabled = false; }, 2000);
    });
  });

  // Listen for status updates from content script
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "simplificationStatus") {
      status.textContent = request.status;
      if (request.done) simplifyBtn.disabled = false;
    }
  });

  // --- TTS Controls ---
  const ttsPlay = document.getElementById('tts-play');
  const ttsPause = document.getElementById('tts-pause');
  const ttsForward = document.getElementById('tts-forward');
  const ttsStop = document.getElementById('tts-stop');

  function sendTTSCommand(command) {
    sendMessageWithInjection({ action: 'tts', command: command }, (response) => {
      console.log("TTS Command sent:", command);
    });
  }

  ttsPlay.addEventListener('click', () => sendTTSCommand('play'));
  ttsPause.addEventListener('click', () => sendTTSCommand('pause'));
  ttsForward.addEventListener('click', () => sendTTSCommand('forward'));
  ttsStop.addEventListener('click', () => sendTTSCommand('stop'));
});
