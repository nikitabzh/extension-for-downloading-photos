importScripts("presets.js");
let refresh = Promise.resolve();
function rebuild() {
  refresh = refresh.catch(console.error).then(async () => {
    const presets = await readPresets();
    await chrome.contextMenus.removeAll();
    const {linkShortcut} = await chrome.storage.local.get("linkShortcut");
    if (linkShortcut) chrome.contextMenus.create({id:"fileLink", title:"Скачать исходный файл по ссылке", contexts:["link"]});
    for (const preset of presets.filter(item => item.pinned)) {
      chrome.contextMenus.create({id:preset.id, title:preset.name, contexts:["image"]});
    }
  });
  return refresh;
}
chrome.runtime.onInstalled.addListener(rebuild);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.keys(changes).some(key => key.startsWith(presetPrefix) || key === "linkShortcut")) rebuild();
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "fileLink") {
    await chrome.downloads.download({url:info.linkUrl});
    return;
  }
  const preset = (await chrome.storage.local.get(info.menuItemId))[info.menuItemId];
  if (!preset?.pinned || !info.srcUrl) return;
  await chrome.storage.session.set({["export-" + tab.id]: {url:info.srcUrl, frameId:info.frameId || 0, preset}});
  try { await chrome.action.openPopup({windowId:tab.windowId}); }
  catch { await chrome.action.setBadgeText({tabId:tab.id,text:"1"}); }
});
chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove("export-" + id));
