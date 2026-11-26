import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const executable = process.argv[2];
const speechFixture = process.argv[3] && resolve(process.argv[3]);
if (!executable) throw new Error('Pass the path to Chrome for Testing or Microsoft Edge.');
const output = resolve('test-output');
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(output, 'chromium-'));
const extension = resolve('extension');
const fixtureUrl = 'https://www.youtube.com/watch?v=physics0011&list=PL-physics&index=2';
const fixture = `<!doctype html><meta charset="utf-8"><title>Newton’s Laws - YouTube</title>
<ytd-watch-flexy video-id="physics0011"><ytd-watch-metadata><div id="description-inline-expander" hidden>00:00 Introduction
00:10 Force
00:20 Acceleration</div></ytd-watch-metadata></ytd-watch-flexy>
<ytd-watch-metadata><h1><yt-formatted-string>Newton’s Laws</yt-formatted-string></h1></ytd-watch-metadata>
<ytd-playlist-panel-renderer style="display:block">
  <a href="/watch?v=physics0011&amp;list=PL-physics">Newton’s Laws</a>
</ytd-playlist-panel-renderer>
<div id="movie_player"><video controls muted style="width:640px;height:360px"></video></div>
<aside style="position:absolute;left:665px;top:20px;background:#ff0080;padding:30px">Suggested videos</aside>
<section style="background:#ff0080;width:640px;padding-block:12px">Comments</section>
<script>
const video = document.querySelector('video');
const canvas = document.createElement('canvas');
canvas.width = 640;
canvas.height = 360;
const ctx = canvas.getContext('2d');
const stream = canvas.captureStream(25);
const recorder = new MediaRecorder(stream, {mimeType: 'video/webm'});
const chunks = [];
recorder.ondataavailable = event => chunks.push(event.data);
recorder.onstop = () => {
  video.src = URL.createObjectURL(new Blob(chunks, {type:'video/webm'}));
  video.onloadeddata = () => { window.loaded = true; };
};
function draw() {
  ctx.fillStyle = '#245747';
  ctx.fillRect(0,0,640,360);
  ctx.fillStyle = '#c6ffdf';
  ctx.font = '54px Georgia';
  ctx.fillText('Newton’s Second Law', 58, 104);
  ctx.fillText('F = ma', 58, 243);
}
draw();
recorder.start();
const frames = setInterval(draw, 40);
setTimeout(() => {clearInterval(frames); recorder.stop();}, 500);
</script>`;

const browser = spawn(executable, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
  '--disable-features=EdgeExtensionsDeveloperModeWarning',
  ...(speechFixture ? ['--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' + speechFixture,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] : []),
  '--remote-debugging-port=0', '--enable-unsafe-extension-debugging',
  `--user-data-dir=${profile}`, `--load-extension=${extension}`, 'about:blank'
], { stdio: 'ignore', windowsHide: true });
let socket;
let startupError;
browser.on('error', error => { startupError = error; });

async function until(task, label, timeout = 12000) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    if (startupError) throw startupError;
    const value = await task();
    if (value) return value;
    await delay(120);
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

