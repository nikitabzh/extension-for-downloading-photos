import { initializeImageMagick, ImageMagick } from "./vendor/magick.mjs";

self.onmessage = async ({data}) => {
  try {
    const wasm = await fetch("./vendor/magick.wasm").then(response => response.arrayBuffer());
    await initializeImageMagick(new Uint8Array(wasm));
    const pixels = new Uint8Array(await data.png.arrayBuffer());
    ImageMagick.read(pixels, image => {
      image.quality = data.quality;
      image.write(data.format, bytes => self.postMessage({blob: new Blob([bytes])}));
    });
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
