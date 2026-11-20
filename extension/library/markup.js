import { normalizeMarks } from '../lib/model.js';

function draw(canvas, image, marks) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  const scale = Math.min(width, height);
  for (const mark of marks) {
    ctx.save();
    ctx.fillStyle = ctx.strokeStyle = mark.color;
    if (mark.kind === 'text') {
      ctx.font = `650 ${Math.max(12, scale * .042)}px system-ui`;
      ctx.textBaseline = 'top';
      ctx.lineWidth = Math.max(2, scale * .007);
      ctx.strokeStyle = '#161420';
