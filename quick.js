async function convertQuick({entry, preset, format}) {
  const {best} = await bestPhoto(entry);
  try {
    const width = best.image.naturalWidth;
    const height = best.image.naturalHeight;
    const scale = format === "ico" ? Math.min(1, 256 / Math.max(width, height)) : 1;
    const config = preset || {
      format, width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)),
      quality: 94, ratio: 0, lock: false, anchor: {x: 0.5, y: 0.5}
    };
    const blob = await renderImage(best.image, config);
    const url = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return {url, filename: baseName(best) + "." + config.format};
  } finally { URL.revokeObjectURL(best.image.src); }
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type !== "quick-export" || sender.id !== chrome.runtime.id) return;
  convertQuick(message).then(respond, error => respond({error: error.message}));
  return true;
});
