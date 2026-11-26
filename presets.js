const presetPrefix = "preset:";
async function readPresets() {
  const data = await chrome.storage.local.get(null);
  return Object.entries(data).filter(([id]) => id.startsWith(presetPrefix))
    .map(([id, preset]) => ({...preset, id})).sort((a,b) => a.name.localeCompare(b.name, "ru"));
}
