export function fittedFrame(viewportWidth, viewportHeight, imageWidth, imageHeight) {
  if (Math.min(viewportWidth, viewportHeight, imageWidth, imageHeight) <= 0) return null;
  const scale = Math.min(viewportWidth / imageWidth, viewportHeight / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return { width, height, side: (viewportWidth - width) / 2, end: (viewportHeight - height) / 2 };
}

export function notesPlacement(frame) {
  if (frame?.side >= 245) return { area: 'right', size: Math.floor(frame.side) - 22 };
  if (frame?.end >= 126) return { area: 'bottom', size: Math.floor(frame.end) - 16 };
  return { area: 'overlay', size: 0 };
}
