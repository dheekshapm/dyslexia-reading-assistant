if (window.dyslexiaReaderLoaded) {
  // Already loaded, just ensure listeners are active (they persist)
  console.log("Dyslexia Reader already loaded.");
} else {
  window.dyslexiaReaderLoaded = true;

  // --- Initialization ---
  let rulerElement = null;

  // Inject base styles
  const styleParams = document.createElement('style');
  styleParams.textContent = `
  .dyslexia-mode {
    --dyslexia-font: 'Comic Sans MS', 'Chalkboard SE', 'Comic Neue', sans-serif !important; 
  }
  
  .dyslexia-mode p, .dyslexia-mode span, .dyslexia-mode h1, .dyslexia-mode h2, .dyslexia-mode h3, .dyslexia-mode li, .dyslexia-mode a {
    font-family: var(--dyslexia-font);
    line-height: var(--dyslexia-lh, 1.5) !important;
    letter-spacing: var(--dyslexia-ls, 0) !important;
    font-size: var(--dyslexia-fs) !important; 
  }
  
  .dyslexia-simplifying {
    opacity: 0.5;
    transition: opacity 0.3s;
  }

  /* Ruler */
  #dyslexia-ruler {
    position: fixed;
    left: 0;
    right: 0;
    height: 60px;
    background: rgba(255, 255, 0, 0.2);
    border-top: 2px solid rgba(0, 0, 0, 0.1);
    border-bottom: 2px solid rgba(0, 0, 0, 0.1);
    pointer-events: none;
    z-index: 999999;
    display: none;
    transform: translateY(-50%);
  }

  /* Themes */
  .dyslexia-theme-sepia body {
    background-color: #fdf6e3 !important;
    color: #586e75 !important;
  }
  .dyslexia-theme-dark body {
    background-color: #1a1a1a !important;
    color: #e5e5e5 !important;
  }
  
  /* TTS Highlight */
  .tts-highlight {
    background-color: #fff9c4 !important;
    color: #000 !important;
    font-weight: bold !important;
    border-radius: 2px;
    box-shadow: 0 0 0 2px #fff9c4; /* extensive highlight */
  }
`;
  document.head.appendChild(styleParams);

  // Add Ruler
  rulerElement = document.createElement('div');
  rulerElement.id = 'dyslexia-ruler';
  document.body.appendChild(rulerElement);

  document.addEventListener('mousemove', (e) => {
    if (rulerElement && rulerElement.style.display === 'block') {
      rulerElement.style.top = e.clientY + 'px';
    }
  });

  // --- State & Styling ---
  const state = {
    readerEnabled: false,
    rulerEnabled: false,
    fontSize: 16,
    lineHeight: 1.5,
    letterSpacing: 0,
    theme: 'default'
  };

  function applyState() {
    document.body.classList.toggle('dyslexia-mode', state.readerEnabled);

    if (state.readerEnabled) {
      document.documentElement.style.setProperty('--dyslexia-fs', state.fontSize + 'px');
      document.documentElement.style.setProperty('--dyslexia-lh', state.lineHeight);
      document.documentElement.style.setProperty('--dyslexia-ls', state.letterSpacing + 'px');
    }

    rulerElement.style.display = state.rulerEnabled ? 'block' : 'none';

    document.documentElement.classList.remove('dyslexia-theme-sepia', 'dyslexia-theme-dark');
    if (state.readerEnabled && state.theme !== 'default') {
      document.documentElement.classList.add(`dyslexia-theme-${state.theme}`);
    }
  }

  // --- Simplification Logic ---
  async function simplifyPage() {
    chrome.runtime.sendMessage({ action: "simplificationStatus", status: "Scanning page...", done: false });

    // 1. Find valid paragraphs
    const paragraphs = Array.from(document.querySelectorAll('p, li, h2, h3'))
      .filter(el => {
        const text = el.innerText.trim();
        // Only process sufficiently long and complex sentences
        return text.length > 60 && el.offsetParent !== null && !el.hasAttribute('data-simplified');
      });

    if (paragraphs.length === 0) {
      chrome.runtime.sendMessage({ action: "simplificationStatus", status: "No complex text found.", done: true });
      return;
    }

    // Visual feedback
    paragraphs.forEach(p => p.classList.add('dyslexia-simplifying'));
    chrome.runtime.sendMessage({ action: "simplificationStatus", status: `Simplifying ${paragraphs.length} paragraphs...`, done: false });

    // 2. Prepare batches (to avoid massive payloads)
    const BATCH_SIZE = 5;
    for (let i = 0; i < paragraphs.length; i += BATCH_SIZE) {
      const batch = paragraphs.slice(i, i + BATCH_SIZE);
      const texts = batch.map(p => p.innerText);

      try {
        const response = await fetch('http://localhost:8000/simplify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: texts })
        });

        if (!response.ok) throw new Error('Backend failed');

        const data = await response.json();
        const simplifiedTexts = data.simplified; // Expecting list of strings

        // 3. Replace text
        batch.forEach((el, idx) => {
          if (simplifiedTexts[idx] && simplifiedTexts[idx].length > 0) {
            // Keep original as title for reference?
            el.setAttribute('title', 'Original: ' + el.innerText);
            el.innerText = simplifiedTexts[idx];
            el.setAttribute('data-simplified', 'true');
            // Add a little indicator
            el.style.borderLeft = "3px solid #8b5cf6";
            el.style.paddingLeft = "8px";
          }
          el.classList.remove('dyslexia-simplifying');
        });

      } catch (err) {
        console.error("Batch simplification error:", err);
        batch.forEach(p => p.classList.remove('dyslexia-simplifying'));
      }
    }

    chrome.runtime.sendMessage({ action: "simplificationStatus", status: "Simplification complete!", done: true });
  }




  // --- TTS Manager ---
  class TTSManager {
    constructor() {
      // Initialize Speech Synthesis
      this.synth = window.speechSynthesis;
      this.utterance = null;

      // State management for queue and reading
      this.queue = [];
      this.currentIndex = 0;
      this.wordOffset = 0; // Where to start within the current element's text

      // Playback controls
      this.isPlaying = false;
      this.isPaused = false;

      // Highlighting
      this.currentHighlight = null;

      // Event listener for click-to-read functionality
      document.addEventListener('click', (e) => {
        if (!state.readerEnabled) return;

        // Find the block element clicked
        const target = e.target.closest('p, li, h1, h2, h3, h4, h5, h6');
        if (!target) return;

        // Ignore clicks within typical non-main content areas
        if (target.closest('nav, header, aside, footer, script, style')) return;

        // Calculate exact text offset within the container
        const clickOffset = this.getClickOffset(target, e.clientX, e.clientY);
        if (clickOffset !== null) {
          // Prevent natural clicks if they interfere, but generally allowing them is fine
          // e.preventDefault() is omitted to allow normal link navigation if desired

          this.stop();

          const text = target.textContent;
          // Snap back to the beginning of the clicked word
          let start = clickOffset;
          // Move backward as long as we don't encounter whitespace
          while (start > 0 && /\S/.test(text[start - 1])) {
            start--;
          }

          // Build queue and start reading from clicked element
          this.buildQueue();
          const targetIndex = this.queue.indexOf(target);
          if (targetIndex !== -1) {
            this.currentIndex = targetIndex;
            this.wordOffset = start;
            this.isPlaying = true;
            this.isPaused = false;

            setTimeout(() => this.speakNext(), 100);
          }
        }
      });
    }

    // Calculates the character index within the container's textContent from X/Y coordinates
    getClickOffset(container, x, y) {
      let range;
      if (document.caretRangeFromPoint) { // WebKit
        range = document.caretRangeFromPoint(x, y);
      } else if (document.caretPositionFromPoint) { // Firefox
        const pos = document.caretPositionFromPoint(x, y);
        if (pos) {
          range = document.createRange();
          range.setStart(pos.offsetNode, pos.offset);
        }
      }

      if (!range) return null;

      const textNode = range.startContainer;
      if (textNode.nodeType !== Node.TEXT_NODE) return null;

      // Walk through text nodes to find global offset inside container
      let offset = 0;
      const treeWalker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
      let currentNode = treeWalker.nextNode();

      while (currentNode) {
        if (currentNode === textNode) {
          return offset + range.startOffset;
        }
        offset += currentNode.nodeValue.length;
        currentNode = treeWalker.nextNode();
      }
      return null;
    }

    buildQueue() {
      // Find all heading and paragraph elements
      const elements = Array.from(document.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6'));

      this.queue = elements.filter(el => {
        // Check visibility
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;

        // Filter out typical non-main content areas
        if (el.closest('nav, header, aside, footer, script, style')) return false;

        // Check text content validity
        const text = el.textContent.trim();
        return text.length > 0;
      });
    }

    handleCommand(command) {
      console.log("TTS Command received:", command);
      switch (command) {
        case 'play':
          this.play();
          break;
        case 'pause':
          this.pause();
          break;
        case 'forward':
          this.forward();
          break;
        case 'stop':
          this.stop();
          break;
      }
    }

    play() {
      if (!state.readerEnabled) {
        console.warn("TTS: Dyslexia Reader is not enabled.");
        return;
      }

      console.log("TTS Play requested.");
      if (this.isPaused) {
        console.log("TTS Resuming.");
        this.resume();
        return;
      }

      // Stop previous instance
      this.stop();

      this.buildQueue();

      console.log(`TTS: Found ${this.queue.length} readable elements.`);

      if (this.queue.length === 0) {
        console.warn("TTS: No elements found.");
        return;
      }

      this.currentIndex = 0;
      this.wordOffset = 0;
      this.isPlaying = true;
      this.isPaused = false;
      setTimeout(() => this.speakNext(), 100);
    }

    speakNext() {
      if (this.currentIndex >= this.queue.length || !this.isPlaying) {
        this.stop();
        return;
      }

      const element = this.queue[this.currentIndex];
      // Scroll into view if needed
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });

      const fullText = element.textContent;
      const textToSpeak = fullText.substring(this.wordOffset || 0);

      // Skip empty or whitespace-only sections
      if (textToSpeak.trim().length === 0) {
        this.currentIndex++;
        this.wordOffset = 0;
        this.speakNext();
        return;
      }

      this.utterance = new SpeechSynthesisUtterance(textToSpeak);

      this.utterance.onboundary = (event) => {
        if (event.name === 'word') {
          // Add wordOffset to the index to account for any substring cuts
          const actualIndex = (this.wordOffset || 0) + event.charIndex;
          this.highlightWord(element, actualIndex, event.charLength);
        }
      };

      this.utterance.onend = () => {
        if (!this.isPlaying) return; // Ignore if stopped manually
        this.removeHighlight();
        this.currentIndex++;
        this.wordOffset = 0; // Reset for next element
        if (this.isPlaying && !this.isPaused) {
          // Small delay before reading the next paragraph
          setTimeout(() => this.speakNext(), 150);
        }
      };

      this.utterance.onerror = (e) => {
        if (!this.isPlaying) return; // Ignore if stopped manually
        console.error("TTS Error:", e);
        if (e.error !== 'canceled' && e.error !== 'interrupted') {
          this.removeHighlight();
          this.currentIndex++;
          this.wordOffset = 0;
          if (this.isPlaying && !this.isPaused) {
            setTimeout(() => this.speakNext(), 150);
          }
        }
      };

      console.log("Speaking:", textToSpeak.substring(0, 50) + "...");
      this.synth.speak(this.utterance);
    }

    pause() {
      if (this.isPlaying && !this.isPaused) {
        this.synth.pause();
        this.isPaused = true;
      }
    }

    resume() {
      if (this.isPlaying && this.isPaused) {
        this.synth.resume();
        this.isPaused = false;
      }
    }

    forward() {
      if (this.queue.length > 0 && this.isPlaying) {
        if (this.utterance) {
          this.utterance.onend = null;
          this.utterance.onerror = null;
        }
        this.synth.cancel();
        this.removeHighlight();
        this.currentIndex++;
        this.wordOffset = 0;
        this.isPaused = false;

        if (this.currentIndex < this.queue.length) {
          setTimeout(() => this.speakNext(), 100);
        } else {
          this.stop();
        }
      }
    }

    stop() {
      this.isPlaying = false;
      this.isPaused = false;
      if (this.utterance) {
        this.utterance.onend = null;
        this.utterance.onerror = null;
      }
      this.synth.cancel();
      this.removeHighlight();

      this.queue = [];
      this.currentIndex = 0;
      this.wordOffset = 0;
    }

    // --- Highlight Logic ---
    highlightWord(element, globalCharIndex, charLength) {
      this.removeHighlight();

      const treeWalker = document.createTreeWalker(
        element,
        NodeFilter.SHOW_TEXT,
        null,
        false
      );

      let currentNode = treeWalker.nextNode();
      let currentLength = 0;
      let targetNode = null;
      let targetOffset = 0;

      while (currentNode) {
        const nodeLen = currentNode.nodeValue.length;
        if (currentLength + nodeLen > globalCharIndex) {
          targetNode = currentNode;
          targetOffset = globalCharIndex - currentLength;
          break;
        }
        currentLength += nodeLen;
        currentNode = treeWalker.nextNode();
      }

      if (targetNode) {
        const range = document.createRange();

        // Ensure charLength doesn't overflow node boundaries
        let validCharLength = charLength;
        if (targetOffset + validCharLength > targetNode.nodeValue.length) {
          validCharLength = targetNode.nodeValue.length - targetOffset;
        }

        if (validCharLength > 0) {
          range.setStart(targetNode, targetOffset);
          range.setEnd(targetNode, targetOffset + validCharLength);

          const span = document.createElement('span');
          span.classList.add('tts-highlight');

          try {
            range.surroundContents(span);
            this.currentHighlight = span;
          } catch (e) {
            console.warn("Could not wrap word:", e);
          }
        }
      }
    }

    removeHighlight() {
      if (this.currentHighlight) {
        const parent = this.currentHighlight.parentNode;
        if (parent) {
          while (this.currentHighlight.firstChild) {
            parent.insertBefore(this.currentHighlight.firstChild, this.currentHighlight);
          }
          parent.removeChild(this.currentHighlight);
          parent.normalize();
        }
        this.currentHighlight = null;
      }
    }
  }

  const ttsManager = new TTSManager();

  // --- Message Listener ---
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'updateStyle') {
      state[request.key] = request.value;
      applyState();
      sendResponse({ success: true });
    }
    else if (request.action === 'simplifyPage') {
      sendResponse({ started: true });
      simplifyPage();
    }
    else if (request.action === 'tts') {
      ttsManager.handleCommand(request.command);
      sendResponse({ received: true });
    }
    return true;
  });

  // --- Initial Load ---
  chrome.storage.local.get(['readerEnabled', 'rulerEnabled', 'fontSize', 'lineHeight', 'letterSpacing', 'theme'], (res) => {
    if (res.readerEnabled !== undefined) state.readerEnabled = res.readerEnabled;
    if (res.rulerEnabled !== undefined) state.rulerEnabled = res.rulerEnabled;
    if (res.fontSize) state.fontSize = res.fontSize;
    if (res.lineHeight) state.lineHeight = res.lineHeight;
    if (res.letterSpacing) state.letterSpacing = res.letterSpacing;
    if (res.theme) state.theme = res.theme;
    applyState();
  });
}
