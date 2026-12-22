(() => {
 'use strict';
 const $=id=>document.getElementById(id),camp=/^VAC-CH-[a-f0-9]{32}$/i,dst=/^DST-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i,STORE='va_culture_visit_source_labels_v1';
 const norm=(c,d)=>c.toUpperCase().slice(0,7)+c.slice(7).toLowerCase()+'|DST-'+d.slice(4).toLowerCase();
 const sources={facebook:'Facebook',telegram:'Telegram',search:'Пошук',direct:'Прямий захід',other:'Інші сайти',va:'Ваш Адмін',unattributed:'Без даних про джерело'};
 const pages={home:'Головна',afisha:'Афіша',directions:'Учасники',participant:'Профілі учасників',weekend:'Вихідні на районі',routes:'Маршрут',venues:'Майданчики',venue:'Профілі майданчиків','venue-type':'Типи майданчиків',event:'Сторінки подій',announcements:'Оголошення','participant-entry':'Вхід / запрошення учасника',apply:'Анкета учасника'};
 const fmt=n=>Number(n||0).toLocaleString('uk-UA');
 function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
 function table(headers,rows){
  const scroll=el('div',undefined,'visit-table-scroll'),t=el('table',undefined,'visit-table'),thead=el('thead'),tr=el('tr'),tbody=el('tbody');
  headers.forEach(v=>tr.append(el('th',v)));thead.append(tr);t.append(thead,tbody);
  for(const r of rows){const row=el('tr');for(const v of r){const td=el('td');td.textContent=String(v);row.append(td);}tbody.append(row);}
  scroll.append(t);return scroll;
 }
 function readLabels(){try{const x=JSON.parse(localStorage.getItem(STORE)||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}catch{return {};}}
 function importLabels(obj){
  if(obj?.version!==1||!Array.isArray(obj.groups)||!Array.isArray(obj.campaigns)||!obj.trackingUrls||typeof obj.trackingUrls!=='object')throw Error('Оберіть архів JSON із розділу «Розповсюдження».');
  const groups=new Map(obj.groups.filter(x=>typeof x?.id==='string'&&typeof x?.name==='string').map(x=>[x.id,x.name.slice(0,200)]));
  const materials=new Map(obj.campaigns.filter(x=>typeof x?.id==='string'&&typeof x?.title==='string').map(x=>[x.id,x.title.slice(0,200)]));
  const out=Object.create(null);
  for(const [material,links] of Object.entries(obj.trackingUrls)){
   if(!links||typeof links!=='object')continue;
   for(const [group,link] of Object.entries(links)){
    if(!groups.has(group)||typeof link!=='string'||link.length>5000)continue;
    try{
     const u=new URL(link),c=u.searchParams.get('utm_campaign')||'',d=u.searchParams.get('utm_content')||'';
     if(camp.test(c)&&dst.test(d))out[norm(c,d)]={group:groups.get(group),material:materials.get(material)||''};
    }catch{}
   }
  }
  return out;
 }
 function mount({rpc,context}){
  const nav=$('nav-visits'),modal=$('visit-modal'),content=$('visit-report'),status=$('visit-status'),period=$('visit-period'),refresh=$('visit-refresh'),file=$('visit-import'),importStatus=$('visit-import-status');
  let seq=0,data=null,labels=readLabels();
  const admin=()=>context()?.admin===true;
  function sync(){nav.hidden=!admin();}
  function reset(){seq++;data=null;content.replaceChildren();status.textContent='';importStatus.textContent='';nav.hidden=true;refresh.disabled=false;if(modal.open)modal.close();}
  function render(){
   content.replaceChildren();if(!data)return;
   const summary=el('div',undefined,'visit-metrics');
   for(const [lbl,val] of [['Перегляди сторінок',data.views],['Відвідування',data.visits],['Браузери (орієнтовно)',data.browsers],['Повторні браузери',data.returning],['Нові заявки',data.applications],['Заявки з джерелом',data.attributed_applications],['Переходи до квитків',data.ticket_clicks],['Переходи до Клубу',data.club_clicks],['До анкети',data.join_clicks]]){
    const card=el('div',undefined,'visit-metric');card.append(el('strong',fmt(val)),el('span',lbl));summary.append(card);
   }
   content.append(summary,el('h3','Джерела та розсилки'));
   const rows=(data.sources||[]).map(s=>{
    const valid=camp.test(s.campaign||'')&&dst.test(s.recipient||''),label=valid?labels[norm(s.campaign,s.recipient)]:null;
    const name=[sources[s.source]||s.source,label?.group||(!label&&valid?s.recipient:'')].filter(Boolean).join(' · ');
    return [name,label?.material|| (s.campaign||'—'),fmt(s.visits),fmt(s.views),fmt(s.ticket_clicks),fmt(s.club_clicks),fmt(s.join_clicks),fmt(s.applications)];
   });
   if(rows.length)content.append(table(['Джерело / адресат','Матеріал / код','Заходи','Перегляди','Квитки','Клуб','До анкети','Заявки'],rows));
   else content.append(el('p','За цей період даних ще немає.','meta'));
   content.append(el('h3','Розділи Простору'),table(['Розділ','Відвідування','Перегляди'],(data.pages||[]).map(r=>[pages[r.page]||r.page,fmt(r.visits),fmt(r.views)])),el('h3','Динаміка за днями'),table(['Дата (Київ)','Відвідування за день','Перегляди'],(data.daily||[]).map(r=>[r.day,fmt(r.visits),fmt(r.views)])));
  }
  async function load(){
   if(!admin()||!modal.open)return;
   const ctx=context(),mine=++seq;refresh.disabled=true;data=null;content.replaceChildren();status.textContent='Завантажуємо статистику…';
   try{
    const r=await rpc('admin_visit_report',{p_days:Number(period.value)});
    if(!admin()||context()?.generation!==ctx.generation||seq!==mine||!modal.open)return;
    if(!r||!Array.isArray(r.sources)||!Array.isArray(r.daily)||!Array.isArray(r.pages))throw Error('BAD_RESPONSE');
    data=r;status.textContent='Період: '+r.from+' — '+r.to;render();
   }catch(e){if(seq===mine&&modal.open)status.textContent='Не вдалося отримати статистику. Перевірте, чи встановлено міграцію 022, доступ адміністратора та інтернет.';}
   finally{if(seq===mine)refresh.disabled=false;}
  }
  nav.addEventListener('click',()=>{if(!admin())return;modal.showModal();load();});
  $('visit-close').addEventListener('click',()=>modal.close());
  modal.addEventListener('close',()=>{seq++;data=null;content.replaceChildren();status.textContent='';refresh.disabled=false;});
  refresh.addEventListener('click',load);period.addEventListener('change',load);
  file.addEventListener('change',async()=>{
   if(!admin()||!file.files?.[0])return;const ctx=context(),f=file.files[0];file.value='';
   try{
    if(f.size>30*1024*1024)throw Error('Архів завеликий (понад 30 МБ).');
    const added=importLabels(JSON.parse(await f.text()));
    if(!admin()||context()?.generation!==ctx.generation||!modal.open)return;
    const count=Object.keys(added).length;if(!count)throw Error('У цьому архіві немає індивідуальних кодів.');
    labels={...labels,...added};
    try{localStorage.setItem(STORE,JSON.stringify(labels));importStatus.textContent='Завантажено відповідностей: '+count+'. Назви збережено у цьому браузері.';}
    catch{importStatus.textContent='Назви доступні до перезавантаження сторінки; браузер не дозволив зберегти їх.';}
    render();
   }catch(e){if(admin()&&context()?.generation===ctx.generation)importStatus.textContent=e.message||'Не вдалося прочитати архів.';}
  });
  return {sync,reset};
 }
 window.VA_VISIT_CABINET=Object.freeze({mount,importLabels});
})();