try {
  const endpoint = await until(async () => {
    const content = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    const [port, path] = content.trim().split(/\r?\n/);
    return port && path && `ws://127.0.0.1:${port}${path}`;
  }, 'browser debugging socket');
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not connect to the local browser.')), { once: true });
  });
  const pending = new Map();
  const handlers = new Map();
  let serial = 0;
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const job = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) job?.reject(new Error(message.error.message));
      else job?.resolve(message.result);
    } else {
      handlers.get(`${message.sessionId}:${message.method}`)?.(message.params);
    }
  });
  function cdp(method, params = {}, sessionId) {
    const id = ++serial;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`No browser response to ${method}.`));
      }, 12000);
      pending.set(id, {
        resolve: value => { clearTimeout(timeout); resolve(value); },
        reject: error => { clearTimeout(timeout); reject(error); }
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  async function evaluate(session, expression, userGesture = false) {
    const response = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture }, session);
    if (response.exceptionDetails) throw new Error(response.result.description || response.exceptionDetails.text);
    return response.result.value;
  }
  const targets = async () => (await cdp('Target.getTargets')).targetInfos;
  const attach = async targetId => (await cdp('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  const worker = await until(async () => {
    for (const target of (await targets()).filter(item => item.type === 'service_worker' && item.url.endsWith('/background.js'))) {
      const session = await attach(target.targetId);
      if (await evaluate(session, 'globalThis.chrome?.runtime?.getManifest()?.name') === 'ScreenNotes') {
        return { ...target, session };
      }
      await cdp('Target.detachFromTarget', { sessionId: session });
    }
  }, 'ScreenNotes service worker');
  const workerSession = worker.session;
  const commands = await evaluate(workerSession, 'chrome.commands.getAll()');
  for (const name of ['capture-frame', 'capture-snip']) {
    assert.ok(commands.find(command => command.name === name)?.shortcut, `${name} was unassigned`);
  }
  const origin = worker.url.replace('/background.js', '');
  const libraryPath = origin + '/library/index.html';
  await evaluate(workerSession, `(async () => {
    const canvas = new OffscreenCanvas(20, 20);
    canvas.getContext('2d').fillRect(0, 0, 20, 20);
    const image = await canvas.convertToBlob({type:'image/webp'});
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('screennotes', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const original = {id:'pre-topic-capture', blob:image};
        db.createObjectStore('images', {keyPath:'id'}).add(original);
        db.createObjectStore('previews', {keyPath:'id'}).add(original);
        db.createObjectStore('notes', {keyPath:'id'}).add({
          id: original.id, videoId:'physics0011', videoTitle:'Newton’s Laws', label:'Original screenshot title',
          body:'Original study note', tags:[], favorite:false, playlistId:'', time:5, createdAt:Date.now(), kind:'frame'
        });
      };
      request.onsuccess = () => {request.result.close(); resolve();};
      request.onerror = () => reject(request.error);
    });
  })().catch(error => {throw new Error(error.name + ': ' + error.message);})`);
  const { targetId: lectureId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const lecture = await attach(lectureId);
  handlers.set(`${lecture}:Fetch.requestPaused`, request => {
    cdp('Fetch.fulfillRequest', { requestId: request.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
      body: Buffer.from(fixture).toString('base64') }, lecture).catch(console.error);
  });
  await cdp('Fetch.enable', { patterns: [{ urlPattern: 'https://www.youtube.com/watch*' }] }, lecture);
  await cdp('Page.navigate', { url: fixtureUrl }, lecture);
  await until(() => evaluate(lecture, 'window.loaded === true'), 'fixture video to load');

  const { targetId: libraryId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const library = await attach(libraryId);
  handlers.set(`${library}:Runtime.exceptionThrown`, event => {
    console.error(event.exceptionDetails.exception?.description || event.exceptionDetails.text);
  });
  const thumbnail = (await readFile(resolve('extension/assets/icon128.png'))).toString('base64');
  const officialCover = 'https://yt3.googleusercontent.com/screennotes-playlist-fixture';
  const playlistDocument = `<script>var ytInitialData = ${JSON.stringify({
    metadata: { playlistMetadataRenderer: { title: 'Physics for Class 11th' } },
    header: { playlistHeaderRenderer: { playlistHeaderBanner: { heroPlaylistThumbnailRenderer: {
      thumbnail: { thumbnails: [{ url: officialCover, width: 640 }] }
    } } } },
    contents: [{ playlistVideoRenderer: { videoId: 'physics0011' } },
      { playlistVideoRenderer: { videoId: 'lecture0022' } }, { playlistVideoRenderer: { videoId: 'lecture0033' } }]
  })};</script>`;
  handlers.set(`${library}:Fetch.requestPaused`, request => {
    const requestUrl = new URL(request.request.url);
    const watchPage = '<script>var ytInitialPlayerResponse = ' + JSON.stringify({ videoDetails: {
      videoId: requestUrl.searchParams.get('v'), lengthSeconds: '180', shortDescription: '0:00 Overview\n1:00 Momentum\n2:00 Energy'
    } }) + ';</script>';
    const isPlaylist = requestUrl.hostname === 'www.youtube.com';
    cdp('Fetch.fulfillRequest', { requestId: request.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: isPlaylist ? 'text/html' : 'image/png' }],
      body: isPlaylist ? Buffer.from(requestUrl.pathname === '/watch' ? watchPage : playlistDocument).toString('base64') : thumbnail }, library).catch(console.error);
  });
  await cdp('Runtime.enable', {}, library);
  await cdp('Fetch.enable', { patterns: [{ urlPattern: 'https://i.ytimg.com/vi/*' },
    { urlPattern: 'https://yt3.googleusercontent.com/*' }, { urlPattern: 'https://www.youtube.com/playlist?list=*' }, { urlPattern: 'https://www.youtube.com/watch?v=*' }] }, library);
  const navigation = await cdp('Page.navigate', { url: libraryPath }, library);
  if (navigation.errorText) throw new Error(`${libraryPath} failed to load: ${navigation.errorText}`);
  const $ = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => evaluate(library, `${$(selector)}.click()`);
  const text = selector => evaluate(library, `${$(selector)}?.textContent`);
  const select = (selector, value) => evaluate(library,
    `(e => { e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('change')); })(${$(selector)})`);
  await until(async () => (await text('#page-title')) === 'Lecture folders'
    && (await text('.lecture-card strong')) === 'Newton’s Laws', 'default standalone folder after database upgrade');
  await click('.lecture-card');
  await until(async () => (await text('.card h3')) === 'Original screenshot title', 'existing screenshot after database upgrade');
  await until(async () => (await text('.chapter-outline'))?.includes('Momentum'), 'chapter lookup for a legacy capture');
  await click('.picture');
  await until(() => evaluate(library, 'document.querySelector("#full-image").naturalWidth === 20'), 'existing image after upgrade');
  assert.equal(await text('#viewer-body'), 'Original study note');
  await click('#delete-start');
  await click('#delete button[type="submit"]');
  try {
    await until(async () => (await text('.empty h2')) === 'Nothing captured here yet', 'library empty state');
  } catch (error) {
    console.error(await evaluate(library, '({url: location.href, title: document.title, text: document.body?.innerText.slice(0, 1200)})'));
    throw error;
  }
  await click('.empty button');
  await until(async () => (await text('#result-count')).startsWith('6 notes'), 'demo cards');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false }, library);
  await until(() => evaluate(library, 'document.querySelectorAll(".lecture-cover img").length === 2 && [...document.querySelectorAll(".lecture-cover img")].every(img => img.complete && img.naturalWidth)'), 'stacked playlist cover images');
  await until(() => evaluate(library, 'document.querySelector("#feedback").hidden'), 'dismissed library status');
  const folderShot = await cdp('Page.captureScreenshot', { format: 'png' }, library);
  await writeFile(join(output, 'lecture-folders.png'), Buffer.from(folderShot.data, 'base64'));
  await click('.lecture-card[data-source-id="demo-physics"]');
  assert.deepEqual(await evaluate(library, '[...document.querySelectorAll(".lecture-index")].map(node => node.textContent)'), ['#1', '#2']);
  await until(() => evaluate(library, '[...document.querySelectorAll(".lecture-layer")].some(img => img.src.startsWith("blob:"))'), 'capture thumbnails behind the video cover');
  const videoFoldersShot = await cdp('Page.captureScreenshot', { format: 'png' }, library);
  await writeFile(join(output, 'video-folders.png'), Buffer.from(videoFoldersShot.data, 'base64'));
  await click('.lecture-card[data-folder-kind="video"]:nth-child(2)');
  assert.equal(await text('#page-title'), 'Newton’s laws of motion');
  assert.equal(await text('#result-count'), '2 notes · 1 video');
  assert.match(await text('.picture .stamp'), /^#1/);
  assert.equal(await evaluate(library, '!!document.querySelector(".card-meta")'), false);
  assert.equal(await evaluate(library, 'document.querySelectorAll("#lecture-map .map-track").length'), 2);
  const topicBands = await evaluate(library, "[...document.querySelectorAll('#lecture-map .map-row:first-of-type button')].map(band => [band.style.left, band.style.width, band.style.backgroundColor])");
  assert.deepEqual(topicBands.map(band => band.slice(0, 2)), [['0%', '50%'], ['50%', '50%']]);
  assert.notEqual(topicBands[0][2], topicBands[1][2]);
  assert.equal(await evaluate(library, "getComputedStyle(document.querySelector('.card .topic-chip')).borderLeftColor"), topicBands[0][2]);
  assert.equal(await evaluate(library, 'document.querySelector("#sort").value'), 'timestamp');
  await click('#lecture-map .map-row:nth-of-type(2) button:nth-child(2)');
  assert.equal(await text('#result-count'), '1 note · 1 video');
  await click('#reset');
  await click('#lecture-map .map-row button');
  assert.equal(await text('#result-count'), '1 note · 1 video');
  await click('#reset');
  await evaluate(library, 'document.querySelector("#revise").click()', true);
  await until(() => evaluate(library, 'document.fullscreenElement && !document.querySelector("#recall-card").hidden'), 'question-first full screen');
  const pressViewerKey = async (key, code, keyCode) => {
    const args = { key, code, windowsVirtualKeyCode: keyCode };
    await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...args }, library);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...args }, library);
  };
  await pressViewerKey('Enter', 'Enter', 13);
  assert.equal(await evaluate(library, 'document.querySelector("#recall-card").hidden'), true);
  await pressViewerKey('Enter', 'Enter', 13);
  assert.equal(await text('#viewer-count'), '2 / 2');
  assert.equal(await evaluate(library, 'document.querySelector("#recall-card").hidden'), true);
  await pressViewerKey('f', 'KeyF', 70);
  await until(() => evaluate(library, '!document.fullscreenElement'), 'F exits fullscreen');
  await pressViewerKey('f', 'KeyF', 70);
  await until(() => evaluate(library, '!!document.fullscreenElement'), 'F enters fullscreen');
  await pressViewerKey('Escape', 'Escape', 27);
  await until(() => evaluate(library, '!document.fullscreenElement && document.querySelector("#viewer").open'), 'Escape leaves fullscreen with viewer open');
  await evaluate(library, 'history.back()');
  await until(() => evaluate(library, '!document.querySelector("#viewer").open'), 'Back closes viewer');
  assert.equal(await text('#page-title'), 'Newton’s laws of motion');
  await evaluate(library, "document.querySelector('#lecture-map .chapter-outline').open = true");
  const mapShot = await cdp('Page.captureScreenshot', {}, library);
  await writeFile(join(output, 'lecture-map.png'), Buffer.from(mapShot.data, 'base64'));
  await click('#folder-back');
  await until(async () => (await text('#page-title')) === 'Physics for Class 11th', 'Back button returns to playlist');
  await evaluate(library, 'history.back()');
  await until(async () => (await text('#page-title')) === 'Lecture folders', 'browser Back returns to folder overview');
  await evaluate(library, 'history.forward()');
  await until(async () => (await text('#page-title')) === 'Physics for Class 11th', 'browser Forward restores original folder');
  await click('[data-collection="all"]');
  await until(() => evaluate(library, '[...document.querySelectorAll(".picture img")].every(img => img.complete && img.naturalWidth)'), 'demo card images');
  await until(() => evaluate(library, 'document.querySelector("#feedback").hidden'), 'dismissed library status');
  const screenshot = await cdp('Page.captureScreenshot', { format: 'png' }, library);
  await writeFile(join(output, 'library-demo.png'), Buffer.from(screenshot.data, 'base64'));
  await cdp('Emulation.setDeviceMetricsOverride', { width: 380, height: 820, deviceScaleFactor: 1, mobile: false }, library);
  assert.ok(await evaluate(library, 'document.documentElement.scrollWidth === document.documentElement.clientWidth'));
  const mobile = await cdp('Page.captureScreenshot', { format: 'png' }, library);
  await writeFile(join(output, 'library-mobile.png'), Buffer.from(mobile.data, 'base64'));
  await cdp('Emulation.clearDeviceMetricsOverride', {}, library);
  await click('#leave-demo');
  await click('[data-collection="all"]');

  // Invoke the command’s content-script message while keeping browser-level
  // keyboard routing out of the headless test.
  await cdp('Page.bringToFront', {}, lecture);
  const tabId = await evaluate(workerSession,
    'chrome.tabs.query({active: true, lastFocusedWindow: true}).then(([tab]) => tab.id)');
  const contexts = [];
  handlers.set(`${lecture}:Runtime.executionContextCreated`, event => contexts.push(event.context));
  await cdp('Runtime.enable', {}, lecture);
  const world = await until(async () => contexts.find(context => context.origin === origin || context.name === 'ScreenNotes'), 'extension content-script world');
  const composer = expression => cdp('Runtime.evaluate',
    { expression, contextId: world.id, includeCommandLineAPI: true, returnByValue: true }, lecture).then(result => {
      if (result.exceptionDetails) throw new Error(result.result.description);
      return result.result.value;
    });
  await composer("Object.defineProperty(document.querySelector('video'), 'duration', { value: 45 })");
  const find = '(host => host && chrome.dom.openOrClosedShadowRoot(host))((document.fullscreenElement || document.documentElement).querySelector(":scope > div:last-child"))';
  async function pressCaptureKey(code, alt = false) {
    const key = code.slice(-1);
    const args = { code, key, modifiers: alt ? 9 : 8, windowsVirtualKeyCode: key.charCodeAt(0) };
    await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...args }, lecture);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...args }, lecture);
  }
  async function openCapture(mode) {
    const sent = await evaluate(workerSession,
      `chrome.tabs.sendMessage(${tabId}, { type: 'start-capture', mode: '${mode}' })`);
    assert.equal(sent, true);
    await until(() => composer(`!!${find}?.querySelector('form')`), 'capture editor');
  }
  await evaluate(lecture, 'const searchField = document.createElement("input"); document.body.prepend(searchField); searchField.focus()');
  await pressCaptureKey('KeyS');
  assert.equal(await composer(`!!${find}?.querySelector('form')`), false);
  await evaluate(lecture, 'searchField.remove(); window.focus()');
  await evaluate(lecture, 'document.querySelector("#movie_player").requestFullscreen()', true);
  await until(() => evaluate(lecture, '!!document.fullscreenElement'), 'fullscreen YouTube player');
  await pressCaptureKey('KeyU');
  await until(() => composer(`!!${find}?.querySelector('.coords:not([hidden])')`), 'keyboard snip in fullscreen player');
  await composer(`${find}.querySelector('header button').click()`);
  await evaluate(lecture, 'document.exitFullscreen()');
  await pressCaptureKey('KeyS', true);
  await until(() => composer(`!!${find}?.querySelector('form')`), 'modified shortcut routed to capture editor');
  await composer(`${find}.querySelector('header button').click()`);
  for (const [mode, label, preselected, nextTopic, fromMenu] of [
    ['frame', 'Newton’s second law', '', 'Forces', false],
    ['snip', 'Crop of the equation', 'Forces', '', false],
    ['frame', 'Motion and acceleration', 'Forces', 'Kinematics', false],
    ['frame', 'Related force example', 'Kinematics', 'forces', true]
  ]) {
    if (label === 'Newton’s second law' || label === 'Crop of the equation') {
      await pressCaptureKey(mode === 'snip' ? 'KeyU' : 'KeyS');
      await until(() => composer(`!!${find}?.querySelector('form')`), `keyboard ${mode} in windowed player`);
      assert.equal(await composer(`!${find}.querySelector('.coords').hidden`), mode === 'snip');
    } else await openCapture(mode);
    assert.equal(await composer(`${find}.querySelector('#sn-topic').value`), preselected);
    assert.ok(await composer(`${find}.querySelector('.capture-options').open`));
    if (mode === 'snip') {
      assert.ok(await composer(`[...${find}.querySelectorAll('.tag-choices button')].some(button => button.textContent.endsWith('Midterm review'))`));
    }
    if (mode === 'snip') {
      await until(() => composer(`${find}.querySelector('img').naturalWidth === 640`), 'video-only preview width');
      assert.ok(await composer(`${find}.querySelector('footer button').getBoundingClientRect().bottom < innerHeight`));
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false }, lecture);
      assert.ok(await composer(`(() => {
        const root = ${find};
        const preview = root.querySelector('.preview').getBoundingClientRect();
        const options = root.querySelector('.capture-options').getBoundingClientRect();
        return Math.abs(preview.x - options.x) < 1 && preview.bottom <= options.y;
      })()`));
      const captureShot = await cdp('Page.captureScreenshot', { format: 'png' }, lecture);
      await writeFile(join(output, 'capture-editor.png'), Buffer.from(captureShot.data, 'base64'));
      await cdp('Emulation.clearDeviceMetricsOverride', {}, lecture);
    }
    await composer(`(() => {
      const root = ${find};
      root.querySelector('input[maxlength="120"]').value = ${JSON.stringify(label)};
      root.querySelector('textarea').value = 'Force changes momentum.';
      root.querySelector('input[maxlength="500"]').value = ${label === 'Newton’s second law' ? "'Midterm review, exam'" : "'exam'"};
      [...root.querySelectorAll('.tag-choices button')].find(button => button.textContent.endsWith('Formula')).click();
      const topic = ${JSON.stringify(nextTopic)};
      if (${fromMenu}) {
        const saved = root.querySelector('[aria-label="Saved topic labels"]');
        saved.value = topic;
        saved.dispatchEvent(new Event('change'));
        if (root.querySelector('#sn-topic').value !== 'Forces') throw new Error('Could not reuse the saved label.');
      } else if (topic) {
        const field = root.querySelector('#sn-topic');
        field.value = topic;
        field.dispatchEvent(new Event('input'));
      }
      if ('${mode}' === 'snip') {
        const width = root.querySelectorAll('.coords input')[2];
        width.value = '50';
        width.dispatchEvent(new Event('change'));
      }
      root.querySelector('form').requestSubmit();
    })()`);
    await until(() => evaluate(library, `[...document.querySelectorAll('.card h3')].some(el => el.textContent === ${JSON.stringify(label)})`), 'saved note in library');
  }
  await openCapture('frame');
  assert.equal(await composer(`${find}.activeElement.id`), 'sn-topic');
  await cdp('Input.insertText', { text: 'forces.' }, lecture);
  assert.equal(await composer(`${find}.querySelector('.topic-row select').value`), 'forces');
  await pressEditorKey('Tab', 9);
  assert.equal(await composer(`${find}.querySelector('#sn-topic').value`), 'Forces');
  await cdp('Input.insertText', { text: 'Heading one Dynamics. Pointer one Find net force. Pointer inside one Choose an axis.' }, lecture);
  await pressEditorKey('Tab', 9);
  assert.equal(await composer(`${find}.activeElement.maxLength`), 500);
  assert.equal(await composer(`!!${find}.querySelector('.transcript-tools')`), false);
  assert.equal(await composer(`${find}.querySelector('textarea').value`),
    '# Dynamics:\n1. Find net force:\n  1. Choose an axis.');
  await pressEditorKey('Escape', 27);
  await until(() => composer(`!${find}?.querySelector('form')`), 'external dictation capture closes with Escape');
  await evaluate(lecture, 'Object.assign(document.querySelector("video"), { loop: true, muted: true }).play()', true);
  await until(() => evaluate(lecture, '!document.querySelector("video").paused'), 'lecture playing before capture');
  await openCapture('frame');
  assert.equal(await evaluate(lecture, 'document.querySelector("video").paused'), true);
  assert.equal(await composer(`${find}.activeElement.id`), 'sn-topic');
  async function pressEditorKey(key, keyCode) {
    const args = { key, code: key, windowsVirtualKeyCode: keyCode };
    await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...args }, lecture);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...args }, lecture);
  }
  async function qKey(type) {
    await cdp('Input.dispatchKeyEvent', { type, key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 }, lecture);
  }
  assert.equal(await composer(`${find}.querySelector('.voice-meter').hidden`), true);
  assert.equal(await composer(`!!${find}.querySelector('[data-chrome-voice]')`), false);
  await qKey('rawKeyDown');
  await qKey('keyUp');
  assert.equal(await composer(`${find}.querySelector('#sn-topic').value`), 'q');
  await composer(`${find}.querySelector('#sn-topic').select()`);
  await qKey('rawKeyDown');
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'u', code: 'KeyU', windowsVirtualKeyCode: 85, text: 'u' }, lecture);
  await qKey('keyUp');
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'u', code: 'KeyU', windowsVirtualKeyCode: 85 }, lecture);
  assert.equal(await composer(`${find}.querySelector('#sn-topic').value`), 'qu');

  assert.equal(await composer(`${find}.querySelector('.voice-meter').hidden`), true);
  await pressEditorKey('Escape', 27);
  await until(() => composer(`!${find}?.querySelector('form')`), 'idle Escape closes capture');
  await evaluate(lecture, 'document.querySelector("video").currentTime = 0');
  await until(() => evaluate(lecture, 'document.querySelector("video").readyState >= 2'), 'video ready after seeking');
  await openCapture('frame');
  assert.equal(await composer(`${find}.querySelector('#sn-topic').value`), 'Forces');
  await composer(`(() => {
    const root = ${find};
    const saved = root.querySelector('[aria-label="Saved topic labels"]');
    saved.value = 'kinematics';
    saved.dispatchEvent(new Event('change'));
    root.querySelector('.topic-row button').click();
    root.querySelector('.remove .danger').click();
  })()`);
  await until(() => composer(`${find}.querySelector('#sn-topic').value === ''`), 'label removal from composer');
  await composer(`${find}.querySelector('header button').click()`);
  await cdp('Page.bringToFront', {}, library);
  assert.match(await text('#result-count'), /4 notes · 1 video/);
  assert.equal(await evaluate(library, '[...document.querySelectorAll(".card")].find(card => card.querySelector("h3").textContent === "Motion and acceleration").querySelector(".card-body").textContent'), 'Force changes momentum.');
  assert.ok(await evaluate(library, '[...document.querySelectorAll(".card .tag")].some(tag => tag.textContent === "Formula")'));
  assert.ok(await evaluate(library, '[...document.querySelectorAll(".card .tag")].some(tag => tag.textContent === "Midterm review")'));
  await click('[data-collection="lectures"]');
  await until(() => evaluate(library, `document.querySelector('.lecture-cover img')?.src === ${JSON.stringify(officialCover)}`), 'official playlist cover supersedes the first saved video');
  assert.deepEqual(await evaluate(library, '[...document.querySelectorAll(".lecture-layer")].map(img => img.src)'), [
    'https://i.ytimg.com/vi/physics0011/mqdefault.jpg', 'https://i.ytimg.com/vi/lecture0022/mqdefault.jpg'
  ]);
  await click('[data-collection="topics"]');
  assert.equal(await text('#page-title'), 'Topic labels');
  assert.equal(await text('.group h2'), 'Forces');
  assert.equal(await text('#result-count'), '3 notes · 1 video');
  await click('#playlists button');
  assert.equal(await text('#page-title'), 'Physics for Class 11th');
  assert.match(await text('#video option:nth-child(2)'), /#2 · Newton’s Laws/);
  assert.equal(await text('.lecture-index'), '#1');
  await until(() => evaluate(library, 'document.querySelector(".lecture-cover img")?.src === "https://i.ytimg.com/vi/physics0011/mqdefault.jpg"'),
    'official video thumbnail');
  await click('.lecture-card');
  assert.equal(await text('#page-title'), 'Newton’s Laws');
  assert.equal(await text('#lecture-map .map-row:nth-of-type(2) option:nth-child(3)'), '0:10  Force · 0 screenshots · 0:10 long');
  await click('#filter-toggle');
  await click('[data-topic="topic:forces"]');
  assert.equal(await text('#result-count'), '3 notes · 1 video');
  await click('[data-topic="unlabeled"]');
  assert.equal(await text('#result-count'), '1 note · 1 video');
  await click('[data-topic=""]');
  await select('#sort', 'timestamp');
  await select('#group', 'video');
  await click('[data-layout="list"]');
  assert.equal(await evaluate(library, 'document.querySelector(".note-grid").dataset.layout'), 'list');
  await click('[data-layout="study"]');
  assert.equal(await evaluate(library, 'document.querySelector(".note-grid").dataset.layout'), 'study');
  await click('.picture[aria-label="View Newton’s second law"]');
  await until(() => evaluate(library, 'document.querySelector("#full-image").naturalWidth === 640 && document.querySelector("#full-image").naturalHeight === 360'), 'windowed video bounds');
  await click('[data-close="viewer"]');
  await click('.picture[aria-label="View Crop of the equation"]');
  await until(() => evaluate(library, 'document.querySelector("#full-image").naturalWidth === 320'), 'cropped image width');
  assert.equal(await evaluate(library, 'document.querySelector("#watch").href'), fixtureUrl + '&t=0');
  assert.equal(await text('#viewer-body'), 'Force changes momentum.');
  assert.equal(await text('#viewer-topic button'), 'Forces');
  await click('#edit-start');
  await evaluate(library, 'document.querySelector("#edit-label").value = "Edited crop"; document.querySelector("#edit").requestSubmit()');
  await until(async () => (await text('#viewer-title')) === 'Edited crop', 'edited note');
  await click('[data-close="viewer"]');
  await click('.favorite[aria-label="Favorite Edited crop"]');
  await until(() => evaluate(library, 'document.querySelector(\'.favorite[aria-label="Favorite Edited crop"]\')?.getAttribute("aria-pressed") === "true"'), 'favorite flag');
  await click('#export-menu');
  await evaluate(library, 'window.backupBlob = null; URL.createObjectURL = ((original) => blob => { if (blob.type === "application/json") window.backupBlob = blob; return original.call(URL, blob); })(URL.createObjectURL);');
  await click('#backup');
  await until(() => evaluate(library, '!!window.backupBlob'), 'JSON backup');
  assert.deepEqual(await evaluate(library, 'window.backupBlob.text().then(text => {const data = JSON.parse(text); return [data.entries.length, data.topics, data.lastTopicId];})'), [4, ['Forces'], 'forces']);
  await click('[data-close="transfer"]');
  await click('.picture[aria-label="View Edited crop"]');
  await click('#delete-start');
  await click('#delete button[type="submit"]');
  await until(async () => (await text('#result-count')) === '3 notes · 1 video', 'deleted note');
  await click('#export-menu');
  await evaluate(library, `(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([window.backupBlob], 'backup.json', {type:'application/json'}));
    const input = document.querySelector('#import-file');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  })()`);
  await until(async () => (await text('#transfer-status')).includes('Imported 1 note. Kept 3 existing notes.'), 'restored backup');
  await evaluate(library, 'window.print = () => { window.printEntries = document.querySelectorAll("#printout article img").length; }');
  await click('#print');
  await until(() => evaluate(library, 'window.printEntries === 4'), 'printable filtered notes');
  await cdp('Page.reload', {}, library);
  await until(async () => (await text('#result-count')) === '4 notes · 1 video', 'persisted notes after reload');
  assert.equal(await text('#page-title'), 'Newton’s Laws');
  await click('[data-collection="all"]');
  assert.equal(await evaluate(library, 'document.querySelector(".note-grid").dataset.layout'), 'study');
  await click('#manage-topics');
  await click('[data-remove-topic="forces"]');
  await click('#remove-submit');
  await until(async () => (await text('#manage-status')) === 'Label deleted. Kept 3 captures.', 'managed topic deletion');
  await click('[data-close="topic-manager"]');
  assert.equal(await text('#result-count'), '4 notes · 1 video');
  await cdp('Page.bringToFront', {}, lecture);
  await openCapture('frame');
  assert.equal(await composer(`${find}.querySelector('#sn-topic').value`), '');
  await composer(`${find}.querySelector('header button').click()`);

  await cdp('Page.bringToFront', {}, library);
  await click('#folders-open');
  await evaluate(library, 'document.querySelector("#folder-name").value = "Exam week"; document.querySelector("#create-folder").requestSubmit()');
  await until(async () => (await text('#folder-status')).includes('Folder ready'), 'created custom folder');
  await click('[data-close="folder-manager"]');
  await click('.picture[aria-label="View Edited crop"]');
  await click('#edit-start');
  await evaluate(library, `(() => {
    document.querySelector('#edit-folder').value = 'Exam week';
    document.querySelector('#edit-prompt').value = 'What changes when the mass doubles?';
    document.querySelector('#edit').requestSubmit();
  })()`);
  await until(async () => (await text('#viewer-source')).includes('Exam week'), 'organized capture in folder');
  const originalSerial = (await text('#viewer-source')).split(' · ')[0];
  await click('#recall-toggle');
  assert.equal(await text('#recall-question'), 'What changes when the mass doubles?');
  assert.equal(await evaluate(library, 'getComputedStyle(document.querySelector("#full-image")).visibility'), 'hidden');
  await click('#reveal');
  assert.equal(await evaluate(library, 'getComputedStyle(document.querySelector("#full-image")).visibility'), 'visible');
  await click('#review-toggle');
  await until(async () => (await text('#review-toggle')) === 'Mark reviewed', 'review queue flag');
  await until(() => evaluate(library, '!document.querySelector("#mark-start").disabled'), 'image ready to mark up');
  await click('#mark-start');
  await until(() => evaluate(library, '!document.querySelector("#mark-tools").hidden'), 'markup editor');
  await select('#mark-tool', 'text');
  const rect = await evaluate(library, `(() => {
    document.querySelector('#mark-text').value = 'Check the units';
    const {x, y, width, height} = document.querySelector('#mark-canvas').getBoundingClientRect();
    return {x: x + width * .25, y: y + height * .25};
  })()`);
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...rect, button: 'left', clickCount: 1 }, library);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...rect, button: 'left', clickCount: 1 }, library);
  await until(() => evaluate(library, '!document.querySelector("#mark-undo").disabled'), 'text placed on image');
  await select('#mark-tool', 'pen');
  const pen = await evaluate(library, `(() => {
    const {x, y, width, height} = document.querySelector('#mark-canvas').getBoundingClientRect();
    return {start: {x: x + width * .2, y: y + height * .7}, end: {x: x + width * .55, y: y + height * .74}};
  })()`);
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...pen.start, button: 'left', clickCount: 1 }, library);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pen.end, button: 'left', buttons: 1 }, library);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...pen.end, button: 'left', clickCount: 1 }, library);
  await evaluate(library, 'document.querySelector("#mark-tools").requestSubmit()');
  await until(() => evaluate(library, '!document.querySelector("#download-original").hidden'), 'non-destructive markup saved');
  await click('[data-close="viewer"]');
  await click('#folders button');
  assert.equal(await text('#result-count'), '1 note · 1 video');
  await click('#quiz');
  assert.equal(await text('#recall-question'), 'What changes when the mass doubles?');
  await click('[data-close="viewer"]');
  await click('[data-collection="all"]');
  await cdp('Page.bringToFront', {}, lecture);

  async function saveUsingEarlier(mode, title) {
    await openCapture('frame');
    await composer(`(() => {
      const root = ${find};
      root.querySelector('.board-options').open = true;
      const earlier = root.querySelector('[aria-label="Earlier screenshot"]');
      earlier.value = [...earlier.options].find(option => option.textContent.endsWith('Edited crop')).value;
      const destination = root.querySelector('[aria-label="How to save this frame"]');
      destination.value = ${JSON.stringify(mode)};
      destination.dispatchEvent(new Event('change'));
      if (${JSON.stringify(title)}) root.querySelector('input[maxlength="120"]').value = ${JSON.stringify(title)};
    })()`);
    await until(() => composer(`! ${find}.querySelector('.earlier img').hidden`), 'earlier screenshot preview');
    if (mode === 'replace') {
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 920, deviceScaleFactor: 1, mobile: false }, lecture);
      const comparison = await cdp('Page.captureScreenshot', { format: 'png' }, lecture);
      await writeFile(join(output, 'board-update.png'), Buffer.from(comparison.data, 'base64'));
      await cdp('Emulation.clearDeviceMetricsOverride', {}, lecture);
    }
    await composer(`${find}.querySelector('form').requestSubmit()`);
    await until(() => composer(`!${find}?.querySelector('form')`), 'capture completed');
  }
  await saveUsingEarlier('series', 'Complete force diagram');
  await saveUsingEarlier('replace', '');
  await cdp('Page.bringToFront', {}, library);
  await until(async () => (await text('#result-count')) === '5 notes · 1 video', 'replace preserved count');
  await select('#group', 'board');
  const series = await evaluate(library, `[...document.querySelectorAll('.group')].find(group => group.querySelector('h2').textContent === 'Edited crop')?.querySelectorAll('.card').length`);
  assert.equal(series, 2);
  await click('.picture[aria-label="View Edited crop"]');
  await until(() => evaluate(library, 'document.querySelector("#full-image").naturalWidth === 640'), 'updated image');
  assert.equal((await text('#viewer-source')).split(' · ')[0], originalSerial);
  await until(() => evaluate(library, '!document.querySelector("#version-list").hidden'), 'frame history shown');
  await evaluate(library, 'document.querySelector("#version-list").open = true');
  await click('#versions button');
  await until(() => evaluate(library, 'document.querySelector("#full-image").naturalWidth === 320'), 'archived crop and markup loaded');
  await click('#version-restore');
  await until(() => evaluate(library, 'document.querySelector("#full-image").naturalWidth === 320 && document.querySelector("#version-actions").hidden'), 'restored earlier version');
  assert.equal((await text('#viewer-source')).split(' · ')[0], originalSerial);
  await click('[data-close="viewer"]');
  await click('#folders button');
  assert.equal(await text('#result-count'), '2 notes · 1 video');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, library);
  await evaluate(library, 'document.querySelector(\'.picture[aria-label="View Edited crop"]\').click()', true);
  await until(() => evaluate(library, 'document.querySelector("#full-image").naturalWidth === 320'), 'full-screen viewer image');
  await until(() => evaluate(library,
    'Math.abs(document.querySelector("#viewer").getBoundingClientRect().width - innerWidth) < 1'), 'edge-to-edge viewer bounds');
  await until(() => evaluate(library, '!!document.fullscreenElement'), 'native browser full screen');
  await until(() => evaluate(library, 'document.querySelector("#viewer").dataset.detailsArea === "right"'), 'notes in portrait image gutter');
  assert.ok(await evaluate(library, `(() => {
    const figure = document.querySelector('#frame-canvas').getBoundingClientRect();
    const photo = document.querySelector('#full-image');
    const panel = document.querySelector('#viewer-details').getBoundingClientRect();
    const right = (figure.width + figure.height * photo.naturalWidth / photo.naturalHeight) / 2;
    return panel.left >= right && figure.height === innerHeight && figure.width === innerWidth;
  })()`));
  const viewerShot = await cdp('Page.captureScreenshot', { format: 'png' }, library);
  await writeFile(join(output, 'full-screen-viewer.png'), Buffer.from(viewerShot.data, 'base64'));
  const nextButton = await evaluate(library, '!document.querySelector("#next").disabled') ? '#next' : '#previous';
  await click(nextButton);
  await until(async () => (await text('#viewer-title')) === 'Complete force diagram', 'directional frame navigation');
  await until(() => evaluate(library, `document.querySelector('#full-image').naturalWidth === 640
    && document.querySelector('#viewer-details').hidden`), 'wide photo retains full screen without notes rail');
  const frameBounds = () => evaluate(library, `(() => {
    const {x,y,width,height} = document.querySelector('#frame-canvas').getBoundingClientRect();
    return {x,y,width,height};
  })()`);
  const bounds = await frameBounds();
  assert.deepEqual(bounds, await evaluate(library, '({x: 0, y: 0, width: innerWidth, height: innerHeight})'));
  const pressQ = async () => {
    const key = { key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 };
    await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key }, library);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...key }, library);
  };
  await pressQ();
  assert.equal(await evaluate(library, 'document.querySelector("#viewer-details").hidden'), false);
  assert.deepEqual(await frameBounds(), bounds);
  await pressQ();
  assert.equal(await evaluate(library, 'document.querySelector("#viewer-details").hidden'), true);
  await until(() => evaluate(library, 'document.querySelector("#full-image").getAnimations().length === 0'), 'completed slide transition');
  const wideShot = await cdp('Page.captureScreenshot', { format: 'png' }, library);
  await writeFile(join(output, 'full-screen-wide.png'), Buffer.from(wideShot.data, 'base64'));
  await click('[data-close="viewer"]');
  await click('#export-menu');
  await evaluate(library, 'window.backupBlob = null; URL.createObjectURL = ((original) => blob => { if (blob.type === "application/json") window.backupBlob = blob; return original.call(URL, blob); })(URL.createObjectURL);');
  await click('#backup');
  const exported = await until(() => evaluate(library, 'window.backupBlob?.text().then(JSON.parse)'), 'advanced backup payload');
  const board = exported.entries.find(entry => entry.note.label === 'Edited crop');
  assert.ok(board.note.boardId);
  assert.equal(board.note.marks[0].text, 'Check the units');
  assert.equal(board.note.marks[1].kind, 'pen');
  assert.ok(board.note.marks[1].points.length > 1);
  assert.equal(board.versions.length, 1);
  assert.deepEqual(exported.folders, ['Exam week']);
  await click('[data-close="transfer"]');
  await click('.picture[aria-label="View Edited crop"]');
  await click('#delete-start');
  await click('#delete button[type="submit"]');
  await until(async () => (await text('#result-count')) === '1 note · 1 video', 'capture removed before round-trip');
  await click('#export-menu');
  await evaluate(library, `(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([window.backupBlob], 'advanced-backup.json', {type: 'application/json'}));
    const input = document.querySelector('#import-file');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  })()`);
  await until(async () => (await text('#transfer-status')).includes('Imported 1 note. Kept 4 existing notes.'), 'advanced backup restored');
  await click('[data-close="transfer"]');
  await click('.picture[aria-label="View Edited crop"]');
  await until(() => evaluate(library, '!document.querySelector("#download-original").hidden && !document.querySelector("#version-list").hidden'),
    'restored markup and frame history');
  assert.equal((await text('#viewer-source')).split(' · ')[0], originalSerial);
  await click('[data-close="viewer"]');
  await click('[data-collection="all"]');
  await cdp('Page.bringToFront', {}, lecture);
  await openCapture('frame');
  await pressEditorKey('Tab', 9);
  await cdp('Input.insertText', { text: 'Heading two Worked example. Pointer one Draw the forces. Pointer inside one Check angles.' }, lecture);
  await composer(`${find}.querySelector('input[maxlength="120"]').value = 'Voice capture';
    ${find}.querySelector('form').requestSubmit();`);
  await until(() => composer(`!${find}?.querySelector('form')`), 'saved dictated capture');
  await cdp('Page.bringToFront', {}, library);
  await until(() => evaluate(library, '!!document.querySelector(\'.picture[aria-label="View Voice capture"]\')'), 'dictated capture in library');
  await click('.picture[aria-label="View Voice capture"]');
  assert.equal(await text('#viewer-body .dictated-heading'), 'Worked example:');
  assert.equal(await evaluate(library, 'document.querySelector("#viewer-body .dictated-point:last-child").style.getPropertyValue("--point-depth")'), '1');
  await click('[data-close="viewer"]');
  if (speechFixture) {
    await cdp('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'granted', origin });
    const { targetId: setupId } = await cdp('Target.createTarget', { url: origin + '/voice/setup.html' });
    const setup = await attach(setupId);
    await cdp('Page.bringToFront', {}, setup);
    await until(() => evaluate(setup, "document.readyState === 'complete' && !!document.querySelector('#allow')"), 'microphone setup page');
    await evaluate(setup, "document.querySelector('#allow').click()", true);
    await until(() => evaluate(setup, "document.querySelector('#status').textContent.includes('Microphone ready')"), 'extension microphone permission');
    await cdp('Page.bringToFront', {}, lecture);
    await pressCaptureKey('KeyS');
    await until(() => composer(`!!${find}?.querySelector('form')`), 'capture opens with the microphone off');
    assert.equal(await composer(`${find}.activeElement.id`), 'sn-topic');
    assert.equal(await composer(`${find}.querySelector('.voice-meter').hidden`), true);
    await qKey('rawKeyDown');
    await until(() => composer(`${find}.querySelector('.voice-status').textContent.includes('Recording topic')`), 'holding Q records the topic');
    assert.equal(await composer(`${find}.querySelector('.voice-meter').hidden`), false);
    await until(() => composer(`/ask|country|american/i.test(${find}.querySelector('[data-voice-field="topic"] .voice-draft-text').textContent)`),
      'live Whisper draft', 25000);
    if (speechFixture.endsWith('-pause.wav')) {
      await until(() => composer(`${find}.querySelector('[data-voice-field="topic"]').dataset.settled === 'true'`),
        'pause refines the draft', 20000);
    }
    await qKey('keyUp');
    assert.equal(await composer(`${find}.querySelector('.voice-meter').hidden`), true);
    await pressEditorKey('Tab', 9);
    assert.equal(await composer(`${find}.activeElement.tagName`), 'TEXTAREA');
    assert.equal(await composer(`${find}.querySelector('.voice-meter').hidden`), true);
    await qKey('rawKeyDown');
    await until(() => composer(`${find}.querySelector('.voice-status').textContent.includes('Recording study note')`), 'holding Q records the study note');
    await delay(5700);
    await qKey('keyUp');
    await pressEditorKey('Tab', 9);
    assert.equal(await composer(`${find}.activeElement.maxLength`), 500);
    assert.equal(await composer(`${find}.querySelector('.voice-meter').hidden`), true);
    await qKey('rawKeyDown');
    await until(() => composer(`${find}.querySelector('.voice-status').textContent.includes('Recording recall question')`), 'holding Q records the recall question');
    await delay(5700);
    await qKey('keyUp');
    await until(() => composer(`${find}.querySelector('.voice-status').dataset.recording === 'false'`), 'transcription finished after releasing Q', 50000);
    const transcripts = await composer(`['#sn-topic', 'textarea', '.capture-fields input[maxlength="500"]']
      .map(selector => ${find}.querySelector(selector).value)`);
    assert.ok(transcripts.every(value => value.trim()), JSON.stringify(transcripts));
    assert.match(transcripts.join(' '), /ask|country|american/i);
    await composer(`${find}.querySelector('header button').click()`);
    await pressCaptureKey('KeyS');
    await until(() => composer(`!!${find}?.querySelector('form')`), 'next capture stays idle');
    await qKey('rawKeyDown');
    await until(() => composer(`${find}.querySelector('.voice-status').textContent.includes('Recording topic')`), 'next capture records only on Q');
    await pressEditorKey('Escape', 27);
    await qKey('keyUp');
    assert.equal(await composer(`${find}.querySelector('.voice-meter').hidden`), true);
    await cdp('Input.insertText', { text: 'Typed after stopping.' }, lecture);
    assert.equal(await composer(`${find}.querySelector('#sn-topic').value`), 'Typed after stopping.');
    await pressEditorKey('Escape', 27);
    await until(() => composer(`!${find}?.querySelector('form')`), 'second Escape cancels active capture');
    await pressCaptureKey('KeyS');
    await until(() => composer(`!!${find}?.querySelector('form')`), 'new capture after Escape');
    await qKey('rawKeyDown');
    await until(() => composer(`${find}.querySelector('.voice-status').textContent.includes('Recording topic')`), 'cancel released the microphone for the next capture');
    await composer(`${find}.querySelector('header button').click()`);
    await qKey('keyUp');
    console.log('Bundled Whisper recorded only while Q was held and finalized all three fields offline.');
  }
  const { targetId: popupId } = await cdp('Target.createTarget', { url: origin + '/popup/index.html' });
  const popup = await attach(popupId);
  await until(() => evaluate(popup, 'document.querySelector("#frame-key")?.textContent'), 'visible shortcut badge');
  const badge = await evaluate(popup, `(() => {
    const style = getComputedStyle(document.querySelector('#frame-key'));
    return [style.color, style.backgroundColor];
  })()`);
  assert.deepEqual(badge, ['rgb(255, 255, 255)', 'rgb(22, 57, 46)']);
  console.log('Chromium smoke passed: official cover selection, thumbnail and capture stacks, Back and Forward, compact gallery cards, capture layout, keyboard shortcuts, dictation, and library workflows.');
  await cdp('Browser.close').catch(() => {});
} finally {
  socket?.close();
  browser.kill();
}
