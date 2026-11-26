const formats = ["original", "png", "jpg", "webp", "bmp", "custom"];
const labels = ["Исходный файл", "PNG", "JPG", "WebP", "BMP", "Окно экспорта…"];
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({id: "photo", title: "Скачать изображение как", contexts: ["image"]});
  chrome.contextMenus.create({id: "fileLink", title: "Скачать исходный файл по ссылке", contexts: ["link"]});
  formats.forEach((id, index) => chrome.contextMenus.create({
    id, parentId: "photo", title: labels[index], contexts: ["image"]
  }));
});
chrome.contextMenus.onClicked.addListener(async (info) => {
  const link = info.menuItemId === "fileLink";
  const url = link ? info.linkUrl : info.srcUrl;
  if (!url || (!link && !formats.includes(info.menuItemId))) return;
  const key = crypto.randomUUID();
  await chrome.storage.session.set({[key]: {url, mode: link ? "original" : info.menuItemId}});
  await chrome.windows.create({type: "popup", width: 850, height: 620, url: chrome.runtime.getURL("save.html#" + key)});
});
