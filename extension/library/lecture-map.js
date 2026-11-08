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
