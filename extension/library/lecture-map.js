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
