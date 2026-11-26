// Runs in the selected page and returns only image metadata.
function scanPage() {
  const groups = new Map();
  function absolute(value) {
    try {
      const url = new URL(value, document.baseURI);
      return /^(https?:|file:|blob:|data:)$/.test(url.protocol) ? url.href : "";
    } catch { return ""; }
  }
  for (const img of document.images) {
    const url = img.currentSrc || img.src;
    if (!url) continue;
    const variants = groups.get(url)?.variants || new Set([url]);
    if (img.src) variants.add(img.src);
    const picture = img.closest("picture");
    for (const node of [img, ...(picture?.querySelectorAll("source[srcset]") || [])]) {
      // A source URL may itself contain commas, notably in a data URL.
      const set = node.getAttribute("srcset") || "";
      for (const match of set.matchAll(/(?:^|[,\s]+)([^\s,]+(?:,[^\s,]+)*),*(?:\s+[\d.]+[wx])?/g)) {
        const candidate = absolute(match[1]);
        if (candidate) variants.add(candidate);
      }
    }
    const link = img.closest("a[href]")?.href;
    const linked = groups.get(url)?.linked || new Set();
    if (link && /^https?:/i.test(link) && !variants.has(link)) {
      linked.add(link);
      variants.add(link);
    }
    groups.set(url, {url, variants, linked, alt:img.alt, w:img.naturalWidth, h:img.naturalHeight,
      logo:/\b(logo|icon|avatar)\b|логотип/i.test([img.alt,img.className,img.id].join(" "))});
  }
  return Array.from(groups.values(), item => ({...item, variants:[...item.variants], linked:[...item.linked]}))
    .sort((a,b) => b.w*b.h-a.w*a.h);
}
async function pageEntries(tab, frameId = 0) {
  const [frame] = await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[frameId]},func:scanPage});
  return frame.result;
}
async function loadPhoto(url, file) {
  let blob = file;
  if (!blob) {
    const response = await fetch(url,{credentials:"include",signal:AbortSignal.timeout(15000)});
    if (!response.ok || /text\/html/i.test(response.headers.get("content-type") || "")) {
      await response.body?.cancel();
      throw Error("Сайт не предоставил изображение.");
    }
    blob = await response.blob();
  }
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  try { await image.decode(); }
  catch { URL.revokeObjectURL(image.src); throw Error("Этот исходник не удалось открыть."); }
  return {image, url:url || image.src, name:file?.name};
}
async function bestPhoto(entry) {
  let best;
  const options = [];
  for (const url of new Set([entry.url,...entry.variants])) {
    let item;
    try {
      // An enclosing link can also lead to a product page or a navigation action.
      if (entry.linked?.includes(url) && !/\.(?:jpe?g|png|gif|webp|avif|bmp|svg|ico|tiff?|jxl)(?:[?#]|$)/i.test(url)) {
        const head = await fetch(url, {method:"HEAD", credentials:"include", signal:AbortSignal.timeout(5000)});
        if (!head.ok || !head.headers.get("content-type")?.toLowerCase().startsWith("image/")) continue;
      }
      item = await loadPhoto(url);
    } catch { continue; }
    const {naturalWidth:w,naturalHeight:h} = item.image;
    options.push({url,w,h});
    if (!best || w*h > best.image.naturalWidth*best.image.naturalHeight) {
      if (best) URL.revokeObjectURL(best.image.src);
      best = item;
    } else URL.revokeObjectURL(item.image.src);
  }
  if (!best) throw Error("Сайт не предоставил доступный исходник.");
  return {best,options};
}
