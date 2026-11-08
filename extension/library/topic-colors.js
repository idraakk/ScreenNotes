export function topicColors(ids) {
  const colors = new Map();
  const used = new Set();
  for (const id of [...new Set(ids)].sort()) {
    if (!id) continue;
    let hash = 2166136261;
    for (const char of id) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
    let slot = hash >>> 0;
    while (used.has(slot)) slot = (slot + 1) >>> 0;
    used.add(slot);
    const hue = (slot % 36000) / 100;
    const saturation = 45 + (Math.floor(slot / 36000) % 22);
    const lightness = 30 + (Math.floor(slot / 792000) % 10);
    colors.set(id, 'hsl(' + hue + ' ' + saturation + '% ' + lightness + '%)');
  }
  return colors;
}
