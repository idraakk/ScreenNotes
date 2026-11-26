(() => {
  const numbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const numeral = '(?:[1-9]\\d?|' + Object.keys(numbers).join('|') + ')';
  const command = new RegExp('\\b(?:heading\\s+(' + numeral + ')|pointer((?:[\\s,]+inside(?:[\\s,]+pointer)?)*)[\\s,]+('
    + numeral + ')|(?:bullet|new) point|new paragraph|new line)\\b[\\s,:.!?–—-]*', 'gi');
  const number = value => numbers[value.toLowerCase()] || Number(value);

  function topicKey(value) {
    return value.normalize('NFKD').toLowerCase().replace(/[\p{M}'’]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function savedTopic(spoken, topics) {
    const exact = spoken.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
    const exactMatch = topics.find(topic => topic.id === exact);
    if (exactMatch) return exactMatch;
    const key = topicKey(spoken);
    if (!key) return undefined;
    const matches = topics.filter(topic => topicKey(topic.name) === key);
    return matches.length === 1 ? matches[0] : undefined;
  }

  function matchTopic(alternatives, topics) {
    const primary = alternatives[0]?.trim().replace(/[.!?,]+$/, '').trim() || '';
    for (const spoken of alternatives) {
      const match = savedTopic(spoken, topics);
      if (match) return match.name;
    }
    return primary;
  }

  function formatTranscript(value, maxLength) {
    if (!value.match(command)) return value;
    const field = { value: '', maxLength: Infinity };
    noteWriter(field)(value);
    return field.value && field.value.length <= maxLength ? field.value : value;
  }

  function noteWriter(field) {
    let pending = '';
    let separator = '';
    let previous = field.value;

    return transcript => {
      if (field.value !== previous) pending = separator = '';
      const chunks = [];
      let offset = 0;
      for (const marker of transcript.matchAll(command)) {
        chunks.push(transcript.slice(offset, marker.index));
        chunks.push(marker);
        offset = marker.index + marker[0].length;
      }
      chunks.push(transcript.slice(offset));
      for (const chunk of chunks) {
        if (typeof chunk !== 'string') {
          const [text, heading, inside, position] = chunk;
          separator = text.toLowerCase().startsWith('new paragraph') ? '\n\n' : '\n';
          const depth = Math.min(8, (inside?.match(/\binside\b/gi) || []).length);
          pending = heading ? '#'.repeat(Math.min(6, number(heading))) + ' '
            : position ? '  '.repeat(depth) + number(position) + '. '
              : /^(?:bullet|new) point/i.test(text) ? '- ' : '';
          continue;
        }
        const spoken = chunk.trim();
        if (!spoken) continue;
        const end = field.value;
        const join = end ? separator || (/^[,.;:!?]/.test(spoken) || /\s$/.test(end) ? '' : ' ') : '';
        field.value = (end + join + pending + spoken).slice(0, field.maxLength);
        pending = separator = '';
      }
      previous = field.value;
    };
  }

  function speech({ Recognition, status, receive, activeChanged, failed }) {
    let current;
    let target;
    let session = true;
    let finishing;
    const errors = {
      'not-allowed': 'Microphone permission is blocked. Allow it in Chrome, then enable dictation again.',
      'service-not-allowed': 'Chrome’s recognition service is unavailable in this context.',
      'audio-capture': 'Chrome could not find an available microphone.',
      'no-speech': 'No speech heard. Select Enable dictation to try again.',
      network: 'Chrome could not reach its speech recognition service.'
    };

    function start(field) {
      if (!session || !field) return;
      const recognition = new Recognition();
      current = recognition;
      recognition.lang = /^en\b/i.test(navigator.language) ? navigator.language : 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = field === 'topic' ? 3 : 1;
      let receivedFinal = false;
      status('Starting microphone…');
      recognition.onstart = () => {
        if (current === recognition) status(field === 'topic' ? 'Listening for your topic label…' : 'Listening for your study note…');
      };
      recognition.onresult = event => {
        if (current !== recognition) return;
        const interim = [];
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            receivedFinal = true;
            receive(field, Array.from(result, item => item.transcript));
          } else if (result[0]?.transcript) interim.push(result[0].transcript.trim());
        }
        if (interim.length) status(interim.join(' '));
        else status(field === 'topic' ? 'Listening for your topic label…' : 'Listening for your study note…');
      };
      recognition.onerror = event => {
        if (current !== recognition || (event.error === 'aborted' && finishing)) return;
        if (target !== field && event.error === 'no-speech') return;
        target = undefined;
        activeChanged(false);
        failed();
        status(errors[event.error] || 'Dictation stopped. Select Enable dictation to try again.');
      };
      recognition.onend = () => {
        if (current !== recognition) return;
        current = undefined;
        if (finishing) { finishing(); return; }
        if (target && (target !== field || receivedFinal)) start(target);
        else if (target) {
          target = undefined;
          activeChanged(false);
          failed();
          status('Microphone stopped. Select Enable dictation to try again.');
        }
      };
      try { recognition.start(); }
      catch {
        current = target = undefined;
        activeChanged(false);
        failed();
        status('The microphone could not start. You can continue typing.');
      }
    }

    return {
      get active() { return Boolean(target); },
      use(field) {
        if (target === field) return;
        target = field;
        activeChanged(true);
        if (current) current.stop();
        else start(field);
      },
      stop() {
        const recognition = current;
        current = target = undefined;
        recognition?.abort();
        finishing?.();
        activeChanged(false);
        status('Dictation off.');
      },
      finish() {
        if (!current) return Promise.resolve();
        target = undefined;
        return new Promise(resolve => {
          const timer = setTimeout(() => {
            const recognition = current;
            current = undefined;
            recognition?.abort();
            finishing();
          }, 1100);
          finishing = () => {
            clearTimeout(timer);
            finishing = undefined;
            activeChanged(false);
            resolve();
          };
          current.stop();
        });
      },
      destroy() {
        session = false;
        this.stop();
      }
    };
  }

  globalThis.ScreenNotesDictation = { savedTopic, matchTopic, formatTranscript, noteWriter, speech };
})();
