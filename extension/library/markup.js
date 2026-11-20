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
      const x = mark.at[0] * width;
      const y = mark.at[1] * height;
      ctx.strokeText(mark.text, x, y, Math.max(5, width - x));
      ctx.fillText(mark.text, x, y, Math.max(5, width - x));
    } else {
      const size = scale * (mark.kind === 'highlight' ? .035 : .008);
      ctx.globalAlpha = mark.kind === 'highlight' ? .38 : 1;
      ctx.lineWidth = Math.max(2, size);
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      if (mark.points.length === 1) {
        const [x, y] = mark.points[0];
        ctx.arc(x * width, y * height, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (const [index, [x, y]] of mark.points.entries()) {
          if (index) ctx.lineTo(x * width, y * height);
          else ctx.moveTo(x * width, y * height);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export async function markedImage(blob, marks) {
  if (!marks?.length) return blob;
  const image = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(image.width, image.height);
    draw(canvas, image, marks);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    image.close();
  }
}

export function markupEditor({ canvas, tool, color, text, textWrap, undo, clear, status }) {
  let image;
  let draft = [];
  let stroke;
  let generation = 0;
  const repaint = () => {
    if (!image) return;
    draw(canvas, image, stroke ? [...draft, stroke.mark] : draft);
    undo.disabled = clear.disabled = !draft.length;
  };
  function reset() {
    generation++;
    image?.close();
    image = stroke = undefined;
    draft = [];
    canvas.hidden = true;
  }
  async function open(blob, marks) {
    reset();
    const version = generation;
    const bitmap = await createImageBitmap(blob);
    if (version !== generation) { bitmap.close(); return false; }
    image = bitmap;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.style.setProperty('--mark-aspect', image.width / image.height);
    canvas.hidden = false;
    draft = normalizeMarks(marks);
    status.textContent = 'Draw on the frame or choose Text and click where it should go.';
    repaint();
    return true;
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    const bound = value => Math.min(1, Math.max(0, value));
    return [bound((event.clientX - rect.left) / rect.width), bound((event.clientY - rect.top) / rect.height)];
  }
  canvas.addEventListener('pointerdown', event => {
    if (!image || event.button !== 0 || stroke) return;
    if (draft.length >= 120) { status.textContent = 'This frame has reached 120 marks.'; return; }
    const at = point(event);
    if (tool.value === 'text') {
      if (!text.value.trim()) { status.textContent = 'Enter text before placing it.'; text.focus(); return; }
      draft.push({ kind: 'text', color: color.value, at, text: text.value });
      repaint();
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    stroke = { id: event.pointerId, mark: { kind: tool.value, color: color.value, points: [at] } };
    repaint();
  });
  canvas.addEventListener('pointermove', event => {
    if (stroke?.id !== event.pointerId || stroke.mark.points.length >= 1500) return;
    stroke.mark.points.push(point(event));
    repaint();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, event => {
    if (stroke?.id !== event.pointerId) return;
    if (type === 'pointerup') draft.push(stroke.mark);
    stroke = undefined;
    repaint();
  });
  tool.addEventListener('change', () => {
    textWrap.hidden = tool.value !== 'text';
    if (!textWrap.hidden) text.focus();
  });
  undo.addEventListener('click', () => { draft.pop(); repaint(); });
  clear.addEventListener('click', () => { draft = []; repaint(); });
  return { open, reset, value: () => normalizeMarks(draft) };
}
