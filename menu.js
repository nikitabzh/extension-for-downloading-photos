const formats = ["original", "png", "jpg", "webp", "bmp", "custom"];
const labels = ["Исходный файл", "PNG", "JPG", "WebP", "BMP", "Настроить в Кадро…"];
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({id: "photo", title: "Скачать изображение как", contexts: ["image"]});
  chrome.contextMenus.create({id: "fileLink", title: "Скачать исходный файл по ссылке", contexts: ["link"]});
  formats.forEach((id, index) => chrome.contextMenus.create({
    id, parentId: "photo", title: labels[index], contexts: ["image"]
  }));
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const link = info.menuItemId === "fileLink";
  const url = link ? info.linkUrl : info.srcUrl;
  if (!url || (!link && !formats.includes(info.menuItemId))) return;
  const key = 'export-' + tab.id;
  await chrome.storage.session.set({[key]: {url, mode: link ? "original" : info.menuItemId}});
  try {
    await chrome.action.openPopup({windowId: tab.windowId});
  } catch {
    await chrome.action.setBadgeText({tabId: tab.id, text: "1"});
  }
});
chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove("export-" + id));
