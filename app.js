const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const money = n => new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:2}).format(n);
const number = n => new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1}).format(n);
const safeGet = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
let listItems = safeGet('israfesik-list', []);
let toastTimer;
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2200)}
function go(tab){$$('.screen').forEach(x=>x.classList.remove('active'));$('#'+tab+'Screen').classList.add('active');$$('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab));window.scrollTo({top:0,behavior:'smooth'});}
$$('[data-tab]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.tab)));
$$('[data-go]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.go)));

// Package option rows
function renumberOptions(){const rows=$$('.option-row');rows.forEach((row,i)=>{row.querySelector('.option-label').textContent=String.fromCharCode(65+i);row.dataset.option=i;row.querySelector('.remove-option').disabled=rows.length<=2;});$('#addOption').hidden=rows.length>=6;}
$('#addOption').addEventListener('click',()=>{const count=$$('.option-row').length;if(count>=6)return;const row=document.createElement('div');row.className='option-row';row.innerHTML=`<div class="option-label"></div><label>Bir adet (${$('#unit').value})<input class="pack-qty" type="number" min="1" value="250" required></label><label>Adet<input class="pack-count" type="number" min="1" max="24" value="1" required></label><label>Toplam ₺<input class="pack-price" type="number" min="0.01" step="0.01" value="35" required></label><button type="button" class="remove-option" aria-label="Seçeneği sil">×</button>`;$('#optionsList').append(row);renumberOptions();});
$('#optionsList').addEventListener('click',e=>{const b=e.target.closest('.remove-option');if(b&&!b.disabled){b.closest('.option-row').remove();renumberOptions();}});
$('#unit').addEventListener('change',()=>$$('.option-row label:first-of-type').forEach(l=>{l.childNodes[0].textContent=`Bir adet (${$('#unit').value})`;}));
renumberOptions();

/*
  Transparent deterministic model, not a claim about measured household behavior.
  Each purchase is a multipack of identical containers. Unopened containers expire
  after closedLife; an opened container expires after openLife. The oldest opened
  container is consumed first. One multipack is bought when usable stock is exhausted.
*/
function simulate(option, dailyUse, days, openLife, closedLife){
  let unopened=[], opened=null, purchases=0, spend=0, consumed=0, waste=0, wasteCost=0, boughtQty=0;
  for(let day=0;day<days;day++){
    // Expire open and unopened stock at the start of the day if its use-by day passed.
    if(opened && day>=opened.expiry){waste+=opened.remaining;wasteCost+=opened.remaining*(option.price/(option.qty*option.count));opened=null;}
    const still=[];
    for(const u of unopened){if(day>=u.expiry){waste+=u.qty;wasteCost+=u.qty*(option.price/(option.qty*option.count));}else still.push(u);}
    unopened=still;
    // Replenish only when no usable stock remains.
    if(!opened && unopened.length===0){purchases++;spend+=option.price;boughtQty+=option.qty*option.count;for(let k=0;k<option.count;k++)unopened.push({qty:option.qty,expiry:day+closedLife});}
    // Open the oldest available container.
    if(!opened && unopened.length){const u=unopened.shift();opened={remaining:u.qty,expiry:day+openLife};}
    let demand=dailyUse;
    while(demand>1e-8){
      if(!opened){
        if(unopened.length){const u=unopened.shift();opened={remaining:u.qty,expiry:day+openLife};}
        else {purchases++;spend+=option.price;boughtQty+=option.qty*option.count;for(let k=0;k<option.count;k++)unopened.push({qty:option.qty,expiry:day+closedLife});const u=unopened.shift();opened={remaining:u.qty,expiry:day+openLife};}
      }
      const take=Math.min(demand,opened.remaining);opened.remaining-=take;demand-=take;consumed+=take;
      if(opened.remaining<=1e-8)opened=null;
    }
  }
  const leftover=(opened?.remaining||0)+unopened.reduce((a,x)=>a+x.qty,0);
  const unitCost=option.price/(option.qty*option.count);
  return {spend,waste,wasteCost,consumed,leftover,purchases,boughtQty,effectiveCost:consumed?spend/consumed*1000:0,unitPrice:unitCost*1000,wasteRate:boughtQty?100*waste/boughtQty:0};
}
function runAnalysis(e){e.preventDefault();const name=$('#productName').value.trim()||'Ürün';const unit=$('#unit').value;const weekly=Number($('#weeklyUse').value);const openLife=Number($('#openLife').value);const closedLife=Number($('#closedLife').value);const days=Number($('#horizon').value);const priority=$('#priority').value;
  const options=$$('.option-row').map((row,i)=>({label:String.fromCharCode(65+i),qty:Number($('.pack-qty',row).value),count:Number($('.pack-count',row).value),price:Number($('.pack-price',row).value)}));
  if(!weekly||weekly<=0||!openLife||!closedLife||options.some(o=>!o.qty||!o.count||!o.price)){toast('Lütfen tüm alanları doğru doldur.');return;}
  const results=options.map(o=>({...o,...simulate(o,weekly/7,days,openLife,closedLife)}));
  const min=(key)=>Math.min(...results.map(r=>r[key]));
  // Normalized weighted score avoids treating grams and TL as directly comparable.
  const maxSpend=Math.max(...results.map(r=>r.spend),1),maxWaste=Math.max(...results.map(r=>r.waste),1);
  results.forEach(r=>{const costScore=r.spend/maxSpend,wasteScore=r.waste/maxWaste;r.score=priority==='cost'?costScore:priority==='waste'?wasteScore:.55*costScore+.45*wasteScore;});
  const winner=[...results].sort((a,b)=>a.score-b.score)[0];const cheapest=results.reduce((a,b)=>a.spend<=b.spend?a:b);const leastWaste=results.reduce((a,b)=>a.waste<=b.waste?a:b);const unitCheapest=results.reduce((a,b)=>a.unitPrice<=b.unitPrice?a:b);
  const totalWaste=winner.waste;const saveVsUnit=unitCheapest.spend-winner.spend;
  const summary=priority==='cost'?'Toplam harcama önceliğine göre':priority==='waste'?'Tahmini ürün kaybını azaltma önceliğine göre':'Maliyet ve israf dengesi birlikte değerlendirildiğinde';
  const result=$('#results');result.hidden=false;
  result.innerHTML=`<div class="result-header"><span class="section-kicker">${days} GÜNLÜK SİMÜLASYON</span><h2>${name} için sonuç hazır.</h2><p>${summary} ${winner.label} seçeneği öne çıkıyor. Sonuçlar verdiğin tüketim ve saklama bilgilerine dayanır.</p></div>
  <div class="winner-card"><div class="winner-label">✦ ÖNERİLEN SEÇENEK</div><div class="winner-name">Seçenek ${winner.label}</div><div class="winner-reason">${number(winner.qty)} ${unit} × ${winner.count} adet · ${money(winner.price)} / alışveriş<br>Birim fiyat: ${money(winner.unitPrice)} / ${unit==='g'?'kg':'L'}</div></div>
  <div class="metric-grid"><div class="metric"><small>Simülasyon harcaması</small><strong>${money(winner.spend)}</strong><span>${winner.purchases} paket alımı</span></div><div class="metric"><small>Tahmini ürün kaybı</small><strong>${number(winner.waste)} ${unit}</strong><span>Satın alınan miktarın %${number(winner.wasteRate)}’i</span></div><div class="metric"><small>Tüketilen miktar</small><strong>${number(winner.consumed)} ${unit}</strong><span>${days} günlük ihtiyaç</span></div><div class="metric"><small>Dönem sonu kalan</small><strong>${number(winner.leftover)} ${unit}</strong><span>Bozulmamış stok</span></div></div>
  <div class="comparison-card"><h3>Tüm seçeneklerin karşılaştırması</h3>${results.map(r=>`<div class="compare-row ${r.label===winner.label?'best':''}"><div><strong>Seçenek ${r.label} ${r.label===winner.label?' · Öneri':''}</strong><small>${number(r.qty)} ${unit} × ${r.count} adet · Birim fiyat ${money(r.unitPrice)}/${unit==='g'?'kg':'L'}</small></div><div class="compare-value">${money(r.spend)}<small>${number(r.waste)} ${unit} kayıp</small></div></div>`).join('')}</div>
  <p class="method-note">Model notu: Her satın alımda belirtilen sayıda aynı ambalaj alınır. Açılmamış ambalajlar kapalı dayanma süresinde, açılmış ambalaj ise açıldıktan sonraki kullanım süresinde tüketilmezse kayıp sayılır. Dönem sonunda bozulmamış kalan stok kayıp sayılmaz. Fiyatlar ve tüketim sabit varsayılmıştır; gerçek davranışı temsil ettiği kanıtlanmış değildir.</p>`;
  result.scrollIntoView({behavior:'smooth',block:'start'});
  const record={date:new Date().toISOString(),name,unit,weekly,days,winner:winner.label,spend:winner.spend,waste:winner.waste,options:results};
  const history=safeGet('israfesik-history',[]);history.unshift(record);localStorage.setItem('israfesik-history',JSON.stringify(history.slice(0,20)));
}
$('#analysisForm').addEventListener('submit',runAnalysis);

// Shopping list stored only on this device.
function renderList(){const ul=$('#shoppingList');ul.innerHTML='';if(!listItems.length){ul.innerHTML='<li class="empty-list">Listen henüz boş. İlk ürününü ekle.</li>';$('#clearList').hidden=true;}else{listItems.forEach((item,i)=>{const li=document.createElement('li');if(item.done)li.classList.add('done');const cb=document.createElement('input');cb.type='checkbox';cb.checked=item.done;cb.setAttribute('aria-label',item.name+' tamamlandı');cb.addEventListener('change',()=>{listItems[i].done=cb.checked;saveList();});const name=document.createElement('span');name.className='item-name';name.textContent=item.name;const del=document.createElement('button');del.className='delete-item';del.textContent='×';del.setAttribute('aria-label',item.name+' sil');del.addEventListener('click',()=>{listItems.splice(i,1);saveList();});li.append(cb,name,del);ul.append(li);});$('#clearList').hidden=false;}$('#listCount').textContent=`${listItems.length} ürün`;}
function saveList(){localStorage.setItem('israfesik-list',JSON.stringify(listItems));renderList();}
$('#listForm').addEventListener('submit',e=>{e.preventDefault();const input=$('#listInput');const name=input.value.trim();if(!name)return;listItems.push({name,done:false});input.value='';saveList();toast('Ürün listene eklendi.');});
$('#clearList').addEventListener('click',()=>{listItems=[];saveList();toast('Listen temizlendi.');});renderList();

// Simple preference profile
const profile=safeGet('israfesik-profile',{frequency:'1',priority:'balanced'});$('#shoppingFrequency').value=profile.frequency;$('#profilePriority').value=profile.priority;$('#profileForm').addEventListener('submit',e=>{e.preventDefault();localStorage.setItem('israfesik-profile',JSON.stringify({frequency:$('#shoppingFrequency').value,priority:$('#profilePriority').value}));toast('Tercihlerin bu cihaza kaydedildi.');});

// PWA install prompt; iOS users can use Safari Share > Add to Home Screen.
let installPrompt=null;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('#installBtn').hidden=false;});$('#installBtn').addEventListener('click',async()=>{if(!installPrompt){toast('Tarayıcı menüsünden Ana Ekrana Ekle’yi seç.');return;}installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('#installBtn').hidden=true;});

// İsrafEşik AI assistant via the user's Cloudflare Worker endpoint.
const AI_WORKER_URL = 'https://israfesik-ai.ilyasaktas1988.workers.dev/chat';
const chatForm = $('#chatForm');
chatForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('#chatInput');
  const send = $('#chatSend');
  const messages = $('#chatMessages');
  const message = input.value.trim();
  if (!message) return;
  const userBubble = document.createElement('div');
  userBubble.className = 'chat-bubble user';
  userBubble.textContent = message;
  messages.append(userBubble);
  input.value = '';
  send.disabled = true;
  send.textContent = 'Yanıt hazırlanıyor…';
  const waiting = document.createElement('div');
  waiting.className = 'chat-bubble assistant typing';
  waiting.textContent = 'Düşünüyorum…';
  messages.append(waiting);
  messages.scrollTop = messages.scrollHeight;
  try {
    const response = await fetch(AI_WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message })
    });
    const data = await response.json();
    waiting.remove();
    if (!response.ok || data.error) throw new Error(data.error || 'Yanıt alınamadı.');
    const answer = document.createElement('div');
    answer.className = 'chat-bubble assistant';
    answer.textContent = data.answer || 'Şu anda yanıt oluşturamadım. Lütfen tekrar dene.';
    messages.append(answer);
  } catch (error) {
    waiting.remove();
    const fail = document.createElement('div');
    fail.className = 'chat-bubble assistant error';
    fail.textContent = 'Asistana şu anda ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene. (' + error.message + ')';
    messages.append(fail);
  } finally {
    send.disabled = false;
    send.innerHTML = 'Gönder <span>➤</span>';
    messages.scrollTop = messages.scrollHeight;
    input.focus();
  }
});

