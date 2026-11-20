import { topicId } from '../lib/model.js';

const physics = { playlistId: 'demo-physics', playlistTitle: 'Physics for Class 11th', channel: 'Sample lectures' };
const math = { playlistId: 'demo-math', playlistTitle: 'Calculus essentials', channel: 'Sample lectures' };
const motion = { ...physics, videoId: 'demo-motion', videoTitle: 'Motion in a straight line', playlistIndex: 1 };
const laws = { ...physics, videoId: 'demo-newtons', videoTitle: 'Newton’s laws of motion', playlistIndex: 2 };
const calculus = { ...math, videoId: 'demo-limits', videoTitle: 'Limits and continuity', playlistIndex: 1 };

export const samples = [
  { ...motion, label: 'Reading a velocity–time graph', body: 'Slope gives acceleration. The signed area under the line gives displacement.', tags: ['kinematics', 'exam'], time: 762, favorite: true, art: 'graph' },
  { ...motion, label: 'Equations of constant acceleration', body: 'These equations assume acceleration is constant over the interval.', tags: ['formula', 'kinematics'], time: 1134, art: 'formula' },
  { ...laws, label: 'Drawing the free-body diagram', body: 'Draw the forces on the block before choosing an axis or writing the net force.', tags: ['diagram', 'exam'], time: 485, favorite: true, art: 'forces' },
  { ...laws, label: 'Static and kinetic friction', body: 'Static friction adjusts up to its maximum value.', tags: ['formula'], time: 1043, art: 'friction' },
  { ...calculus, label: 'Approaching a limit from both sides', body: 'The two one-sided limits must agree for the limit to exist.', tags: ['limits', 'graph'], time: 366, art: 'limit' },
  { ...calculus, label: 'Definition of continuity', body: 'Check the function value, check the limit, then compare the two.', tags: ['limits'], time: 890, art: 'continuity' }
].map((note, index) => {
  const topicName = ['Kinematics', 'Equations', 'Forces', 'Friction', 'Limits', 'Continuity'][index];
  return { duration: 1500, chapters: [
    { time: 0, title: 'Introduction' }, { time: 240, title: note.videoTitle }, { time: 960, title: 'Worked examples' }
  ], kind: 'frame', favorite: false, ...note, topicName, topicId: topicId(topicName),
    serial: index % 2 + 1,
    boardId: index < 2 ? 'demo-board' : '',
    review: index === 0 || index === 2,
    prompt: index === 0 ? 'What do the slope and the signed area on a velocity–time graph represent?'
      : index === 2 ? 'Which forces act on the block, and which direction does each act?' : '',
    id: `demo-${index}`, createdAt: 1728050400000 - index * 3600000 };
});

const images = new Map();

export function sampleImage(note) {
  if (images.has(note.id)) return images.get(note.id);
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 506;
  const ink = canvas.getContext('2d');
  const light = ['formula', 'friction', 'continuity'].includes(note.art);
  const fg = light ? '#263750' : '#e6f8ec';
  const accent = light ? '#335ab1' : '#81e4bc';
  const gradient = ink.createLinearGradient(0, 0, 900, 506);
  gradient.addColorStop(0, light ? '#fcf6e9' : '#21443c');
  gradient.addColorStop(1, light ? '#e7e8f4' : '#10252a');
  ink.fillStyle = gradient;
  ink.fillRect(0, 0, 900, 506);
  ink.strokeStyle = light ? '#172d5911' : '#d9ffe717';
  for (let x = 24; x < 900; x += 28) ink.strokeRect(x, 0, 0.2, 506);
  for (let y = 16; y < 506; y += 28) ink.strokeRect(0, y, 900, 0.2);

  function text(value, x, y, size, color = fg, font = 'Georgia') {
    ink.fillStyle = color;
    ink.font = `${size}px ${font}`;
    ink.fillText(value, x, y);
  }
  function line(points, color = accent, width = 4) {
    ink.strokeStyle = color;
    ink.lineWidth = width;
    ink.lineJoin = 'round';
    ink.lineCap = 'round';
    ink.beginPath();
    ink.moveTo(...points[0]);
    for (const point of points.slice(1)) ink.lineTo(...point);
    ink.stroke();
  }
  function arrow(x1, y1, x2, y2, color = accent) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    line([[x1, y1], [x2, y2]], color);
    line([[x2 - 14 * Math.cos(a - 0.5), y2 - 14 * Math.sin(a - 0.5)], [x2, y2],
      [x2 - 14 * Math.cos(a + 0.5), y2 - 14 * Math.sin(a + 0.5)]], color);
  }

  text(note.videoTitle.toUpperCase(), 48, 58, 20, accent, 'monospace');
  text(note.label, 48, 110, 39);
  line([[48, 130], [850, 130]], accent, 1);

  if (note.art === 'graph' || note.art === 'limit') {
    arrow(125, 422, 530, 422, fg);
    arrow(125, 422, 125, 175, fg);
    if (note.art === 'graph') {
      ink.fillStyle = '#8df3c43a';
      ink.beginPath();
      for (const [x, y] of [[126, 420], [126, 374], [455, 213], [455, 420]]) ink.lineTo(x, y);
      ink.fill();
      line([[126, 374], [455, 213]]);
      text('velocity', 55, 168, 21);
      text('time', 514, 448, 21);
      text('slope = Δv / Δt', 559, 278, 30, accent);
      text('area = displacement', 559, 320, 27);
    } else {
      line([[131, 387], [219, 320], [313, 275], [414, 235], [503, 169]]);
      ink.beginPath();
      ink.fillStyle = '#193833';
      ink.arc(313, 275, 10, 0, 2 * Math.PI);
      ink.fill();
      ink.stroke();
      text('f(x)', 75, 171, 24);
      text('x', 521, 449, 24);
      text('x → a', 572, 265, 40, accent);
      text('left limit = right limit', 554, 323, 26);
    }
  } else if (note.art === 'forces') {
    line([[238, 348], [596, 348]], fg);
    line([[331, 348], [331, 251], [480, 251], [480, 348]], fg);
    arrow(405, 249, 405, 160);
    arrow(405, 350, 405, 447);
    arrow(482, 299, 607, 299);
    arrow(330, 299, 208, 299);
    text('N', 424, 179, 28);
    text('mg', 422, 435, 28);
    text('F', 617, 307, 28);
    text('f', 180, 307, 28);
    text('ΣF = ma', 647, 242, 39, accent);
  } else {
    const formulas = {
      formula: ['v = u + at', 's = ut + ½at²', 'v² = u² + 2as'],
      friction: ['0 ≤ fₛ ≤ μₛN', 'fₖ = μₖN', 'Friction opposes relative sliding.'],
      continuity: ['f(a) exists', 'lim f(x) exists as x → a', 'lim f(x) = f(a)']
    };
    for (const [index, formula] of formulas[note.art].entries()) text(formula, 76, 220 + index * 85, 45, index ? fg : accent);
  }
  const pending = new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.91));
  images.set(note.id, pending);
  return pending;
}

