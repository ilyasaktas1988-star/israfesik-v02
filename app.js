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
if('serviceWorker' in navigator && location.protocol!=='file:'){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));}