if('serviceWorker' in navigator && location.protocol!=='file:'){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));}


// v0.2 — product lookup, manual market-price history, pantry, family list and reports.
const readStore=(key, fallback=[])=>safeGet(key,fallback);
const writeStore=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
let priceRecords=readStore('israfesik-prices',[]);
let pantryItems=readStore('israfesik-pantry',[]);
let household=readStore('israfesik-household',{member:'Ben',budget:0});
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateTR=d=>new Date(d+'T00:00:00').toLocaleDateString('tr-TR');
const stores=['A101','BİM','ŞOK','Migros','CarrefourSA','Diğer'];
const MARKET_PRICE_SOURCE='https://marketfiyati.org.tr/';
const normalizeProductName=s=>String(s||'').trim().toLocaleLowerCase('tr').replace(/\s+/g,' ');
function unitPriceRecord(r){
  if(!r.qty||!Number.isFinite(Number(r.price))||Number(r.qty)<=0)return null;
  const multiplier=r.unit==='g'||r.unit==='ml'?1000:1;
  const label=r.unit==='g'?'kg':r.unit==='ml'?'L':'adet';
  return {value:Number(r.price)/Number(r.qty)*multiplier,label};
}
function renderPriceResearch(){
  const box=$('#priceResearchResults'); if(!box)return;
  const query=normalizeProductName($('#priceSearchQuery')?.value);
  if(!query){box.innerHTML='<p class="empty-list">Kaydettiğin fiyatlar ürün adına göre burada da aranabilir.</p>';return;}
  const rows=priceRecords.filter(r=>normalizeProductName(r.product).includes(query)||query.includes(normalizeProductName(r.product)))
    .sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,12);
  if(!rows.length){box.innerHTML='<p class="empty-list">Bu adla kayıtlı fiyat bulunamadı. Resmî platformda arayabilir veya aşağıdan manuel fiyat ekleyebilirsin.</p>';return;}
  box.innerHTML='<div class="price-result-heading">Bu cihazdaki kayıtlar <small>Canlı fiyat değildir</small></div>'+rows.map(r=>{
    const up=unitPriceRecord(r);
    const source=r.source==='automatic'?'Otomatik kaynak':'Manuel kayıt';
    return `<div class="price-result-row"><div><strong>${escapeHTML(r.product)} · ${money(r.price)}</strong><small>${escapeHTML(r.store)} · ${dateTR(r.date)} · ${source}${up?` · ${money(up.value)}/${up.label}`:''}</small></div></div>`;
  }).join('');
}
$('#priceSearchQuery')?.addEventListener('input',renderPriceResearch);
$('#openMarketSource')?.addEventListener('click',()=>{
  const query=$('#priceSearchQuery')?.value.trim()||'';
  const opened=window.open(MARKET_PRICE_SOURCE,'_blank');
  if(opened)opened.opener=null;
  if(!opened){toast('Yeni sekme engellendi. Tarayıcıdan marketfiyati.org.tr adresini aç.');return;}
  if(query&&navigator.clipboard?.writeText){
    navigator.clipboard.writeText(query).then(()=>toast('Ürün adı kopyalandı. Açılan sitede arama alanına yapıştır.'))
      .catch(()=>toast('Açılan sitede ürün adını kendin yaz.'));
  }else toast('Açılan resmî sitede ürün adını arat.');
});


