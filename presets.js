const presetPrefix = "preset:";
async function readPresets() {
  const data = await chrome.storage.local.get(null);
  return Object.entries(data).filter(([id]) => id.startsWith(presetPrefix))
    .map(([id, preset]) => ({...preset, id})).sort((a,b) => a.name.localeCompare(b.name, "ru"));
}

const exportFormats = ["jpeg", "png", "webp", "avif", "jpg", "jxl", "gif", "bmp", "tif", "tiff", "ico", "svg", "eps", "psd"];
const formatKey = format => "quick:" + format;

async function selectedFormats() {
  const defaults = Object.fromEntries(exportFormats.map(format => [
    formatKey(format), format === "jpeg" || format === "png"
  ]));
  const preferences = await chrome.storage.local.get(defaults);
  return exportFormats.filter(format => preferences[formatKey(format)]);
}
