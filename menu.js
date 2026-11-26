importScripts("presets.js", "gallery.js");
let refresh = Promise.resolve();
function rebuild() {
  refresh = refresh.catch(console.error).then(async () => {
    const presets = await readPresets();
    await chrome.contextMenus.removeAll();
    const {linkShortcut} = await chrome.storage.local.get("linkShortcut");
    if (linkShortcut) chrome.contextMenus.create({id:"fileLink", title:"Скачать исходный файл по ссылке", contexts:["link"]});
    for (const format of await selectedFormats()) {
      chrome.contextMenus.create({id:formatKey(format), title:"Скачать в " + format.toUpperCase(), contexts:["image"]});
    }
    for (const preset of presets.filter(item => item.pinned)) {
      chrome.contextMenus.create({id:preset.id, title:preset.name, contexts:["image"]});
    }
  });
  return refresh;
}
chrome.runtime.onInstalled.addListener(rebuild);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.keys(changes).some(key => key.startsWith(presetPrefix) || key.startsWith("quick:") || key === "linkShortcut")) rebuild();
});
let creatingDocument;
async function ensureConverter() {
  if (await chrome.offscreen.hasDocument()) return;
  if (!creatingDocument) {
    creatingDocument = chrome.offscreen.createDocument({
      url:"quick.html", reasons:["BLOBS","WORKERS"],
      justification:"Кодирование выбранного изображения для скачивания через контекстное меню."
    }).finally(() => { creatingDocument = undefined; });
  }
  await creatingDocument;
}

async function downloadFromMenu(info, tab) {
  if (info.menuItemId === "fileLink") {
    await chrome.downloads.download({url:info.linkUrl});
    return;
  }
  const format = exportFormats.find(value => formatKey(value) === info.menuItemId);
  const preset = format ? null : (await chrome.storage.local.get(info.menuItemId))[info.menuItemId];
  if ((!format && !preset?.pinned) || !info.srcUrl) return;
  let entry;
  try {
    const images = await pageEntries(tab, info.frameId || 0);
    entry = images.find(image => image.url === info.srcUrl) || images.find(image => image.variants.includes(info.srcUrl));
  } catch { /* The clicked URL is enough when the page cannot be inspected. */ }
  await ensureConverter();
  const result = await chrome.runtime.sendMessage({
    type:"quick-export", format, preset, entry:entry || {url:info.srcUrl, variants:[]}
  });
  if (!result?.url) throw Error(result?.error || "Не удалось преобразовать изображение.");
  await chrome.downloads.download({url:result.url, filename:result.filename});
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  downloadFromMenu(info, tab).catch(async error => {
    await chrome.storage.session.set({["export-" + tab.id]: {error:"Не удалось скачать: " + error.message}});
    await chrome.action.setBadgeText({tabId:tab.id,text:"!"});
    try { await chrome.action.openPopup({windowId:tab.windowId}); } catch {}
  });
});
chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove("export-" + id));