// Household list: profiles share this browser/device only; no cloud synchronization.
const listScreen=$('#listScreen');
if(listScreen){
  const family=document.createElement('div');
  family.className='field-row';
  family.innerHTML='<label class="grow">Liste sahibi<select id="familyMember"><option>Ben</option><option>Eşim</option><option>Çocuk</option><option>Ortak aile listesi</option></select></label>';
  listScreen.insertBefore(family,$('#listForm'));
  $('#familyMember').value=household.member||'Ben';
  $('#familyMember').addEventListener('change',()=>{household.member=$('#familyMember').value;writeStore('israfesik-household',household);toast('Liste görünümü değiştirildi.');});
  const familyNote=document.createElement('p'); familyNote.className='method-note'; familyNote.textContent='Aile profili bu cihazdaki ortak listeyi kullanır. Farklı cihazlarla eşitleme için ileride güvenli bir sunucu hesabı gerekir.';
  family.after(familyNote);
}

// Barcode scan — use native BarcodeDetector first, then ZXing as a cross-browser fallback.
let scanStream=null, scanLoop=false, zxingControls=null;
async function lookupProduct(code){
  const out=$('#productResult'); out.innerHTML='<p class="method-note">Ürün aranıyor…</p>';
  const clean=String(code).replace(/\D/g,'');
  if(clean.length<8){out.textContent='Geçerli bir barkod numarası gir.';return;}
  try{
    const url='https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(clean)+'.json?fields=product_name,product_name_tr,brands,image_front_url,quantity,categories,code';
    const res=await fetch(url,{headers:{'Accept':'application/json'}});
    if(!res.ok) throw new Error('Ürün kataloğuna ulaşılamadı.');
    const data=await res.json();
    if(data.status!==1||!data.product){out.textContent='Bu barkod katalogda bulunamadı. Ürün bilgilerini manuel girebilirsin.';return;}
    const p=data.product, name=p.product_name_tr||p.product_name||'Ürün adı bulunamadı';
    out.innerHTML=`<div class="product-card">${p.image_front_url?`<img src="${escapeHTML(p.image_front_url)}" alt="Ürün görseli" loading="lazy">`:''}<div><strong>${escapeHTML(name)}</strong><small>Marka: ${escapeHTML(p.brands||'Belirtilmemiş')}</small><small>Miktar: ${escapeHTML(p.quantity||'Belirtilmemiş')}</small><small>Barkod: ${escapeHTML(p.code||clean)}</small><button type="button" class="secondary-button" id="addScannedProduct">Alışveriş listeme ekle</button></div></div>`;
    $('#addScannedProduct').addEventListener('click',()=>{listItems.push({name,done:false});saveList();toast('Ürün alışveriş listene eklendi.');});
    $('#priceProduct').value=name;
    $('#priceSearchQuery').value=name;
    $('#autoPriceBarcode').value=clean;
    $('#autoPriceBarcode').dispatchEvent(new Event('input'));
    renderPriceResearch();
  }catch(err){out.textContent='Ürün bilgisi alınamadı. İnternet bağlantını kontrol et veya barkodu elle tekrar dene.';}
}
$('#lookupBarcode')?.addEventListener('click',()=>lookupProduct($('#barcodeInput').value));
$('#startScan')?.addEventListener('click',async()=>{
  const video=$('#barcodeVideo');
  if(!window.isSecureContext){toast('Kamera için güvenli HTTPS bağlantısı gerekli.');return;}
  if(!navigator.mediaDevices?.getUserMedia){toast('Bu tarayıcı kameraya erişemiyor. Chrome veya Edge ile tekrar dene.');return;}
  stopScanner();
  video.hidden=false;
  video.setAttribute('playsinline','');
  video.muted=true;
  try{
    // Prefer the browser's native detector when available.
    if('BarcodeDetector' in window){
      const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128']});
      scanStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      video.srcObject=scanStream;await video.play();scanLoop=true;toast('Kamera açıldı. Barkodu kameraya göster.');
      const tick=async()=>{if(!scanLoop)return;try{const codes=await detector.detect(video);if(codes.length){const code=codes[0].rawValue;$('#barcodeInput').value=code;stopScanner();lookupProduct(code);return;}}catch(e){}requestAnimationFrame(tick);};
      tick();return;
    }
    // ZXing fallback supports browsers that do not implement BarcodeDetector.
    const ZX=window.ZXingBrowser;
    if(!ZX?.BrowserMultiFormatReader)throw new Error('ZXing yüklenemedi. İnternet bağlantısını kontrol et.');
    const reader=new ZX.BrowserMultiFormatReader();
    toast('Kamera izni bekleniyor…');
    zxingControls=await reader.decodeFromVideoDevice(undefined,video,(result,err)=>{
      if(result){const code=result.getText();$('#barcodeInput').value=code;stopScanner();lookupProduct(code);}
    });
    toast('Kamera açıldı. Barkodu kameraya göster.');
  }catch(e){
    stopScanner();
    const msg=String(e?.message||e);
    if(e?.name==='NotAllowedError')toast('Kamera izni verilmedi. Tarayıcı adres çubuğundaki kamera simgesinden izin ver.');
    else if(e?.name==='NotFoundError')toast('Bilgisayarda kamera bulunamadı veya başka uygulama kullanıyor.');
    else toast('Kamera açılamadı: '+msg.slice(0,90));
  }
});
function stopScanner(){
  scanLoop=false;
  if(zxingControls){try{zxingControls.stop();}catch(e){}zxingControls=null;}
  if(scanStream){scanStream.getTracks().forEach(t=>t.stop());scanStream=null;}
  const v=$('#barcodeVideo');if(v){v.pause();v.srcObject=null;v.hidden=true;}
}
$('#stopScan')?.addEventListener('click',stopScanner);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopScanner();});

