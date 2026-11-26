async function convertQuick({entry, preset, format, sourceName}) {
  let best;
  try { ({best} = await bestPhoto(entry, true)); }
  catch (error) { return {sourceUnavailable: true, error: error.message}; }
  try {
    const width = best.image.naturalWidth ?? best.image.width;
    const height = best.image.naturalHeight ?? best.image.height;
    const scale = format === "ico" ? Math.min(1, 256 / Math.max(width, height)) : 1;
    const config = preset || {
      format, width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)),
      quality: 94, ratio: 0, lock: false, anchor: {x: 0.5, y: 0.5}
    };
    const blob = await renderImage(best.image, config);
    const url = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return {url, filename: baseName(sourceName ? {url:sourceName} : best) + "." + config.format};
  } finally { best.release(); }
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type !== "quick-export" || sender.id !== chrome.runtime.id) return;
  convertQuick(message).then(respond, error => respond({error: error.message}));
  return true;
});
