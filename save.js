const el = id => document.getElementById(id);
const form = document.querySelector("form");
const photo = el("preview");
const statusText = message => { el("status").textContent = message; };

function showFormatOptions() {
  const format = el("format").value;
  const adjustable = ["jpg", "jpeg", "webp", "avif", "jxl"].includes(format);
  el("qualityRow").hidden = !adjustable;
  el("quality").disabled = !adjustable;
  const available = supportsLimit(format);
  const limited = available && el("useLimit").checked;
  el("limitControls").hidden = !available;
  el("limitRow").hidden = !limited;
  el("limitKB").disabled = !limited;
  el("qualityLabel").textContent = limited ? "Макс. качество" : "Качество";
  const hints = {gif: "Один кадр, до 256 цветов.", svg: "Фотография будет встроена в SVG как PNG.", eps: "Растровая фотография в EPS.", ico: "До 256 × 256 пикселей.", psd: "Плоское изображение для Photoshop."};
  el("hint").textContent = hints[format] || "";
}