// Manual market prices and local price history.
function renderPrices(){
  const box=$('#priceHistory'); if(!box)return;
  if(!priceRecords.length){box.innerHTML='<p class="empty-list">Henüz fiyat kaydı yok.</p>';}
  else box.innerHTML=[...priceRecords].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30).map(r=>{const up=unitPriceRecord(r);return `<div class="data-item"><div><strong>${escapeHTML(r.product)} · ${money(r.price)}</strong><small>${escapeHTML(r.store)} · ${dateTR(r.date)}${r.qty?` · ${number(r.qty)} ${escapeHTML(r.unit)}`:''}${up?` · ${money(up.value)}/${up.label}`:''} · ${r.source==='automatic'?'Otomatik kaynak':'Manuel kayıt'}</small></div><button data-delete-price="${r.id}">Sil</button></div>`;}).join('');
  renderPriceChart(); renderShrinkflation();
}
$('#priceForm')?.addEventListener('submit',e=>{
  e.preventDefault();
  const record={id:Date.now()+Math.random(),product:$('#priceProduct').value.trim(),store:$('#priceStore').value,price:Number($('#priceValue').value),qty:Number($('#priceQty').value)||null,unit:$('#priceUnit').value,date:new Date().toISOString().slice(0,10),source:'manual',createdAt:new Date().toISOString()};
  priceRecords.push(record);writeStore('israfesik-prices',priceRecords);e.target.reset();renderPrices();renderPriceResearch();renderReport();toast('Manuel fiyat kaydedildi.');
});
$('#priceHistory')?.addEventListener('click',e=>{const id=Number(e.target.dataset.deletePrice);if(id){priceRecords=priceRecords.filter(x=>x.id!==id);writeStore('israfesik-prices',priceRecords);renderPrices();renderPriceResearch();renderReport();}});
function renderPriceChart(){
  const chart=$('#priceChart');if(!chart)return;
  const product=$('#priceProduct')?.value.trim();
  const rows=[...priceRecords].filter(x=>!product||x.product.toLocaleLowerCase('tr')===product.toLocaleLowerCase('tr')).sort((a,b)=>a.date.localeCompare(b.date)).slice(-10);
  if(!rows.length){chart.innerHTML='<p class="empty-list">Grafik için aynı ürün adına fiyat kaydı ekle.</p>';return;}
  const max=Math.max(...rows.map(x=>x.price),1);
  chart.innerHTML=`<div class="chart-bars">${rows.map(x=>`<div class="chart-bar" style="height:${Math.max(5,x.price/max*100)}%" title="${escapeHTML(x.store)}: ${money(x.price)}"><span>${new Date(x.date+'T00:00:00').toLocaleDateString('tr-TR',{day:'2-digit',month:'2-digit'})}</span></div>`).join('')}</div><p class="chart-legend">Son ${rows.length} kayıt · Çubuklar fiyatı gösterir; market adı kayıt listesinde yer alır.</p>`;
}
$('#priceProduct')?.addEventListener('input',renderPriceChart);

