(() => {
  const numbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const numeral = '(?:[1-9]\\d?|' + Object.keys(numbers).join('|') + ')';
  const command = new RegExp('\\b(?:heading\\s+(' + numeral + ')|(?:pointer|(?<!zero )(?<!zero, )point)((?:[\\s,]+inside(?:[\\s,]+pointer)?)*)[\\s,]+('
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

  function listMarkers(transcript) {
    const pattern = new RegExp('(?:^|(?<=\\s))(?:(?:0\\s*\\.\\s*)|(?:zero[\\s,]+(?:dot|point)[\\s,]+))('
      + numeral + ')(?!\\.\\d|\\d)\\b(?=[\\s.,:;–—-]+[\\p{L}])', 'giu');
    const markers = [...transcript.matchAll(pattern)];
    if (markers.length < 2 || number(markers[0][1]) !== 1
      || markers.some((marker, index) => index && number(marker[1]) <= number(markers[index - 1][1]))) return transcript;
    const items = markers.map((marker, index) => transcript.slice(marker.index + marker[0].length,
      markers[index + 1]?.index).trim().replace(/^[.,:;–—-]+\s*/, ''));
    if (items.some(item => /^(?:mm|cm|m|kg|g|mg|km|ms|s|hz|volts?|met(?:er|re)s?|degrees?|percent)\b/i.test(item))
      || items.slice(0, -1).some(item => /\b(?:and|to|or)$/i.test(item))) return transcript;
    const intro = transcript.slice(0, markers[0].index).trim().replace(/[:;–—]+$/, '').trimEnd();
    const title = intro && intro.length <= 100 && !/[!?\n]$/.test(intro) && !intro.includes('\n')
      && !intro.startsWith('#') ? 'heading one ' + intro.replace(/\.$/, '') : intro;
    return [title, ...items.map((item, index) => 'pointer ' + number(markers[index][1]) + ' ' + item)]
      .filter(Boolean).join(' ');
  }

  const acronyms = /\b(?:osi|tcp|udp|ip|http|https|dns|dhcp|api|cpu|gpu|ram|rom|html|css|sql|usb|lan|wan|url|vpn|ieee)\b/gi;
  const spokenMarks = {
    comma: ',', colon: ':', semicolon: ';', period: '.', 'full stop': '.',
    'question mark': '?', 'exclamation mark': '!', 'exclamation point': '!'
  };
  const markPattern = /\b(?:(?:insert\s+)(full stop|question mark|exclamation mark|exclamation point|comma|colon|semicolon|period)|(full stop|question mark|exclamation mark|exclamation point)|(?:comma)(?=\s+(?!is\b|means\b|after\b|before\b|between\b|separates?\b|and\s+colon\b)))[.,!?;:]?/gi;

  function capitalize(value) {
    if (/^(?:[a-z]\s*[=≈<>≤≥+*/^]|[a-z]\([a-z]\)\s*=)/.test(value)) return value;
    return value.replace(/^([^\p{L}\p{N}]*)(\p{Ll}[\p{L}\p{M}]*)/u, (match, prefix, word) =>
      /\p{Lu}/u.test(word) ? match : prefix + word[0].toUpperCase() + word.slice(1));
  }

  function polishLine(value, endMark) {
    const protectedText = [];
    const preserve = /`[^`\n]+`|(?:https?:\/\/|www\.)[^\s]+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi;
    const clean = value.replace(preserve, token => '\uE000' + (protectedText.push(token) - 1) + '\uE001');
    let text = clean.replace(markPattern, (_, explicit, other) => spokenMarks[(explicit || other || 'comma').toLowerCase()])
      .replace(/\bi(?=['’](?:m|ve|ll|d)\b|\s+(?:am|have|will|can|think|want|need|was|would|should|see|know|mean|use|add)\b)/gi, 'I')
      .replace(/\b(for example|for instance)(?=\s+\p{L})/giu, '$1,').replace(acronyms, term => term.toUpperCase())
      .replace(/\s+([,.;:!?])/g, '$1').replace(/([,;:!?])(?=\p{L})/gu, '$1 ').trimEnd();
    // Keep decimals, URLs, existing punctuation, and mixed-case identifiers intact.
    text = capitalize(text).replace(/([.!?]\s+)(\p{Ll}[\p{L}\p{M}]*)/gu, (match, boundary, word, offset) =>
      /\b(?:e\.g|i\.e|etc|vs|fig|dr|mr|ms)$/i.test(text.slice(0, offset))
        ? match : boundary + capitalize(word));
    if (endMark && /[\p{L}\p{N}\])"”']$/u.test(text)) text += endMark;
    return text.replace(/\uE000(\d+)\uE001/g, (_, index) => protectedText[Number(index)]);
  }

  function polishNote(value, defaultPunctuation = true) {
    const lines = value.split('\n');
    const lineType = /^(\s*)(?:(#{1,6}|-|\d{1,2}\.) )?(.+)$/;
    return lines.map((line, index) => {
      const match = line.match(lineType);
      if (!match) return line;
      const [, indent, marker, point] = match;
      const next = lines[index + 1]?.match(lineType);
      const heading = marker?.startsWith('#');
      const introduces = next?.[2] && !next[2].startsWith('#')
        && (heading || (marker && next[1].length > indent.length));
      let text = polishLine(point, defaultPunctuation && !heading ? '.' : '');
      if (introduces && !/[!?:;]$/.test(text)) text = text.replace(/\.$/, '') + ':';
      return indent + (marker ? marker + ' ' : '') + text;
    }).join('\n');
  }

  function formatQuestion(value) {
    const question = /^(?:who|what|when|where|why|how|which|is|are|can|does|do|did|would|should|will)\b/i.test(value);
    const text = polishLine(value, question ? '?' : '');
    return question ? text.replace(/(?<=[\p{L}\p{N}\])])\.$/u, '?') : text;
  }

  function formatTranscript(value, maxLength) {
    const hasCommands = listMarkers(value).match(command);
    if (!hasCommands) return value;
    const field = { value: '', maxLength: Infinity };
    noteWriter(field)(value);
    const formatted = polishNote(field.value);
    return formatted && formatted.length <= maxLength ? formatted : value;
  }

  function noteWriter(field) {
    let pending = '';
    let separator = '';
    let previous = field.value;

    return transcript => {
      transcript = listMarkers(transcript);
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

  globalThis.ScreenNotesDictation = { savedTopic, matchTopic, formatTranscript, formatQuestion, polishNote, noteWriter, speech };
})();
