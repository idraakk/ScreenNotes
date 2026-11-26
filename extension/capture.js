(() => {
  let editor;
  let capturing = false;
  let toast;
  let toastTimer;
  const dictation = globalThis.ScreenNotesDictation;

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host { all: initial; color-scheme: light; }
    * { box-sizing: border-box; }
    .scrim, .toast { position: fixed; z-index: 2147483647; font: 16px/1.48 system-ui,sans-serif; color: #233a2d; }
    .scrim { inset: 0; background: #10251fbb; display: grid; place-items: center; padding: 16px; }
    form { width: min(100%, 1030px); max-height: calc(100vh - 32px); overflow: hidden; border: 1px solid #c4caba;
      display: grid; grid-template-rows: auto minmax(0, 1fr) auto; border-radius: 18px;
      padding: clamp(16px, 2.3vw, 26px); background: #f8f5e9; box-shadow: 0 20px 70px #0009; }
    header, footer, .tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    h2 { font-size: 29px; line-height: 1.2; letter-spacing: -.025em; margin: 0; }
    header button, .primary { margin-left: auto; }
    p { margin: 4px 0 12px; color: #536457; overflow-wrap: anywhere; }
    button, input, textarea, select { font: inherit; }
    button { cursor: pointer; background: #fffdf6; color: #233a2d; border: 1px solid #b9c4b5;
      border-radius: 8px; padding: 7px 11px; }
    button:disabled { opacity: .6; cursor: wait; }
    :focus-visible { outline: 2px solid #397e68; outline-offset: 2px; }
    .primary { background: #215740; color: #ffffff; border-color: #215740; font-weight: 700; }
    .editor-scroll { overflow: auto; overscroll-behavior: contain; margin-inline: -5px; padding: 5px; }
    .composer { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
      grid-template-areas: "preview fields" "options fields"; grid-template-rows: auto 1fr; align-items: start; gap: 12px 20px; }
    .preview { grid-area: preview; min-width: 0; background: #233a2e; border: 1px solid #bdc6b9; border-radius: 12px; padding: 10px; }
    .capture-fields { grid-area: fields; min-width: 0; }
    .stage { position: relative; width: fit-content; margin: 0 auto 8px; overflow: hidden; background: #14221d; border-radius: 7px; }
    .stage img { display: block; width: auto; height: auto; max-height: 50vh; max-width: 100%; }
    .crop { touch-action: none; cursor: crosshair; user-select: none; }
    .selection { position: absolute; pointer-events: none; border: 2px solid #215740; box-shadow: 0 0 0 120vmax #17131e9e; }
    [hidden] { display: none !important; }
    label { display: block; margin-top: 10px; color: #24382a; font-weight: 600; }
    label span { color: #536457; font-weight: 400; }
    input, textarea, select { width: 100%; background: #fffef8; color: #233a2d; border: 1px solid #b6c2b4;
      border-radius: 8px; padding: 8px 10px; margin-top: 4px; }
    input::placeholder, textarea::placeholder { color: #68746a; }
    textarea { resize: vertical; min-height: 104px; }
    .topic-panel { background: #e5ebdb; border: 1px solid #c0cbb8; border-radius: 11px; padding: 11px; }
    .topic-row > label { margin-top: 0; }
    .topic-entry { display: flex; align-items: end; gap: 7px; }
    .topic-entry label { flex: 1; min-width: 0; margin: 0; }
    .topic-entry button { font-size: 14px; }
    .topic-help, .crop-tip { color: #546454; margin: 6px 0 0; font-size: 14px; }
    .topic-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 7px; margin-top: 8px; }
    .topic-row label, .topic-row button { font-size: 14px; }
    .topic-row button { padding: 8px; }
    .remove { border-top: 1px solid #bec9bb; margin-top: 8px; padding-top: 8px; }
    .remove p { font-size: 14px; margin-bottom: 8px; }
    .remove button + button { margin-left: 7px; }
    .remove .danger { color: #943224; }
    details { margin-top: 10px; color: #485b4a; }
    summary { cursor: pointer; }
    .capture-options { grid-area: options; margin: 0; min-width: 0; border: 1px solid #bdc6b9;
      border-radius: 11px; padding: 10px 12px; background: #f6f3e8; }
    .capture-options > summary { font-weight: 650; color: #24382a; }
    .tag-field { border: 0; padding: 0; margin: 12px 0 0; min-width: 0; }
    .tag-field legend { padding: 0; font-weight: 650; color: #24382a; }
    .tag-choices { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .tag-choices button { padding: 5px 9px; font-size: 14px; border-radius: 7px; }
    .tag-choices button[aria-pressed="true"] { color: #fffef9; background: #345d48; border-color: #345d48; }
    .tag-choices .checkmark { display: inline-block; width: 1em; }
    .tag-field details { font-size: 14px; }
    .board-options { margin: 0 0 11px; border: 1px solid #c4caba; border-radius: 10px; padding: 9px 10px; background: #f6f3e8; }
    .earlier img { display: block; width: auto; max-width: 100%; max-height: 23vh; margin: 8px auto 0; border: 1px solid #b6c2b4; border-radius: 6px; }
    .check { display: flex; gap: 7px; align-items: center; }
    .check input { width: auto; margin: 0; accent-color: #215740; }
    .save-hint { font: 13px ui-monospace, monospace; color: #546454; }
    .coords { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
    .coords label { min-width: 0; font-size: 12px; }
    footer { margin-top: 16px; padding-top: 13px; border-top: 1px solid #ccd1c4; }
    .error { color: #a12e24; margin: 5px 0; }
    .toast { right: 18px; bottom: 22px; background: #f4f2e5; border: 1px solid #708877;
      border-radius: 10px; padding: 12px 16px; max-width: min(420px, 90vw); }
    form { padding:0; width:min(100%,1120px); border-radius:10px; }
    .capture-heading { padding:16px 24px 13px; background:#203e32; border-bottom:3px solid #cfa45b; }
    h2 { color:#fff9e8; font:normal 32px/1.1 Cambria,Georgia,serif; }
    .capture-heading p { margin:6px 0 0; color:#dbe6d9; }
    .capture-heading button { color:#fff9e8; border-color:#788f7e; background:transparent; }
    .editor-scroll { margin:0; padding:18px 24px; }
    .preview { border-radius:6px; padding:10px; }
    .preview .crop-tip,.preview label { color:#f1f3e4; }
    .capture-options { border-width:1px 0 0; border-radius:0; padding:12px 0; }
    .topic-panel { padding:14px; border-radius:6px; }
    .board-options { margin:14px 0 0; }
    .capture-fields textarea { min-height:150px; padding:10px 12px; line-height:26px;
      background:repeating-linear-gradient(to bottom,#fffdf4 0 25px,#e4e7db 25px 26px) 0 11px; }
    footer { margin:0; padding:10px 24px; background:#efefe3; }
    .error { margin-inline:24px; }
    .primary { padding:9px 22px; }
    .voice-bar { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; }
    .voice-bar button { font-size:14px; font-weight:650; }
    .voice-meter { display:inline-flex; align-items:center; gap:3px; height:20px; padding-inline:2px; color:#23654b; }
    .voice-meter i { width:3px; height:12px; border-radius:3px; background:currentColor; transform-origin:center; }
    .voice-meter i:nth-child(2) { height:18px; animation-delay:120ms; }
    .voice-meter i:nth-child(3) { animation-delay:240ms; }
    .voice-draft { margin:7px 0 0; padding:7px 10px; border-left:3px solid #7da38b; background:#e8eee3; color:#293f33; }
    .voice-draft[data-settled="true"] { border-color:#376b51; }
    .voice-draft-title { font-size:11px; font-weight:700; letter-spacing:.03em; }
    .voice-draft-text { margin:2px 0 0; font-size:14px; line-height:1.45; white-space:pre-wrap; max-height:6.2em; overflow:auto; }
    @media (prefers-reduced-motion:no-preference) {
      .voice-meter i { animation:voice-wave 800ms ease-in-out infinite alternate; }
      @keyframes voice-wave { 0%,100% { transform:scaleY(.45); } 50% { transform:scaleY(1); } }
      .voice-draft[data-settled="false"] .voice-draft-text::after {
        content:''; display:inline-block; width:2px; height:.9em; margin-left:3px; background:#23654b;
        animation:voice-caret 900ms steps(1,end) infinite;
      }
      @keyframes voice-caret { 50% { opacity:0; } }
    }
    .voice-status { margin:0; font-size:13px; color:#41594b; overflow-wrap:anywhere; }
    .voice-help { margin:4px 0 12px; font-size:14px; }
    .voice-help p { margin:5px 0; }
    .selection { border-color:#ffe195; }
    @media (prefers-reduced-motion:no-preference) {
      form { animation:appear .18s ease-out; }
      @keyframes appear { from { transform:translateY(6px); } }
    }
    @media (max-width: 650px) {
      .composer { grid-template-columns: minmax(0, 1fr); grid-template-areas: "preview" "options" "fields"; grid-template-rows: auto; gap: 12px; }
      .stage img { max-height: 30vh; }
    }
  `);

  function element(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  }

  function mount(node) {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    root.adoptedStyleSheets = [sheet];
    root.append(node);
    (document.fullscreenElement || document.documentElement).append(host);
    return { host, root };
  }

  function notify(message) {
    clearTimeout(toastTimer);
    toast?.remove();
    const item = mount(element('div', { class: 'toast', role: 'status' }, message)).host;
    toast = item;
    toastTimer = setTimeout(() => item.remove(), 4300);
  }

  async function send(message) {
    const result = await chrome.runtime.sendMessage(message);
    if (!result?.ok) throw new Error(result?.error || 'ScreenNotes is unavailable. Reload this tab and try again.');
    return result.value;
  }

  function readChapters(watch, duration) {
    if (!Number.isFinite(duration)) return [];
    const seconds = stamp => stamp.split(':').reduce((total, part) => total * 60 + Number(part), 0);
    const valid = entries => entries.length >= 3 && entries[0].time === 0
      && entries.every(({ time, title }, index) => title && Number.isFinite(time)
        && (entries[index + 1]?.time ?? duration) - time >= 10);
    const panel = [...watch.querySelectorAll('ytd-macro-markers-list-item-renderer')].map(row => ({
      time: seconds(row.querySelector('#time')?.textContent.trim() || 'invalid'),
      title: row.querySelector('#title')?.textContent.trim().slice(0, 180)
    }));
    if (valid(panel)) return panel;
    const description = watch.querySelector('ytd-watch-metadata #description-inline-expander, #description yt-attributed-string, ytm-expandable-video-description-body-renderer');
    const entries = [];
    for (const line of (description?.textContent || '').split(/\r?\n/)) {
      const match = line.trim().match(/^(\d{1,3}(?::[0-5]\d){1,2})\s*[-–—|:)]?\s+(.+)$/);
      if (match) entries.push({ time: seconds(match[1]), title: match[2].trim().slice(0, 180) });
    }
    return valid(entries) ? entries : [];
  }

  function source(video, player) {
    const url = new URL(location.href);
    const short = /^\/shorts\/([\w-]{11})/.exec(url.pathname);
    const videoId = (url.pathname === '/watch' && url.searchParams.get('v')) || short?.[1];
    if (!/^[\w-]{11}$/.test(videoId || '') || !video || video.readyState < 2 || !video.videoWidth) {
      throw new Error('Open a YouTube video and wait for it to load.');
    }
    if (player?.matches('.ad-showing, .ad-interrupting')) throw new Error('Wait for the ad to finish before capturing.');
    const text = selectors => document.querySelector(selectors)?.textContent.trim() || '';
    const meta = name => document.querySelector(`meta[itemprop="${name}"]`)?.content || '';
    const watch = document.querySelector('ytd-watch-flexy');
    const watchId = watch?.getAttribute('video-id');
    if (url.pathname === '/watch' && watchId && watchId !== videoId) {
      throw new Error('Wait for the new video to load before capturing.');
    }
    const playlistId = url.searchParams.get('list') || '';
    const panel = [...document.querySelectorAll('ytd-playlist-panel-renderer, ytm-playlist-panel-renderer')]
      .find(node => !node.hidden && node.getClientRects().length > 0);
    const panelLink = playlistId && [...(panel?.querySelectorAll('a[href*="list="]') || [])]
      .find(link => {
        const target = new URL(link.href, location.href);
        return target.pathname === '/playlist' && target.searchParams.get('list') === playlistId;
      });
    const playlistTitle = playlistId && panelLink
      ? (panel.querySelector('#title, .playlist-title')?.textContent.trim() || panelLink.textContent.trim())
      : '';
    const currentItem = panelLink && panel.querySelector('[selected] a[href*="index="], [aria-current="true"] a[href*="index="]');
    const panelIndex = currentItem ? new URL(currentItem.href, location.href).searchParams.get('index') : null;
    return {
      videoId,
      videoTitle: (short
        ? text('ytd-reel-video-renderer[is-active] h2, ytd-reel-video-renderer[is-active] #video-title')
        : text('ytd-watch-metadata h1 yt-formatted-string, ytd-video-primary-info-renderer h1, ytm-slim-video-metadata-renderer h2'))
        || document.title.replace(/\s*-\s*YouTube\s*$/, '').trim() || meta('name'),
      channel: short ? '' : text('ytd-watch-metadata #owner #channel-name a, ytd-video-owner-renderer #channel-name a, ytm-slim-owner-renderer .yt-core-attributed-string'),
      playlistId,
      playlistTitle,
      playlistIndex: Number(url.searchParams.get('index') || panelIndex) || null,
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      chapters: short ? [] : readChapters(watch || document, video.duration),
      time: video.currentTime,
      createdAt: Date.now()
    };
  }

  function renderFrame(image, crop) {
    const width = image.videoWidth || image.naturalWidth;
    const height = image.videoHeight || image.naturalHeight;
    const x = Math.min(width - 1, Math.round(width * crop.left / 100));
    const y = Math.min(height - 1, Math.round(height * crop.top / 100));
    const w = Math.max(1, Math.round(width * (crop.left + crop.width) / 100) - x);
    const h = Math.max(1, Math.round(height * (crop.top + crop.height) / 100) - y);
    const scale = Math.min(1, 1920 / w, 1920 / h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d').drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.94);
  }

  const fullFrame = { left: 0, top: 0, width: 100, height: 100 };

  async function capture(mode) {
    if (editor || capturing) return;
    clearTimeout(toastTimer);
    toast?.remove();
    toast = undefined;
    capturing = true;
    const origin = location.href;
    try {
      const player = document.querySelector('ytd-reel-video-renderer[is-active] #movie_player, #movie_player');
      const video = player?.querySelector('video') || document.querySelector('video.html5-main-video, video');
      const note = source(video, player);
      let data;
      try {
        data = renderFrame(video, fullFrame);
      } catch {
        const { left, top, right, bottom } = video.getBoundingClientRect();
        data = await send({ type: 'visible-frame', rect: { left, top, right, bottom, width: innerWidth, height: innerHeight } });
      }
      if (location.href !== origin) throw new Error('The video changed during capture. Try again.');
      video.pause();
      const [picker, context] = await Promise.all([
        send({ type: 'list-topics' }).catch(() => ({ topics: [], lastTopicId: '', unavailable: true })),
        send({ type: 'capture-context', videoId: note.videoId }).catch(() => ({ folders: [], recent: [] }))
      ]);
      if (location.href !== origin) throw new Error('The video changed during capture. Try again.');
      compose(note, data, mode === 'snip', picker, context);
    } catch (error) {
      notify(error.message);
    } finally {
      capturing = false;
    }
  }

  function compose(note, data, snip, picker, context) {
    const recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
    const previousFocus = document.activeElement;
    const image = element('img', { src: data, alt: 'Captured video frame', draggable: 'false' });
    const selection = element('div', { class: 'selection', 'aria-hidden': 'true' });
    const stage = element('div', { class: 'stage' }, image, selection);
    const title = element('h2', { id: 'sn-title' }, 'Save a screen note');
    const label = element('input', { id: 'sn-topic', maxlength: '80', autocomplete: 'off',
      'aria-describedby': 'sn-topic-help', placeholder: 'e.g. Newton’s second law' });
    const last = picker.topics.find(topic => topic.id === picker.lastTopicId);
    label.value = last?.name || '';
    const saved = element('select', { 'aria-label': 'Saved topic labels' });
    const help = element('p', { id: 'sn-topic-help', class: 'topic-help', 'aria-live': 'polite' });
    const clear = element('button', { type: 'button', 'aria-label': 'Clear topic label', hidden: '' }, 'Clear');
    const remove = element('button', { type: 'button', hidden: '' }, 'Delete label');
    const removeMessage = element('p');
    const removeCancel = element('button', { type: 'button' }, 'Cancel');
    const removeConfirm = element('button', { type: 'button', class: 'danger' }, 'Delete label');
    const removeBox = element('div', { class: 'remove', hidden: '' }, removeMessage, removeCancel, removeConfirm);
    const pickerRow = element('div', { class: 'topic-row' }, element('label', {}, 'Saved labels', saved), remove);
    const topicPanel = element('section', { class: 'topic-panel', 'aria-label': 'Topic label' },
      element('div', { class: 'topic-entry' },
        element('label', {}, 'Topic label ', element('span', {}, '(optional)'), label), clear),
      help, pickerRow, removeBox);
    const body = element('textarea', { maxlength: '4000', rows: '4',
      placeholder: 'What should you remember about this frame?' });
    const voiceMeter = element('span', { class: 'voice-meter', 'aria-hidden': 'true', hidden: '' },
      element('i'), element('i'), element('i'));
    const setupButton = element('button', { type: 'button', hidden: '' }, 'Set up microphone');
    const voiceButton = element('button', { type: 'button', 'data-chrome-voice': '', 'aria-pressed': 'false' }, 'Chrome dictation');
    const voiceStatus = element('p', { class: 'voice-status', role: 'status' },
      'Whisper transcribes offline.');
    voiceButton.hidden = !recognition;
    const voiceHelp = element('details', { class: 'voice-help' }, element('summary', {}, 'Dictation commands'),
      element('p', {}, 'Say “heading one” or “heading two”, then the heading text.'),
      element('p', {}, 'Say “pointer inside one” for a subpoint. Repeat “inside” to nest it further.'),
      element('p', {}, 'Say “bullet point”, “new line”, or “new paragraph”. Tab moves from topic to note to recall question. Esc stops dictation.'),
      element('p', {}, 'Commands are in English. Review the transcript before saving.'));
    if (recognition) voiceHelp.append(element('p', {}, 'Chrome dictation may process audio online.'), voiceButton);
    voiceHelp.append(element('p', {}, 'Say “point one” or “pointer one” followed by the item. Series like “zero dot one, zero dot two” become numbered points.'));
    const caption = element('input', { maxlength: '120', placeholder: 'A short title for this screenshot' });
    const folder = element('input', { maxlength: '80', placeholder: 'Type a folder name' });
    const folderPicker = element('select', { 'aria-label': 'Choose an existing folder' },
      element('option', { value: '' }, 'Choose a folder'),
      ...context.folders.map(item => element('option', { value: item.name }, item.name)));
    folderPicker.addEventListener('change', () => { folder.value = folderPicker.value; });
    const review = element('input', { type: 'checkbox' });
    const prompt = element('input', { maxlength: '500', placeholder: 'e.g. Which force causes the acceleration?' });
    const drafts = Object.fromEntries(['topic', 'note', 'recall'].map(field => {
      const title = element('strong', { class: 'voice-draft-title' }, 'Live draft');
      const text = element('p', { class: 'voice-draft-text' });
      const box = element('div', { class: 'voice-draft', 'data-voice-field': field, hidden: '' }, title, text);
      return [field, { box, title, text, timer: undefined }];
    }));
    help.before(drafts.topic.box);
    const tags = element('input', { maxlength: '500', placeholder: 'e.g. Practice problem, Chapter 4' });
    const defaultTags = ['Formula', 'Topic introduction', 'Topic description', 'Topic doubt', 'Memorizing details',
      'Worked example', 'Key definition', 'Diagram', 'Common mistake', 'Exam tip'];
    const tagPicks = new Set();
    function tagButtons(values) {
      return element('div', { class: 'tag-choices' }, ...values.map(name => {
        const tick = element('span', { class: 'checkmark', 'aria-hidden': 'true' });
        const button = element('button', { type: 'button', 'aria-pressed': 'false' }, tick, name);
        button.addEventListener('click', () => {
          const enabled = !tagPicks.delete(name);
          if (enabled) tagPicks.add(name);
          button.setAttribute('aria-pressed', String(enabled));
          tick.textContent = enabled ? '✓' : '+';
        });
        tick.textContent = '+';
        return button;
      }));
    }
    const builtIn = new Set(defaultTags.map(tag => tag.toLowerCase()));
    const additionalTags = (context.customTags || []).filter(tag => !builtIn.has(tag.toLowerCase()))
      .sort((a, b) => a.localeCompare(b));
    const tagField = element('fieldset', { class: 'tag-field' }, element('legend', {}, 'Tags'),
      tagButtons(defaultTags),
      ...(additionalTags.length ? [element('details', {}, element('summary', {}, 'Previously used tags'), tagButtons(additionalTags))] : []),
      element('label', {}, 'Add your own tags ', element('span', {}, '(comma separated)'), tags));
    const close = element('button', { type: 'button', 'aria-label': 'Close capture' }, 'Close');
    const toggle = element('button', { type: 'button' });
    const save = element('button', { class: 'primary', type: 'submit' }, 'Save note');
    const error = element('p', { class: 'error', role: 'alert', hidden: '' });
    const tip = element('p', { class: 'crop-tip' }, 'Drag over the frame or set the crop using percentages.');
    const coords = {};
    const destination = element('select', { 'aria-label': 'How to save this frame' },
      element('option', { value: 'new' }, 'Save as a new screenshot'),
      element('option', { value: 'series' }, 'Add to a board series'),
      element('option', { value: 'replace' }, 'Update an existing screenshot'));
    const earlier = element('select', { 'aria-label': 'Earlier screenshot' },
      ...context.recent.map(item => element('option', { value: item.id },
        `#${item.serial} · ${formatCaptureTime(item.time)}${item.label ? ' · ' + item.label : ''}`)));
    const earlierImage = element('img', { alt: 'Earlier screenshot from this lecture', hidden: '' });
    const destinationHelp = element('p', { class: 'topic-help', 'aria-live': 'polite' });
    const earlierBox = element('div', { class: 'earlier' },
      element('label', {}, 'Earlier screenshot', earlier), destinationHelp, earlierImage);
    const boardPanel = element('details', { class: 'board-options', ...(context.recent.length ? {} : { hidden: '' }) },
      element('summary', {}, 'Use an earlier screenshot'), element('label', {}, 'Save this frame', destination), earlierBox);
    const coordinateFields = element('div', { class: 'coords' }, ...Object.keys(fullFrame).map(key => {
      coords[key] = element('input', { type: 'number', min: '0', max: '100', step: 'any', value: fullFrame[key] });
      return element('label', {}, `${key[0].toUpperCase()}${key.slice(1)} %`, coords[key]);
    }));
    const stamp = formatCaptureTime(note.time);
    const composer = element('div', { class: 'composer' },
      element('section', { class: 'preview', 'aria-label': 'Frame preview' },
        stage, element('div', { class: 'tools' }, toggle), tip, coordinateFields),
        element('details', { open: '', class: 'capture-options' }, element('summary', {}, 'Title, folder & study options'),
          element('label', {}, 'Screenshot title', caption),
          tagField,
          element('label', {}, 'Folder', folder),
          ...(context.folders.length ? [folderPicker] : []),
          element('label', { class: 'check' }, review, 'Add to review queue')),
      element('div', { class: 'capture-fields' }, element('div', { class: 'voice-bar' }, setupButton, voiceMeter, voiceStatus), topicPanel,
        element('label', {}, 'Study note ', element('span', {}, '(optional)'), body), drafts.note.box,
        element('label', {}, 'Recall question ', element('span', {}, '(optional)'), prompt), drafts.recall.box, voiceHelp, boardPanel));
    const form = element('form', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sn-title' },
      element('div', { class: 'capture-heading' }, element('header', {}, title, close), element('p', {}, `${note.videoTitle} · ${stamp}`)),
      element('div', { class: 'editor-scroll' }, composer), element('div', {}, error,
        element('footer', {}, element('span', { class: 'save-hint' }, 'Ctrl/⌘ + Enter to save'), save)));
    const { host, root } = mount(element('div', { class: 'scrim' }, form));
    let saving = false;
    let removing = false;
    let crop = { ...fullFrame };
    let drag;
    let previewRequest = 0;
    let spokenTopic = '';
    let chromeNoteStart;
    const writeNote = dictation.noteWriter(body);
    let voice;
    let voiceMode;
    let lastVoiceField = label;

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

    function polishedNote(text) {
      const formatted = dictation.formatTranscript(text, Infinity);
      return formatted === text ? dictation.polishNote(text) : formatted;
    }

    function showDraft(field, transcript, settled = false) {
      const draft = drafts[field];
      clearTimeout(draft.timer);
      draft.box.hidden = !transcript;
      draft.box.dataset.settled = String(settled);
      draft.title.textContent = settled ? 'Refined draft' : 'Live draft';
      const text = !settled ? transcript : field === 'note' ? polishedNote(transcript)
        : field === 'recall' ? dictation.formatQuestion(transcript) : dictation.matchTopic([transcript], picker.topics);
      if (text === draft.text.textContent) return;
      const update = value => {
        draft.text.textContent = value;
        draft.text.scrollTop = draft.text.scrollHeight;
      };
      if (settled || reducedMotion.matches || !text) { update(text); return; }
      const words = [...text.matchAll(/\S+\s*/g)];
      const previous = draft.text.textContent;
      const firstChange = words.findIndex(word => !previous.startsWith(text.slice(0, word.index + word[0].length)));
      let index = Math.max(firstChange, words.length - 8);
      if (index < 0 || firstChange < 0) { update(text); return; }
      const reveal = () => {
        update(text.slice(0, words[index].index + words[index][0].length));
        if (++index < words.length) draft.timer = setTimeout(reveal, 35);
      };
      reveal();
    }

    function receive(field, alternatives, final = false) {
      if (field === 'topic') {
        const choices = alternatives.map(text => [spokenTopic, text.trim()].filter(Boolean).join(' '));
        spokenTopic = dictation.matchTopic(choices, []);
        label.value = dictation.matchTopic(choices, picker.topics).slice(0, label.maxLength);
        updatePicker();
      } else if (field === 'note') {
        const text = alternatives[0]?.trim();
        if (text && final) {
          body.value = [body.value.trimEnd(), polishedNote(text)].filter(Boolean).join('\n\n').slice(0, body.maxLength);
        } else if (text) {
          if (chromeNoteStart === undefined) {
            if (body.value.trim()) body.value = body.value.trimEnd() + '\n\n';
            chromeNoteStart = body.value.length;
          }
          writeNote(text);
        }
      } else if (!prompt.disabled) {
        const spoken = alternatives[0]?.trim();
        const text = spoken && final ? dictation.formatQuestion(spoken) : spoken;
        if (text) {
          const combined = [prompt.value, text].filter(Boolean).join(' ');
          prompt.value = combined.slice(0, prompt.maxLength);
        }
      }
    }

    function voiceOptions(button, title, stopTitle) {
      return {
        status: text => { voiceStatus.textContent = text; },
        failed: () => { voiceMode = undefined; },
        receive,
        activeChanged: active => {
          button.textContent = active ? stopTitle : title;
          button.setAttribute('aria-pressed', String(active));
        }
      };
    }

    const engines = {
      whisper: globalThis.ScreenNotesLocalVoice({
        send, receive: (field, alternatives) => receive(field, alternatives, true), showDraft,
        listening: field => { voiceMeter.hidden = !field; },
        status: text => { voiceStatus.textContent = text; },
        activeChanged: active => { voiceStatus.dataset.recording = String(active); },
        needsPermission: () => { setupButton.hidden = false; }
      }),
      chrome: recognition && dictation.speech({
        Recognition: recognition, ...voiceOptions(voiceButton, 'Chrome dictation', 'Stop Chrome dictation')
      })
    };

    function chooseVoice(mode) {
      if (voiceMode === mode && voice?.active) {
        voiceMode = undefined;
        voice.stop();
        return;
      }
      voice?.stop();
      voiceMode = mode;
      voice = engines[mode];
      spokenTopic = '';
      lastVoiceField.focus();
      voice.use(lastVoiceField === label ? 'topic' : lastVoiceField === body ? 'note' : 'recall');
    }

    voiceButton.addEventListener('click', () => chooseVoice('chrome'));
    setupButton.addEventListener('click', () => {
      waitingForSetup = true;
      send({ type: 'whisper-setup' }).then(() => { setupButton.hidden = true; })
        .catch(error => { waitingForSetup = false; voiceStatus.textContent = error.message; });
    });
    let waitingForSetup = false;
    const stopWhenHidden = () => {
      if (document.hidden && voice?.active) {
        voiceMode = undefined;
        voice.stop();
      } else if (!document.hidden && waitingForSetup) {
        waitingForSetup = false;
        chooseVoice('whisper');
      }
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    for (const [field, name] of [[label, 'topic'], [body, 'note'], [prompt, 'recall']]) {
      field.addEventListener('focus', () => {
        if (field === label && lastVoiceField !== label) spokenTopic = '';
        lastVoiceField = field;
        if (voice?.active) voice.use(name);
      });
    }


    async function showEarlier() {
      const request = ++previewRequest;
      earlierImage.hidden = true;
      earlierImage.removeAttribute('src');
      const replacing = destination.value === 'replace';
      topicPanel.hidden = replacing;
      folder.disabled = folderPicker.disabled = replacing;
      review.disabled = prompt.disabled = replacing;
      save.textContent = replacing ? 'Update screenshot' : destination.value === 'series' ? 'Add to board series' : 'Save note';
      destinationHelp.textContent = replacing ? 'Keeps its number, appends any study note, and archives the old frame.'
        : destination.value === 'series' ? 'Keeps both screenshots in the same board series.'
          : 'Saves the new frame on its own.';
      if (!boardPanel.open || !earlier.value) return;
      try {
        const data = await send({ type: 'capture-preview', id: earlier.value, videoId: note.videoId });
        if (request !== previewRequest || !data) return;
        earlierImage.src = data;
        earlierImage.hidden = false;
      } catch {
        if (request === previewRequest) destinationHelp.textContent += ' Preview unavailable.';
      }
    }
    destination.addEventListener('change', showEarlier);
    earlier.addEventListener('change', showEarlier);
    boardPanel.addEventListener('toggle', () => { if (boardPanel.open) showEarlier(); });

    function currentTopic() {
      return dictation.savedTopic(label.value, picker.topics);
    }

    function formatStudyNote() {
      if (chromeNoteStart !== undefined) {
        const prefix = body.value.slice(0, chromeNoteStart);
        const dictated = body.value.slice(chromeNoteStart);
        body.value = (prefix + dictation.polishNote(dictated)).slice(0, body.maxLength);
        chromeNoteStart = undefined;
      }
      const formatted = dictation.formatTranscript(body.value, body.maxLength);
      if (formatted !== body.value) body.value = formatted;
    }

    function useSavedTopic() {
      const topic = currentTopic();
      if (topic && label.value !== topic.name) {
        label.value = topic.name;
        updatePicker();
      }
    }

    function updatePicker() {
      const active = currentTopic();
      const ordered = [...picker.topics].sort((a, b) => a.name.localeCompare(b.name));
      saved.replaceChildren(element('option', { value: '' }, 'Choose a previous label'),
        ...ordered.map(topic => element('option', { value: topic.id }, topic.name)));
      saved.value = active?.id || '';
      pickerRow.hidden = ordered.length === 0;
      clear.hidden = !label.value;
      remove.hidden = !active;
      removeBox.hidden = true;
      help.textContent = picker.unavailable ? 'Saved labels are unavailable. You can still type a label.'
        : active?.id && active.id === picker.lastTopicId ? 'Last used label. Keep it, pick another, or clear it.'
          : active ? 'This capture will join the selected topic.'
            : label.value.trim() ? 'Save this capture to reuse the label later.'
              : 'Type a new topic label or leave this blank.';
    }

    label.addEventListener('input', () => { spokenTopic = ''; updatePicker(); });
    clear.addEventListener('click', () => {
      label.value = '';
      updatePicker();
      label.focus();
    });
    saved.addEventListener('change', () => {
      if (!saved.value) return;
      label.value = picker.topics.find(topic => topic.id === saved.value)?.name || '';
      updatePicker();
    });
    remove.addEventListener('click', () => {
      const active = currentTopic();
      if (!active) return;
      removeMessage.textContent = `Delete “${active.name}” from your library? Its screenshots and study notes will be kept.`;
      removeBox.hidden = false;
      removeCancel.focus();
    });
    removeCancel.addEventListener('click', () => { removeBox.hidden = true; remove.focus(); });
    removeConfirm.addEventListener('click', async () => {
      const active = currentTopic();
      if (!active || removing || saving) return;
      const original = label.value;
      removing = save.disabled = removeConfirm.disabled = true;
      error.hidden = true;
      try {
        picker = await send({ type: 'delete-topic', id: active.id });
        if (label.value === original) label.value = '';
        updatePicker();
        label.focus();
      } catch (cause) {
        error.textContent = cause.message;
        error.hidden = false;
      } finally {
        removing = save.disabled = removeConfirm.disabled = false;
      }
    });
    updatePicker();

    function draw() {
      stage.classList.toggle('crop', snip);
      selection.hidden = tip.hidden = coordinateFields.hidden = !snip;
      toggle.textContent = snip ? 'Use full frame' : 'Crop an area';
      toggle.setAttribute('aria-pressed', String(snip));
      for (const key of Object.keys(crop)) {
        selection.style[key] = `${crop[key]}%`;
        if (root.activeElement !== coords[key]) coords[key].value = crop[key];
      }
    }

    const clamp = (value, max = 100) => Math.min(max, Math.max(0, value));
    function point(event) {
      const rect = stage.getBoundingClientRect();
      return [clamp(100 * (event.clientX - rect.left) / rect.width),
        clamp(100 * (event.clientY - rect.top) / rect.height)];
    }
    stage.addEventListener('pointerdown', event => {
      if (!snip || saving || event.button !== 0 || drag) return;
      event.preventDefault();
      stage.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, start: point(event), previous: crop };
    });
    stage.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const [x, y] = point(event);
      const [sx, sy] = drag.start;
      crop = { left: Math.min(x, sx), top: Math.min(y, sy), width: Math.abs(x - sx), height: Math.abs(y - sy) };
      draw();
    });
    function endDrag(event) {
      if (drag?.id !== event.pointerId) return;
      if (crop.width < 1 || crop.height < 1 || event.type !== 'pointerup') crop = drag.previous;
      drag = undefined;
      draw();
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('lostpointercapture', endDrag);
    for (const input of Object.values(coords)) input.addEventListener('change', () => {
      const left = clamp(Number(coords.left.value), 99);
      const top = clamp(Number(coords.top.value), 99);
      crop = { left, top, width: Math.max(1, clamp(Number(coords.width.value), 100 - left)),
        height: Math.max(1, clamp(Number(coords.height.value), 100 - top)) };
      for (const key of Object.keys(crop)) coords[key].value = crop[key];
      draw();
    });
    toggle.addEventListener('click', () => { snip = !snip; draw(); });
    draw();

    function dismiss(restoreFocus = true) {
      document.removeEventListener('visibilitychange', stopWhenHidden);
      for (const engine of Object.values(engines)) engine?.destroy();
      host.remove();
      editor = undefined;
      if (restoreFocus && previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    }
    editor = { host, dismiss: () => { if (!saving) dismiss(false); } };
    close.addEventListener('click', () => { if (!saving) dismiss(); });
    form.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape' && !saving) {
        event.preventDefault();
        if (event.repeat) return;
        if (voice?.active) {
          voiceMode = undefined;
          voice.stop();
        } else dismiss();
        return;
      }
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        if (!saving && !removing) form.requestSubmit();
      }
      if (event.key === 'Tab') {
        if (!event.shiftKey) {
          const field = root.activeElement;
          if (field === label) {
            event.preventDefault();
            useSavedTopic();
            body.focus();
            return;
          }
          if (field === body) {
            formatStudyNote();
            if (!prompt.disabled) {
              event.preventDefault();
              prompt.focus();
              return;
            }
          }
          if ((field === prompt || (field === body && prompt.disabled)) && voice?.active) voice.finish();
        }
        const focusable = [...form.querySelectorAll('button, input, textarea, select, summary')].filter(
          node => !node.disabled && node.getClientRects().length > 0);
        const next = event.shiftKey ? focusable.at(-1) : focusable[0];
        const edge = event.shiftKey ? focusable[0] : focusable.at(-1);
        if (root.activeElement === edge && next) { event.preventDefault(); next.focus(); }
      }
    });
    form.addEventListener('keyup', event => event.stopPropagation());
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (saving || removing) return;
      saving = save.disabled = close.disabled = toggle.disabled = true;
      error.hidden = true;
      try {
        await voice?.finish();
        useSavedTopic();
        formatStudyNote();
        if (snip) await image.decode();
        await send({ type: 'save-capture', topic: label.value, folder: folder.value, mode: destination.value,
          targetId: earlier.value, note: { ...note, label: caption.value, body: body.value, prompt: prompt.value, review: review.checked,
          tags: [...tags.value.split(','), ...tagPicks], kind: snip ? 'snip' : 'frame' },
          image: snip ? renderFrame(image, crop) : data });
        dismiss();
        notify('Saved to your ScreenNotes library.');
      } catch (cause) {
        error.textContent = cause.message;
        error.hidden = false;
        saving = save.disabled = close.disabled = toggle.disabled = false;
      }
    });
    label.focus();
    label.select();
    chooseVoice('whisper');
  }

  function formatCaptureTime(time) {
    const seconds = String(Math.floor(time % 60)).padStart(2, '0');
    const minutes = Math.floor(time / 60);
    return minutes < 60 ? `${minutes}:${seconds}`
      : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`;
  }

  document.addEventListener('fullscreenchange', () => {
    if (editor) (document.fullscreenElement || document.documentElement).append(editor.host);
  });
  document.addEventListener('yt-navigate-start', () => editor?.dismiss());
  window.addEventListener('keydown', event => {
    if (editor || capturing || event.repeat || event.isComposing || !event.shiftKey || event.ctrlKey || event.metaKey) return;
    const mode = { KeyS: 'frame', KeyU: 'snip' }[event.code];
    if (!mode || (location.pathname !== '/watch' && !location.pathname.startsWith('/shorts/'))) return;
    if (event.composedPath().some(target => target instanceof HTMLElement
      && (target.isContentEditable || target.matches('input, textarea, select, [role="textbox"], [role="searchbox"]')))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    capture(mode);
  }, { capture: true });
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.type !== 'start-capture' || sender.id !== chrome.runtime.id) return false;
    capture(message.mode);
    respond(true);
    return false;
  });
})();