// Pantry expiry reminders.
function renderPantry(){
  const box=$('#pantryList');if(!box)return;
  pantryItems.sort((a,b)=>a.date.localeCompare(b.date));
  if(!pantryItems.length){box.innerHTML='<p class="empty-list">Kilerin henüz boş.</p>';return;}
  const today=new Date();today.setHours(0,0,0,0);
  box.innerHTML=pantryItems.map(x=>{const diff=Math.ceil((new Date(x.date+'T00:00:00')-today)/86400000);const label=diff<0?'Tarihi geçmiş':diff===0?'Bugün tüketilmeli':`${diff} gün kaldı`;return `<div class="data-item"><div><strong>${escapeHTML(x.name)} · ${escapeHTML(x.qty||'Miktar belirtilmedi')}</strong><small>Son tüketim: ${dateTR(x.date)}</small></div><span class="status-pill ${diff<=3?'warn':''}">${label}</span><button data-pantry-done="${x.id}">Tükettim</button></div>`;}).join('');
}
$('#pantryForm')?.addEventListener('submit',e=>{e.preventDefault();pantryItems.push({id:Date.now()+Math.random(),name:$('#pantryName').value.trim(),qty:$('#pantryQty').value.trim(),date:$('#pantryDate').value});writeStore('israfesik-pantry',pantryItems);e.target.reset();renderPantry();toast('Ürün kilere eklendi.');});
$('#pantryList')?.addEventListener('click',e=>{const id=Number(e.target.dataset.pantryDone);if(id){pantryItems=pantryItems.filter(x=>x.id!==id);writeStore('israfesik-pantry',pantryItems);renderPantry();}});

// Budget report and shrinkflation signal based on user-entered comparable records.
$('#budgetForm')?.addEventListener('submit',e=>{e.preventDefault();household.budget=Number($('#monthlyBudget').value)||0;writeStore('israfesik-household',household);renderReport();toast('Bütçe kaydedildi.');});
function renderShrinkflation(){
  const box=$('#shrinkflationList');if(!box)return;
  const groups={};priceRecords.filter(x=>x.qty&&x.unit!=='adet').forEach(x=>(groups[x.product.toLocaleLowerCase('tr')]??=[]).push(x));
  const alerts=[];
  Object.values(groups).forEach(rows=>{
    rows.sort((a,b)=>a.date.localeCompare(b.date));
    for(let i=1;i<rows.length;i++){const a=rows[i-1],b=rows[i];if(a.unit!==b.unit||a.qty<=0||b.qty<=0)continue;
      const oldUnit=a.price/a.qty,newUnit=b.price/b.qty;
      if(b.qty<a.qty&&newUnit>oldUnit)alerts.push(`${b.product}: miktar ${number(a.qty)} ${a.unit} → ${number(b.qty)} ${b.unit}; birim fiyat ${money(oldUnit)} → ${money(newUnit)}. Ambalaj küçülmesi ve birim fiyat artışı sinyali.`);
      else if(newUnit>oldUnit*1.05)alerts.push(`${b.product}: birim fiyat yaklaşık %${number((newUnit/oldUnit-1)*100)} artmış.`);
    }
  });
  box.innerHTML=alerts.length?alerts.map(t=>`<div class="data-item"><small>${escapeHTML(t)}</small><span class="status-pill warn">Kontrol et</span></div>`).join(''):'<p class="empty-list">Şimdilik karşılaştırılabilir kayıt yok veya belirgin artış saptanmadı.</p>';
}
function renderReport(){
  const box=$('#reportSummary');if(!box)return;
  const month=new Date().toISOString().slice(0,7);
  const thisMonth=priceRecords.filter(x=>x.date.startsWith(month));
  const total=thisMonth.reduce((a,x)=>a+x.price,0),budget=Number(household.budget)||0;
  const sim=safeGet('israfesik-history',[]);
  const simulated=sim.reduce((a,x)=>a+(Number(x.spend)||0),0);
  box.innerHTML=`<div class="metric"><small>Bu ay kaydedilen fiyatlar toplamı</small><strong>${money(total)}</strong><span>${thisMonth.length} kayıt</span></div><div class="metric"><small>Aylık bütçe</small><strong>${budget?money(budget):'Belirlenmedi'}</strong><span>${budget?`Kalan: ${money(budget-total)}`:'Bütçe gir'}</span></div><div class="metric"><small>Karşılaştırma simülasyonları</small><strong>${sim.length}</strong><span>Toplam tahmini harcama: ${money(simulated)}</span></div><div class="metric"><small>Kilerdeki ürünler</small><strong>${pantryItems.length}</strong><span>Son tüketim takibinde</span></div>`;
  renderShrinkflation();
}
if($('#monthlyBudget'))$('#monthlyBudget').value=household.budget||'';
renderPrices();renderPriceResearch();renderPantry();renderReport();

