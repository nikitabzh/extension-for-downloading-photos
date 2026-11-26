let current;
let entries = [];
const selected = new Set();
const center = () => ({x:0.5,y:0.5});
let anchor = center();
let revision = 0;
let cached;
let timer;
let estimating = false;
const clamp = value => Math.min(1,Math.max(0,value));
const activeTab = async () => (await chrome.tabs.query({active:true,currentWindow:true}))[0];

function settings() {
  return {limitKB:el("limitKB").disabled ? 0 : el("limitKB").valueAsNumber,format:el("format").value,quality:+el("quality").value,width:+el("w").value,
    height:+el("h").value,lock:el("lock").checked,ratio:+el("crop").value,anchor:{...anchor}};
}
function resizeFrom(axis) {
  const rect = cropRect(photo,+el("crop").value,anchor);
  if (axis === "w") el("h").value = Math.max(1,Math.round(+el("w").value*rect.height/rect.width));
  else el("w").value = Math.max(1,Math.round(+el("h").value*rect.width/rect.height));
}
function overlay() {
  const box = el("cropBox");
  box.hidden = !current || !+el("crop").value;
  if (box.hidden) return;
  const rect = cropRect(photo,+el("crop").value,anchor);
  const scale = Math.min(photo.clientWidth/photo.naturalWidth, photo.clientHeight/photo.naturalHeight);
  Object.assign(box.style,{
    left:((photo.clientWidth-photo.naturalWidth*scale)/2+rect.x*scale)+"px",
    top:((photo.clientHeight-photo.naturalHeight*scale)/2+rect.y*scale)+"px",
    width:rect.width*scale+"px",height:rect.height*scale+"px"
  });
}
function currentBlob() {
  if (!cached) cached = renderImage(photo,settings());
  return cached;
}
function offerReduction(error) {
  const button = el("reduce");
  if (!error.suggestion) return;
  const {width, height} = error.suggestion;
  button.hidden = false;
  button.textContent = "Применить " + width + " × " + height;
  button.onclick = () => {
    el("w").value = width;
    el("h").value = height;
    if (el("lock").checked) resizeFrom("w");
    changed();
  };
}
async function estimate() {
  if (estimating || !current || !form.checkValidity()) return;
  const version = revision;
  estimating = true;
  try {
    const blob = await currentBlob();
    if (version === revision) {
      const r = cropRect(photo,+el("crop").value,anchor);
      const enlarged = +el("w").value>Math.ceil(r.width) || +el("h").value>Math.ceil(r.height);
      el("weight").textContent = "Готовый файл · "+blob.size.toLocaleString("ru")+" Б"+(enlarged?" · Увеличение исходника":"");
    }
  } catch (error) { if (version===revision) { el("weight").textContent=error.message; offerReduction(error); } }
  finally { estimating=false; if (version!==revision) scheduleEstimate(); }
}
function scheduleEstimate() {
  clearTimeout(timer);
  timer=setTimeout(estimate,320);
}
function changed() {
  revision++; cached=null; el("reduce").hidden=true;
  showFormatOptions(); overlay();
  el("qVal").textContent=el("quality").value+"%";
  el("weight").textContent=form.checkValidity()?"Расчёт веса…":"Проверьте параметры экспорта.";
  scheduleEstimate();
}
const box=el("cropBox");
let drag;
box.onpointerdown=e=>{
  drag={x:e.clientX,y:e.clientY,point:{...anchor}};
  box.setPointerCapture(e.pointerId);
};
box.onpointermove=e=>{
  if (!drag) return;
  const rect=cropRect(photo,+el("crop").value,anchor);
  const scale=Math.min(photo.clientWidth/photo.naturalWidth,photo.clientHeight/photo.naturalHeight);
  const dx=(photo.naturalWidth-rect.width)*scale, dy=(photo.naturalHeight-rect.height)*scale;
  anchor={x:dx?clamp(drag.point.x+(e.clientX-drag.x)/dx):0.5,y:dy?clamp(drag.point.y+(e.clientY-drag.y)/dy):0.5};
  changed();
};
box.onlostpointercapture=()=>{drag=null;};
box.onkeydown=e=>{
  const moves={ArrowLeft:[-.05,0],ArrowRight:[.05,0],ArrowUp:[0,-.05],ArrowDown:[0,.05]};
  const move=moves[e.key]; if (!move) return;
  e.preventDefault(); anchor={x:clamp(anchor.x+move[0]),y:clamp(anchor.y+move[1])}; changed();
};
form.oninput=e=>{
  if (e.target.id==="crop") anchor=center();
  if (el("lock").checked && ["crop","w","h","lock"].includes(e.target.id)) resizeFrom(e.target.id==="h"?"h":"w");
  changed();
};
async function busy(task) {
  const main=document.querySelector("main");
  if(main.inert) return;
  main.inert=true;
  try { await task(); } catch(error) { statusText(error.message); }
  finally { main.inert=false; }
}
async function display(item, options) {
  if(current) URL.revokeObjectURL(current.image.src);
  current=item; photo.src=item.image.src; await photo.decode();
  el("empty").hidden=true; form.hidden=false; el("presetHelp").hidden=true; el("createPreset").disabled=false;
  el("variants").replaceChildren(...options.map(v=>new Option(v.w+" × "+v.h+(v.url===options[0].url?" · на странице":""),v.url)));
  el("variants").value=item.url; el("variantsRow").hidden=options.length<2;
  el("crop").value="0"; anchor=center();
  el("w").value=photo.naturalWidth; el("h").value=photo.naturalHeight;
  statusText("Исходник · "+photo.naturalWidth+" × "+photo.naturalHeight);
  changed();
}
async function openEntry(entry) {
  statusText("Ищем доступные исходники…");
  const {best,options}=await bestPhoto(entry);
  await display(best,options);
}
el("variants").onchange=()=>busy(async()=>{
  const selector=el("variants");
  try {
    const next=await loadPhoto(selector.value);
    if(current) URL.revokeObjectURL(current.image.src);
    current=next;photo.src=next.image.src;await photo.decode();
    anchor=center(); el("w").value=photo.naturalWidth;el("h").value=photo.naturalHeight;
    if(el("lock").checked) resizeFrom("w");
    statusText("Исходник · "+photo.naturalWidth+" × "+photo.naturalHeight); changed();
  } finally {selector.value=current.url;}
});
async function download(blob,name) {
  const url=URL.createObjectURL(blob);
  try { await chrome.downloads.download({url,filename:name}); }
  finally { setTimeout(()=>URL.revokeObjectURL(url),60000); }
}
async function saveOne() {
  await download(await currentBlob(),baseName(current)+"."+el("format").value);
  statusText("Скачивание началось.");
}
form.onsubmit=e=>{e.preventDefault();busy(saveOne);};
el("original").onclick=()=>busy(async()=>{
  if (current.name) await chrome.downloads.download({url:current.image.src,filename:current.name});
  else await chrome.downloads.download({url:current.url});
  statusText("Исходник отправлен на скачивание.");
});
function batchButton(){
  el("batch").hidden=selected.size===0;
  el("batch").textContent="Скачать ZIP ("+selected.size+")";
}
function galleryView(){
  const grid=el("choices"); grid.replaceChildren();
  for(const entry of entries){
    if(el("clean").checked && (entry.logo || (entry.w && entry.h && Math.max(entry.w,entry.h)<144))) continue;
    const tile=document.createElement("div"); tile.className="tile";
    const button=document.createElement("button");
    const thumb=new Image(); thumb.alt=entry.alt || "Изображение "+(grid.childElementCount+1);
    thumb.loading="lazy";thumb.referrerPolicy="no-referrer";thumb.src=entry.url;
    button.title=thumb.alt+" · "+entry.w+" × "+entry.h;
    button.append(thumb);button.onclick=()=>busy(()=>openEntry(entry));
    const check=document.createElement("input");check.type="checkbox";check.checked=selected.has(entry.url);
    check.setAttribute("aria-label","В ZIP: "+thumb.alt);
    check.onchange=()=>busy(async()=>{
      if(check.checked) selected.add(entry.url); else selected.delete(entry.url);
      batchButton();
      if(!current && check.checked) {
        try { await openEntry(entry); } catch(error) { selected.delete(entry.url);check.checked=false;batchButton();throw error; }
      }
    });
    tile.append(button,check);grid.append(tile);
  }
  statusText(grid.childElementCount?"Изображений в галерее · "+grid.childElementCount:"Изображений не видно. Попробуйте отключить фильтр.");
}
el("clean").onchange=galleryView;
el("gallery").onclick=()=>busy(async()=>{
  if(!el("shelf").hidden){el("shelf").hidden=true;return;}
  try { entries=await pageEntries(await activeTab()); }
  catch {throw Error("На этой вкладке галерея недоступна. Можно открыть файл.");}
  const urls=new Set(entries.map(e=>e.url));for(const url of selected) if(!urls.has(url)) selected.delete(url);
  el("shelf").hidden=false; galleryView();batchButton();
});
el("local").onclick=()=>el("file").click();
el("file").onchange=()=>busy(async()=>{
  const file=el("file").files[0];el("file").value="";
  if(file) await display(await loadPhoto(null,file),[]);
});
el("batch").onclick=()=>busy(async()=>{
  if(!form.reportValidity()) return;
  const config=settings(), files=Object.create(null);
  let count=0;
  for(const entry of entries.filter(e=>selected.has(e.url))){
    statusText("Подготовка ZIP · "+(++count)+" / "+selected.size);
    const reuse=entry.variants.includes(current.url);
    const item=reuse?current:(await bestPhoto(entry)).best;
    try {
      const blob=reuse?await currentBlob():await renderImage(item.image,config);
      files[String(count).padStart(3,"0")+"-"+baseName(item)+"."+config.format]=new Uint8Array(await blob.arrayBuffer());
    } catch(error){offerReduction(error); throw Error("Файл "+count+": "+error.message);}
    finally{if(!reuse) URL.revokeObjectURL(item.image.src);}
  }
  await download(new Blob([fflate.zipSync(files,{level:0})],{type:"application/zip"}),"Кадро.zip");
  statusText("ZIP отправлен на скачивание · "+count+" файлов.");
});
function applyPreset(preset) {
  el("useLimit").checked = !!preset.limitKB;
  el("limitKB").value = preset.limitKB || 500;
  for (const [id,value] of Object.entries({format:preset.format,quality:preset.quality,crop:preset.ratio,w:preset.width,h:preset.height})) el(id).value=String(value);
  anchor={...preset.anchor};el("lock").checked=preset.lock;
  if(preset.lock) resizeFrom("w");
  changed();
}
async function presetsView() {
  const list=el("presetList"); const presets=await readPresets();
  list.replaceChildren();
  for (const preset of presets){
    const row=document.createElement("div");row.className="presetItem";
    const apply=document.createElement("button");apply.textContent=preset.name;
    apply.title="Применить · "+preset.format.toUpperCase()+" · "+preset.width+" пикс.";
    apply.onclick=()=>{if(current)applyPreset(preset);else statusText("Сначала выберите изображение.");};
    const pin=document.createElement("input");pin.type="checkbox";pin.checked=preset.pinned;
    pin.onchange=()=>busy(async()=>{await chrome.storage.local.set({[preset.id]:{...preset,pinned:pin.checked}});await presetsView();});
    const label=document.createElement("label");label.className="lock";label.append(pin,"ПКМ");
    const remove=document.createElement("button");remove.textContent="×";remove.title="Удалить пресет "+preset.name;
    remove.onclick=()=>busy(async()=>{await chrome.storage.local.remove(preset.id);await presetsView();});
    row.append(apply,label,remove);list.append(row);
  }
}
el("createPreset").onclick=()=>busy(async()=>{
  const name=el("presetName").value.trim();
  if(!current || !form.reportValidity()) return;
  if(!name){el("presetName").focus();throw Error("Введите название пресета.");}
  if((await readPresets()).some(p=>p.name===name)) throw Error("Пресет с таким названием уже существует.");
  await chrome.storage.local.set({[presetPrefix+crypto.randomUUID()]:{...settings(),name,pinned:el("pinNew").checked}});
  el("presetName").value=""; el("pinNew").checked=false;await presetsView();statusText("Пресет сохранён.");
});
el("linkShortcut").onchange = () => busy(() => chrome.storage.local.set({linkShortcut:el("linkShortcut").checked}));
async function init(){
  el("linkShortcut").checked = !!(await chrome.storage.local.get("linkShortcut")).linkShortcut;
  await formatsView();
  el("createPreset").disabled=true; await presetsView();
  const tab=await activeTab(), key="export-"+tab.id;
  const job=(await chrome.storage.session.get(key))[key];
  if(!job)return;
  await chrome.storage.session.remove(key);await chrome.action.setBadgeText({tabId:tab.id,text:""});
  if (job.proposal) {
    const proposal = job.proposal;
    const response = await fetch(proposal.url).catch(() => { throw Error("Предложение истекло. Выберите пресет снова."); });
    const blob = await response.blob();
    statusText(proposal.message);
    const button = el("acceptQuick");
    button.hidden = false;
    button.textContent = "Скачать " + proposal.width + " × " + proposal.height + " · " + blob.size.toLocaleString("ru") + " Б";
    button.onclick = () => busy(async () => {
      await download(blob,proposal.filename);
      button.hidden = true;
      statusText("Скачивание началось.");
    });
    return;
  }
  if(job.error){statusText(job.error);return;}
  if(job.mode==="original"){await chrome.downloads.download({url:job.url});return;}
  let entry;
  try{entry=(await pageEntries(tab,job.frameId)).find(e=>e.variants.includes(job.url));}catch{}
  await openEntry(entry || {url:job.url,variants:[job.url]});
  if(job.preset){applyPreset(job.preset);await saveOne();}
  else if(job.mode && job.mode!=="custom"){el("format").value=job.mode;changed();await saveOne();}
}
busy(init);

async function formatsView() {
  const selected = await selectedFormats();
  const picker = el("quickFormats");
  for (const format of exportFormats) {
    const label = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = selected.includes(format);
    check.onchange = async () => {
      check.disabled = true;
      try { await chrome.storage.local.set({[formatKey(format)]: check.checked}); }
      catch (error) { check.checked = !check.checked; statusText(error.message); }
      finally { check.disabled = false; }
    };
    label.append(check, format.toUpperCase());
    picker.append(label);
    el("format").add(new Option(format.toUpperCase(), format));
  }
  el("format").value = "png";
}
