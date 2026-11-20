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