// Refresh the PWA shell so newly added screens are not hidden by an older cache.


// Research module v1 — pseudonymous pilot records stored locally on this device.
const RKEY='israfesik-research-v1';
let researchData=(()=>{try{return JSON.parse(localStorage.getItem(RKEY))||{daily:[],waste:[],shopping:[],decisions:[]};}catch{return {daily:[],waste:[],shopping:[],decisions:[]};}})();
const rSave=()=>localStorage.setItem(RKEY,JSON.stringify(researchData));
const rToday=new Date().toISOString().slice(0,10);
['rDailyDate','rWasteDate','rShopDate'].forEach(id=>{const el=document.getElementById(id);if(el&&!el.value)el.value=rToday;});
const rHouse=()=>$('#rHouse')?.value||'H01', rPhase=()=>$('#rPhase')?.value||'baseline';
const rNum=id=>Number($(id)?.value);
function rDownload(name,content,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function rCsv(rows){if(!rows.length)return '';const keys=[...new Set(rows.flatMap(x=>Object.keys(x)))];const cell=v=>`"${String(v??'').replace(/"/g,'""')}"`;return '\ufeff'+[keys.map(cell).join(';'),...rows.map(x=>keys.map(k=>cell(x[k])).join(';'))].join('\r\n');}
function rRender(){
 const sum=$('#rResearchSummary');if(!sum)return;
 const edible=researchData.waste.reduce((n,x)=>n+x.edible,0), households=new Set([...researchData.daily,...researchData.waste,...researchData.shopping].map(x=>x.house)).size;
 sum.innerHTML=`<div class="metric"><small>Günlük kayıt</small><strong>${researchData.daily.length}</strong><span>Tüketim / stok</span></div><div class="metric"><small>Atık tartımı</small><strong>${researchData.waste.length}</strong><span>Yenilebilir toplam: ${number(edible)} g</span></div><div class="metric"><small>Alışveriş kaydı</small><strong>${researchData.shopping.length}</strong><span>Fiş / miktar</span></div><div class="metric"><small>Veri girilen hane</small><strong>${households}/6</strong><span>H01–H06</span></div>`;
 const all=[...researchData.daily.map(x=>({...x,_type:'Tüketim'})),...researchData.waste.map(x=>({...x,_type:'Atık'})),...researchData.shopping.map(x=>({...x,_type:'Alışveriş'}))].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8);
 $('#rRecordList').innerHTML=all.length?all.map(x=>`<div class="data-item"><div><strong>${escapeHTML(x._type)} · ${escapeHTML(x.product)}</strong><small>${escapeHTML(x.house)} · ${dateTR(x.date)} · ${escapeHTML(x.phase)}</small></div><span class="status-pill">${x._type==='Atık'?number(x.edible)+' g':x._type==='Tüketim'?number(x.consumption)+' '+escapeHTML(x.unit):number(x.qty)+' '+escapeHTML(x.unit)}</span></div>`).join(''):'<p class="empty-list">Henüz araştırma kaydı yok.</p>';
}
$('#rDailyForm')?.addEventListener('submit',e=>{e.preventDefault();const s0=rNum('#rS0'),inc=rNum('#rIn'),s1=rNum('#rS1'),w=rNum('#rWaste'),o=rNum('#rOut'),ri=rNum('#rOtherIn');const c=s0+inc-s1-w-o+ri;const row={id:crypto.randomUUID(),house:rHouse(),phase:rPhase(),date:$('#rDailyDate').value,product:$('#rDailyProduct').value.trim(),category:$('#rDailyCategory').value,unit:$('#rDailyUnit').value,s0, inflow:inc,s1,waste:w,outflow:o,otherIn:ri,consumption:Number(c.toFixed(3)),valid:c>=0,note:$('#rDailyNote').value.trim(),createdAt:new Date().toISOString()};researchData.daily.push(row);rSave();rRender();e.target.reset();$('#rDailyDate').value=rToday;toast(c<0?'Kayıt eklendi; tüketim negatif, kontrol gerekli.':'Günlük tüketim kaydedildi.');});
$('#rWasteForm')?.addEventListener('submit',e=>{e.preventDefault();const row={id:crypto.randomUUID(),house:rHouse(),phase:rPhase(),date:$('#rWasteDate').value,product:$('#rWasteProduct').value.trim(),category:$('#rWasteCategory').value,edible:rNum('#rEdible'),inedible:rNum('#rInedible'),reason:$('#rWasteReason').value,scaleNote:$('#rScaleNote').value.trim(),createdAt:new Date().toISOString()};researchData.waste.push(row);rSave();rRender();e.target.reset();$('#rWasteDate').value=rToday;toast('Atık tartımı kaydedildi.');});
$('#rShopForm')?.addEventListener('submit',e=>{e.preventDefault();const row={id:crypto.randomUUID(),house:rHouse(),phase:rPhase(),date:$('#rShopDate').value,product:$('#rShopProduct').value.trim(),category:$('#rShopCategory').value,qty:rNum('#rShopQty'),unit:$('#rShopUnit').value,price:rNum('#rShopPrice')||null,receiptNote:$('#rReceiptNote').value.trim(),createdAt:new Date().toISOString()};researchData.shopping.push(row);rSave();rRender();e.target.reset();$('#rShopDate').value=rToday;toast('Alışveriş kaydedildi.');});
$('#rDiaeForm')?.addEventListener('submit',e=>{e.preventDefault();const product=$('#dProduct').value.trim().toLocaleLowerCase('tr'),unit=$('#dUnit').value,house=rHouse(),phase=rPhase();const rows=researchData.daily.filter(x=>x.house===house&&x.phase===phase&&x.product.toLocaleLowerCase('tr')===product&&x.unit===unit&&x.valid).sort((a,b)=>a.date.localeCompare(b.date));const out=$('#rDiaeResult');if(rows.length<3){out.textContent=`Yeterli veri yok: ${rows.length} geçerli günlük kayıt bulundu. İlk pilot hesaplamada en az 3 günlük gözlem olmadan öneri gösterilmiyor.`;return;}const vals=rows.map(x=>x.consumption),n=vals.length,mean=vals.reduce((a,b)=>a+b,0)/n,sd=Math.sqrt(vals.reduce((a,b)=>a+(b-mean)**2,0)/(n-1)),days=rNum('#dDays'),k=rNum('#dK'),stock=rNum('#dStock'),pack=rNum('#dPack')||0;const safety=k*sd*Math.sqrt(days),need=mean*days+safety,q=Math.max(0,need-stock),packs=pack>0?Math.ceil(q/pack):null;const result={id:crypto.randomUUID(),house,phase,product:$('#dProduct').value.trim(),unit,observations:n,mean:Number(mean.toFixed(3)),sd:Number(sd.toFixed(3)),days,k,stock,safety:Number(safety.toFixed(3)),forecastNeed:Number(need.toFixed(3)),purchaseQty:Number(q.toFixed(3)),pack,packs,createdAt:new Date().toISOString()};researchData.decisions.push(result);rSave();const decision=q>0?'AL (hesaplanan ihtiyaç mevcut stoktan fazla)':'BEKLET (mevcut stok tahmini ihtiyacı karşılıyor)';out.innerHTML=`<strong>${decision}</strong><p>Gözlem: ${n} gün · Ortalama tüketim: ${number(mean)} ${unit}/gün · Standart sapma: ${number(sd)} ${unit}</p><p>Güvenlik stoğu: ${number(safety)} ${unit} · Tahmini ihtiyaç: ${number(need)} ${unit} · Mevcut stok: ${number(stock)} ${unit}</p><p><strong>Hesaplanan satın alma miktarı: ${number(q)} ${unit}</strong>${packs!==null?`<br>Ambalaj: ${number(pack)} ${unit} · Paket sayısı: ${packs} · Paketleme fazlası: ${number(packs*pack-q)} ${unit}`:''}</p><small>Bu karar yalnızca matematiksel stok tahminidir; STT/TETT ve saklama güvenliğini geçersiz kılmaz.</small>`;rRender();});
$('#rExportCsv')?.addEventListener('click',()=>{['daily','waste','shopping','decisions'].forEach(k=>rDownload(`israfesik_${k}_${rToday}.csv`,rCsv(researchData[k]),'text/csv;charset=utf-8'));toast('CSV dosyaları indiriliyor.');});
$('#rBackupJson')?.addEventListener('click',()=>rDownload(`israfesik_arastirma_yedek_${rToday}.json`,JSON.stringify(researchData,null,2),'application/json'));
rRender();

