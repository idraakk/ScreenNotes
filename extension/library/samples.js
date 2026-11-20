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
