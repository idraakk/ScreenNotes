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

  const ordinalWords = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  const orderCue = /\b(first(?:ly)?|second(?:ly)?|third(?:ly)?|fourth(?:ly)?|fifth|sixth|seventh|eighth|ninth|tenth|finally|lastly)\b[\s,.:–—-]*/gi;
  const modifiedNoun = /^(?:law|time|year|day|week|order|derivative|attempt|edition|century|generation|person|place|semester|degree|half)s?\b/i;
  const sectionCue = /(?:^|(?<=[.!?])\s+)(?:(definition(?: of [\p{L}\p{N}'’ -]{1,44})?|examples?|key (?:idea|takeaway)|summary|in summary|for example)\s*[:,]\s+|(?:the\s+)?(main idea|key idea|key takeaway)\s+is(?:\s+that)?\s+|(to sum up)[,\s]+)/giu;
  const sentenceSplitter = new Intl.Segmenter('en', { granularity: 'sentence' });
  const stopWords = new Set('about above after also and been before being both came come could does down each from have here into just like made make many more most much must only onto other over same said some such than that them then there these they this those through thus under upon very were what when where which while will with would your'.split(' '));

  function wordsIn(text) {
    return new Set((text.toLowerCase().match(/[a-z]{4,}/g) || [])
      .filter(word => !stopWords.has(word)).map(word => word.replace(/(?:ing|ed|s)$/, '')));
  }

  function shared(a, b) {
    return [...a].filter(word => b.has(word)).length;
  }

  function splitByTopic(text) {
    const sentences = [...sentenceSplitter.segment(text)].map(({ segment }) => segment.trim());
    const split = [];
    let start = 0;
    for (let cut = 3; cut <= sentences.length - 3; cut++) {
      if (cut - start < 3) continue;
      const before = sentences.slice(cut - 3, cut);
      const after = sentences.slice(cut, cut + 3);
      const left = wordsIn(before.join(' '));
      const right = wordsIn(after.join(' '));
      if (left.size < 8 || right.size < 8 || shared(left, right) / Math.min(left.size, right.size) > .12) continue;
      const repeats = group => shared(wordsIn(group[0]), wordsIn(group.slice(1).join(' ')))
        + shared(wordsIn(group[1]), wordsIn(group[2]));
      if (repeats(before) < 2 || repeats(after) < 2) continue;
      split.push(sentences.slice(start, cut).join(' '));
      start = cut;
    }
    return split.length ? [...split, sentences.slice(start).join(' ')].join('\n\n') : text;
  }

  function listParts(text) {
    return text.split(/,\s*(?:and\s+)?|\s+and\s+/i).map(part => part.trim());
  }

  function nestedItems(text) {
    const included = text.match(/^(.+\b(?:has|contains|includes|consists of)\s+(\w+)\s+[^:!?\n]{0,45}):\s*(.+)$/i);
    if (!included) return text;
    const items = listParts(included[3]);
    if (items.length < 2 || items.length !== number(included[2]) || items.some(item => !item || /[.!?]\s+/.test(item))) return text;
    return included[1] + ':\n' + items.map(item => '  - ' + item).join('\n');
  }

  function numberedList(intro, items) {
    const cleanIntro = intro.trim().replace(/[,.:;]+$/, '');
    const heading = cleanIntro && cleanIntro.length <= 100 && !/[.?!]\s+/.test(cleanIntro);
    return [heading ? '# ' + cleanIntro + ':' : intro.trim(), ...items.map((item, index) => (index + 1) + '. ' + nestedItems(item))]
      .filter(Boolean).join('\n');
  }

  function inferredList(text) {
    const cardinal = new RegExp('(?:^|[.!?;:]\\s+|,\\s+)(' + numeral + ')[,.)]\\s+', 'gi');
    const counters = [...text.matchAll(cardinal)];
    if (counters.length >= 3 && counters.every((marker, index) => number(marker[1]) === index + 1)) {
      const title = text.slice(0, counters[0].index).trim();
      const items = counters.map((marker, index) => text.slice(marker.index + marker[0].length,
        counters[index + 1]?.index).trim());
      if (items.every(item => /\p{L}/u.test(item)) && (!title || /\b(?:points?|types?|parts?|layers?|stages?|steps?|reasons?|examples?)\b/i.test(title))) {
        return numberedList(title, items);
      }
    }

    const leadCount = text.match(new RegExp('^((?:there are|we have|the following)\\s+(' + numeral
      + ')\\s+(?:points?|types?|parts?|layers?|stages?|steps?|reasons?|examples?))\\b', 'i'));
    if (leadCount && number(leadCount[2]) >= 3) {
      const list = text.slice(leadCount[0].length).trim().replace(/^[:,.]\s*/, '');
      const plainCounters = [...list.matchAll(new RegExp('\\b(' + numeral + ')\\s+', 'gi'))];
      if (plainCounters.length === number(leadCount[2]) && plainCounters[0].index === 0
        && plainCounters.every((cue, index) => number(cue[1]) === index + 1)) {
        const items = plainCounters.map((cue, index) =>
          list.slice(cue.index + cue[0].length, plainCounters[index + 1]?.index).trim());
        if (items.every(item => /^\p{L}/u.test(item) && !/^(?:of|and|or|to|times|degrees|meters|minutes)\b/i.test(item))) {
          return numberedList(leadCount[1], items);
        }
      }
    }

    const cues = [...text.matchAll(orderCue)].filter(cue => !modifiedNoun.test(text.slice(cue.index + cue[0].length)));
    const first = cues.findIndex(cue => /^first(?:ly)?$/i.test(cue[1]));
    const sequence = first < 0 ? [] : cues.slice(first);
    if (first >= 0 && sequence.length >= 2) {
      const lead = text.slice(0, sequence[0].index).trim();
      const items = sequence.map((cue, index) => text.slice(cue.index + cue[0].length, sequence[index + 1]?.index).trim());
      const ordered = sequence.every((cue, index) => {
        const term = cue[1].toLowerCase().replace(/ly$/, '');
        return term === ordinalWords[index] || (index === sequence.length - 1 && /^(?:finally|lastly)$/i.test(cue[1]));
      });
      if (ordered && items.every(item => /\p{L}/u.test(item))
        && (!lead || /[:.!?]$/.test(lead) || /\b(?:steps?|points?|types?|parts?|reasons?|layers?|stages?|examples?)\b/i.test(lead))) {
        return numberedList(lead, items);
      }
    }

    const counted = text.match(/^((?:there are|the|we (?:need|have)|(?:it )?(?:includes|consists of))\s+(\w+)\b[^:!?\n]{0,75})\s*:\s*(.+)$/i);
    if (counted && /\b(?:examples?|types?|parts?|layers?|components?|steps?|points?|reasons?|stages?)\b/i.test(counted[1])) {
      const parts = listParts(counted[3]);
      if (parts.length >= 2 && parts.length === number(counted[2]) && parts.every(part => part.trim() && !/[.!?]\s+/.test(part))) {
        return numberedList(counted[1], parts);
      }
    }

    const procedure = text.match(/^(start by\s+.+?)\s*[,.;]?\s+then\s+(.+?)\s*[,.;]?\s+(?:and\s+)?finally\s+(.+)$/i);
    if (procedure) return numberedList('', procedure.slice(1));

    const bullets = text.match(/^(.{3,90}\b(?:include|includes|such as|consists of))\s*:\s*(.+)$/i);
    if (bullets) {
      const items = listParts(bullets[2]);
      if (items.length >= 3 && items.every(item => /^\p{L}/u.test(item) && !/[.!?]\s+/.test(item))) {
        return '# ' + bullets[1] + ':\n' + items.map(item => '- ' + item).join('\n');
      }
    }
    return splitByTopic(text);
  }

  function formatDictatedNote(value) {
    const cleaned = value.trim().replace(/^(?:(?:um+|uh+|erm)[,\s]+)+/i, '');
    if (!cleaned) return '';
    const explicit = formatTranscript(cleaned, Infinity);
    if (explicit !== cleaned) return explicit;

    const sections = [];
    let offset = 0;
    for (const cue of cleaned.matchAll(sectionCue)) {
      const preceding = cleaned.slice(offset, cue.index).trim();
      if (preceding) sections.push(inferredList(preceding));
      const heading = cue[1] || cue[2] || cue[3];
      const name = /^for example$/i.test(heading) ? 'Example' : /^(?:in summary|to sum up)$/i.test(heading) ? 'Summary' : heading;
      sections.push('## ' + name);
      offset = cue.index + cue[0].length;
    }
    const remainder = cleaned.slice(offset).trim();
    if (remainder) sections.push(inferredList(remainder));
    return polishNote(sections.join('\n\n'));
  }

  globalThis.ScreenNotesDictation = { savedTopic, matchTopic, formatTranscript, formatQuestion, polishNote, formatDictatedNote };
})();