// v0.7 — exact-barcode price observations from a separate read-only worker.
// The existing AI_WORKER_URL and chat flow above are unchanged.
(()=>{
  const api='https://israfesik-prices.ilyasaktas1988.workers.dev';
  const barcode=/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;
  const query=$('#priceSearchQuery'), code=$('#autoPriceBarcode'), products=$('#priceProductMatches'), results=$('#autoPriceResults'), status=$('#autoPriceStatus');
  const find=$('#findPriceProducts'), lookup=$('#fetchAutoPrices');
  if(!query||!code||!products||!results||!status||!find||!lookup)return;
  let busy=false, selected=null, lastCall=0, blockedUntil=0, generation=0;
  const setStatus=t=>status.textContent=t;
  const clearPrices=()=>{results.replaceChildren();generation++;setStatus('Barkodu sorgula.');};
  const manual=()=>{
    const field=$('#priceProduct');
    if(!field.value.trim())field.value=((selected?.barcode===code.value?selected?.name:'')||query.value.trim()||code.value.trim()).slice(0,60);
    $('#priceForm').scrollIntoView({behavior:'smooth',block:'start'});
    field.focus({preventScroll:true});
  };
  $('#manualPriceFallback').addEventListener('click',manual);
  query.addEventListener('input',()=>{selected=null;code.value='';products.replaceChildren();clearPrices();});
  code.addEventListener('input',()=>{selected=null;clearPrices();});
  const begin=()=>{
    if(busy)return false;
    if(Date.now()<blockedUntil||Date.now()-lastCall<2200){setStatus('Lütfen birkaç saniye bekleyip yeniden dene.');return false;}
    busy=true;lastCall=Date.now();find.disabled=lookup.disabled=true;return true;
  };
  const finish=()=>{busy=false;find.disabled=lookup.disabled=false;};
  async function fetchData(path){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),17000);
    try{
      const res=await fetch(api+path,{signal:controller.signal,headers:{Accept:'application/json'}});
      const data=await res.json();
      if(!res.ok){
        if(res.status===429){const seconds=Number(res.headers.get('Retry-After'));blockedUntil=Date.now()+(Number.isFinite(seconds)&&seconds>0?Math.max(seconds,7):60)*1000;}
        throw new Error(typeof data.error==='string'?data.error:'Veri bağlantısı başarısız.');
      }
      return data;
    }finally{clearTimeout(timer);}
  }
  function errorMessage(e){
    return e?.name==='AbortError'?'Sorgu zaman aşımına uğradı. Manuel fiyat ekleyebilirsin.':(e?.message==='Failed to fetch'||e?.message==='Load failed'?'Fiyat bağlantısı kurulamadı. Worker yayını veya internet bağlantısını kontrol et. Manuel giriş kullanılabilir.':(e?.message||'Sorgu başarısız. Manuel giriş kullanılabilir.'));
  }
  function addText(parent,tag,value,className){
    const el=document.createElement(tag);el.textContent=value;if(className)el.className=className;parent.append(el);return el;
  }
  async function searchProducts(){
    const q=query.value.trim();
    if(q.length<2||q.length>80){setStatus('2–80 karakterlik ürün adı gir.');return;}
    if(barcode.test(q)){code.value=q;selected=null;products.replaceChildren();return searchPrices();}
    if(!begin())return;
    const token=++generation;selected=null;code.value='';products.replaceChildren();results.replaceChildren();setStatus('Ürün kataloğu aranıyor…');
    try{
      const data=await fetchData('/products?q='+encodeURIComponent(q));
      if(token!==generation)return;
      if(!Array.isArray(data.products))throw new Error('Katalog yanıtı okunamadı. Manuel giriş kullanılabilir.');
      if(!data.products.length){setStatus('Katalogda ürün bulunamadı. Barkodu elle gir veya manuel fiyat ekle.');return;}
      setStatus('Ambalajı ve barkodu doğrula; doğru ürünü seç. Katalogda bulunması fiyat kaydı olduğu anlamına gelmez.');
      for(const p of data.products){
        if(!barcode.test(p.barcode))continue;
        const b=addText(products,'button',[p.name,p.brand,p.quantity,p.barcode].filter(Boolean).join(' · '),'catalog-choice secondary-button');
        b.type='button';
        b.onclick=()=>{selected=p;query.value=p.name;code.value=p.barcode;products.replaceChildren();renderPriceResearch();clearPrices();setStatus('Ürün seçildi. Türkiye fiyatlarını sorgula.');};
      }
    }catch(e){if(token===generation)setStatus(errorMessage(e));}finally{finish();}
  }
  async function searchPrices(){
    const exact=code.value.trim();
    if(!barcode.test(exact)){setStatus('8, 12, 13 veya 14 haneli barkod gir veya önce katalogdan ürün seç.');return;}
    if(!begin())return;
    const token=++generation;results.replaceChildren();setStatus('Türkiye fiyat gözlemleri aranıyor…');
    try{
      const data=await fetchData('/prices?barcode='+encodeURIComponent(exact));
      if(token!==generation)return;
      if(!Array.isArray(data.observations)||data.barcode!==exact)throw new Error('Fiyat yanıtı okunamadı. Manuel giriş kullanılabilir.');
      const rows=data.observations.filter(x=>x.barcode===exact&&x.currency==='TRY'&&Number.isFinite(x.price)&&x.price>0);
      if(!rows.length){setStatus('Bu barkod için uygun Türkiye fiyat gözlemi bulunamadı. Market Fiyatı sitesini açabilir veya manuel girebilirsin.');return;}
      setStatus(rows.length+' şube/indirim türü gözlemi bulundu. Canlı fiyat ve stok garantisi yok.'+(data.truncated?' İlk 50 kaynak kaydı değerlendirildi.':''));
      const oldest=7*24*60*60*1000;
      for(const discount of [false,true]){
        const group=rows.filter(x=>x.discount===discount).sort((a,b)=>a.price-b.price);
        if(!group.length)continue;
        addText(results,'h3',discount?'İndirimli gözlemler — koşulları kontrol et':'Normal fiyat gözlemleri — düşük fiyattan yükseğe','auto-group-title');
        group.forEach((r,i)=>{
          const item=document.createElement('article');item.className='auto-price-row';results.append(item);
          const head=document.createElement('div');head.className='auto-price-head';item.append(head);
          addText(head,'strong',r.store);addText(head,'strong',money(r.price)+' / paket','auto-price-value');
          addText(item,'small',[r.productName||(selected?.barcode===exact?selected.name:'')||'Barkod '+exact,r.quantity].filter(Boolean).join(' · '));
          addText(item,'small',[r.city,r.branch&&r.branch!==r.city?r.branch:''].filter(Boolean).join(' · ')||'Şube '+r.locationId);
          const stale=Date.now()-Date.parse(r.date+'T00:00:00Z')>oldest;
          addText(item,'small','Gözlem: '+dateTR(r.date)+(stale?' · 7 günden eski':'')+(discount?' · İndirim koşulu olabilir':''),'auto-price-meta');
          if(!discount&&i===0&&group.length>1)addText(item,'small','Listelenen normal gözlemlerde en düşük fiyat (bugünün fiyatı değildir).','auto-price-meta');
          const link=addText(item,'a','Open Prices · kaynak kaydı ↗','auto-source');
          link.href='https://prices.openfoodfacts.org/api/v1/prices/'+encodeURIComponent(r.id);link.target='_blank';link.rel='noopener noreferrer';
        });
      }
      addText(results,'p','Aynı barkodun paket fiyatları karşılaştırılır. Farklı tarihler, şubeler ve indirim koşulları sonucu etkiler. Otomatik gözlemler bütçeye veya manuel fiyat defterine eklenmez.','method-note');
    }catch(e){if(token===generation)setStatus(errorMessage(e));}finally{finish();}
  }
  find.addEventListener('click',searchProducts);
  lookup.addEventListener('click',searchPrices);
  $('#barcodeToPrice')?.addEventListener('click',()=>{
    const value=$('#barcodeInput').value.trim();
    if(!barcode.test(value)){toast('Önce geçerli barkodu gir.');return;}
    if(code.value!==value){query.value='';renderPriceResearch();}
    selected=null;code.value=value;products.replaceChildren();clearPrices();go('price');setStatus('Barkod aktarıldı. Türkiye fiyatlarını sorgula.');
  });
})();
