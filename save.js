const el = id => document.getElementById(id);
const form = document.querySelector("form");
const photo = el("preview");
const statusText = message => { el("status").textContent = message; };
let source;

function bmp(canvas, ctx) {
  const {width, height} = canvas;
  const stride = Math.ceil(width * 3 / 4) * 4;
  const bytes = new Uint8Array(54 + stride * height);
  const header = new DataView(bytes.buffer);
  bytes.set([66, 77]);
  for (const [offset, value] of [[2, bytes.length], [10, 54], [14, 40], [18, width], [22, height], [34, stride * height]]) {
    header.setUint32(offset, value, true);
  }
  header.setUint16(26, 1, true);
  header.setUint16(28, 24, true);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  for (let y = 0; y < height; y++) {
    let dest = 54 + (height - 1 - y) * stride;
    let src = y * width * 4;
    for (let x = 0; x < width; x++, src += 4) {
      bytes[dest++] = pixels[src + 2];
      bytes[dest++] = pixels[src + 1];
      bytes[dest++] = pixels[src];
    }
  }
  return new Blob([bytes], {type: "image/bmp"});
}

function canvasBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === mime) resolve(blob);
    else reject(Error("Не удалось закодировать изображение."));
  }, mime, quality));
}

async function encode(canvas, ctx, format) {
  const quality = Number(el("quality").value) || 94;
  if (format === "bmp") return bmp(canvas, ctx);
  if (["png", "jpg", "jpeg", "webp"].includes(format)) {
    return canvasBlob(canvas, "image/" + (format === "jpg" ? "jpeg" : format), quality / 100);
  }
  if (format === "svg") {
    return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}"><image width="100%" height="100%" href="${canvas.toDataURL()}"/></svg>`], {type: "image/svg+xml"});
  }
  const png = await canvasBlob(canvas, "image/png");
  const worker = new Worker("encoder.js", {type: "module"});
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({data}) => data.error ? reject(Error(data.error)) : resolve(data.blob);
      worker.onerror = event => reject(Error(event.message || "Ошибка кодировщика."));
      worker.postMessage({png, format: format === "tif" ? "TIFF" : format.toUpperCase(), quality});
    });
  } finally {
    worker.terminate();
  }
}

function showFormatOptions() {
  const format = el("format").value;
  const adjustable = ["jpg", "jpeg", "webp", "avif", "jxl"].includes(format);
  el("qualityRow").hidden = !adjustable;
  el("quality").disabled = !adjustable;
  const hints = {gif: "Один кадр, до 256 цветов.", svg: "Фотография будет встроена в SVG как PNG.", eps: "Растровая фотография в EPS.", ico: "До 256 × 256 пикселей.", psd: "Плоское изображение для Photoshop."};
  el("hint").textContent = hints[format] || "";
}
el("format").onchange = showFormatOptions;

async function save() {
  const width = el("w").valueAsNumber;
  const height = el("h").valueAsNumber;
  if (!form.reportValidity()) return;
  if (width * height > 48000000) throw Error("Выберите размер до 48 мегапикселей.");
  const format = el("format").value;
  if (format === "ico" && Math.max(width, height) > 256) throw Error("Для ICO задайте размер до 256 × 256 пикс.");
  statusText("Подготовка файла…");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (["jpg", "jpeg", "bmp", "eps"].includes(format)) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, width, height);
  const blob = await encode(canvas, ctx, format);
  const path = new URL(source);
  let name = ["http:", "https:", "file:"].includes(path.protocol) ? path.pathname.split("/").pop() : "";
  try { name = decodeURIComponent(name); } catch {}
  name = name.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}_ -]/gu, "_").trim().slice(0, 100) || "photo";
  const link = URL.createObjectURL(blob);
  try {
    await chrome.downloads.download({url: link, filename: name + "." + format});
    statusText("Скачивание началось.");
  } finally {
    setTimeout(() => URL.revokeObjectURL(link), 60000);
  }
}
async function runSave() {
  const button = form.querySelector("button");
  button.disabled = true;
  try { await save(); } catch (error) { statusText(error.message); }
  finally { button.disabled = false; }
}
form.onsubmit = event => { event.preventDefault(); runSave(); };
for (const [field, other, axis] of [["w", "h", true], ["h", "w", false]]) {
  el(field).oninput = () => {
    if (!el("lock").checked || !el(field).validity.valid) return;
    const ratio = photo.naturalWidth / photo.naturalHeight;
    el(other).value = Math.max(1, Math.round(el(field).valueAsNumber * (axis ? 1 / ratio : ratio)));
  };
}
el("lock").onchange = () => el("w").oninput();

async function init() {
  const key = location.hash.slice(1);
  const job = (await chrome.storage.session.get(key))[key];
  if (!job) throw Error("Снова выберите изображение через меню правой кнопки мыши.");
  await chrome.storage.session.remove(key);
  source = job.url;
  if (job.mode === "original") {
    await chrome.downloads.download({url: source});
    window.close();
    return;
  }
  const response = await fetch(source, {credentials: "include"});
  if (!response.ok) throw Error("Сайт вернул ошибку " + response.status);
  photo.src = URL.createObjectURL(await response.blob());
  await photo.decode();
  el("w").value = photo.naturalWidth;
  el("h").value = photo.naturalHeight;
  showFormatOptions();
  form.hidden = false;
  statusText("Исходный размер " + photo.naturalWidth + " × " + photo.naturalHeight + " пикс.");
  if (job.mode !== "custom") {
    el("format").value = job.mode;
    showFormatOptions();
    await runSave();
  }
}
init().catch(error => statusText("Не удалось открыть изображение. " + error.message));
