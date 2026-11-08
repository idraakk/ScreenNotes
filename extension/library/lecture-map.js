import { formatTime } from '../lib/model.js';

const colors = ['#356c60', '#ab553b', '#476b96', '#917126', '#775a85', '#417983'];

function element(tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}

function track(label, entries, duration, choose, selected, captureCount = 0) {
  const group = element('div');
  group.className = 'map-row';
  const caption = element('div', label);
  const bar = element('div');
  bar.className = 'map-track';
  const picker = element('select');
  picker.setAttribute('aria-label', label);
  picker.add(new Option('All ' + label.toLowerCase(), ''));
  const listed = new Set();
  for (const [index, entry] of entries.entries()) {
    const span = (entries[index + 1]?.time ?? duration) - entry.time;
    const count = entry.count + (entry.count === 1 ? ' screenshot' : ' screenshots');
    const name = formatTime(entry.time) + '  ' + entry.title + ' · ' + count
      + (label === 'Chapters' ? ' · ' + formatTime(span) + ' long' : '');
    const button = element('button', entry.title + ' · ' + entry.count);
    button.type = 'button';
    button.title = name;
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-pressed', String(selected === entry.key));
    button.style.left = (100 * (captureCount ? entry.start / captureCount : entry.time / duration)) + '%';
    button.style.width = (100 * (captureCount ? entry.size / captureCount : span / duration)) + '%';
    button.style.backgroundColor = entry.color;
    button.onclick = () => choose(selected === entry.key ? '' : entry.key);
    if (!listed.has(entry.key)) {
      listed.add(entry.key);
      picker.add(new Option(name, String(index)));
      if (entry.key === selected) picker.value = String(index);
    }
    bar.append(button);
  }
  picker.onchange = () => choose(picker.value === '' ? '' : entries[Number(picker.value)].key);
  group.append(caption, bar, picker);
  return group;
}

export function renderLectureMap(container, notes, state, chooseTopic, chooseChapter, lookup, retry, topicPalette) {
  const indexWasOpen = container.dataset.video === state.video && container.querySelector('details')?.open;
  container.dataset.video = state.video;
  container.replaceChildren();
  container.hidden = !notes.length;
  if (!notes.length) return null;
  const ordered = [...notes].sort((a, b) => a.time - b.time || a.createdAt - b.createdAt);
  const last = ordered.at(-1).time;
  const known = ordered.reduce((max, n) => Math.max(max, n.duration || 0), 0);
  const extent = Math.max(lookup?.duration || 0, known, last, 1);
  const topics = [];
  const counts = new Map();
  for (const [index, note] of ordered.entries()) {
    const key = note.topicId ? 'topic:' + note.topicId : 'unlabeled';
    counts.set(key, (counts.get(key) || 0) + 1);
    const previous = topics.at(-1);
    if (previous?.key === key) previous.size++;
    else topics.push({ time: note.time, title: note.topicName || 'Unlabeled', key, start: index, size: 1,
      color: topicPalette.get(note.topicId) || '#626963' });
  }
  for (const topic of topics) topic.count = counts.get(topic.key);
  const chapters = lookup?.chapters?.length ? lookup.chapters : [...ordered].reverse().find(n => n.chapters?.length)?.chapters || [];
  const index = chapters.findIndex(c => c.time === state.chapter);
