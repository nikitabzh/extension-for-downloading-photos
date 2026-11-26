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

async function encode(canvas, ctx, format, quality) {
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

function cropRect(image, ratio, point) {
  const w = image.naturalWidth ?? image.width;
  const h = image.naturalHeight ?? image.height;
  const width = ratio ? Math.min(w,h*ratio) : w;
  const height = ratio ? Math.min(h,w/ratio) : h;
  return {x:(w-width)*point.x,y:(h-height)*point.y,width,height};
}
async function renderImage(image, config) {
  const rect = cropRect(image,config.ratio,config.anchor);
  const width = config.width;
  const height = config.lock ? Math.max(1,Math.round(width*rect.height/rect.width)) : config.height;
  if (![width,height].every(n=>Number.isInteger(n) && n>0 && n<=32767) || width*height>48000000)
    throw Error("Допустимый размер — до 32 767 пикселей по стороне и 48 Мп.");
  if (config.format==="ico" && Math.max(width,height)>256) throw Error("Для ICO задайте размер до 256 × 256.");
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    if (["jpg","jpeg","bmp","eps"].includes(config.format)) {
      ctx.fillStyle = "white"; ctx.fillRect(0,0,width,height);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image,rect.x,rect.y,rect.width,rect.height,0,0,width,height);
    return await encode(canvas,ctx,config.format,config.quality);
  } finally { canvas.width = canvas.height = 1; }
}
function baseName(item) {
  let name=item.name;
  if(!name && /^(https?|file):/.test(item.url)){
    name=new URL(item.url).pathname.split("/").pop();
    try {name=decodeURIComponent(name);} catch {}
  }
  return (name || "photo").replace(/\.[^.]+$/,"").replace(/[^\p{L}\p{N}_ -]/gu,"_").trim().slice(0,90) || "photo";
}
