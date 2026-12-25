(async () => {
  'use strict';
  const page=document.body.dataset.page;
  const livePages=['home','afisha','directions','participant','weekend','routes','venues','venue','venue-type','event','announcements'];
  const isLive=livePages.includes(page);
  let V=window.VA_PUBLIC?.base()||(isLive?{links:{main:'https://vash-admin.com/',tickets:'https://kr.vash-admin.com/afisha/',club:'https://vash-admin.com/club/',transport:'https://kr.gov.ua/upravlinnya-transportu-ta-telekomunikacziyi-1'}}:window.VA),loadError=null;
  const root=document.body.dataset.root||(page==='home'?'./':'../');
  const el=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search);
  const attributionKeys=['campaign_id','utm_source','utm_medium','utm_campaign','utm_content','ref','va_source','fbclid'];
  const attribution=new URLSearchParams();
  for(const k of attributionKeys){const v=params.get(k);if(v&&v.length<=500)attribution.set(k,v);}
  const withAttribution=q=>{const p=new URLSearchParams(q);for(const [k,v] of attribution)if(!p.has(k))p.set(k,v);return p;};
  const publicLink=(p,q={})=>{const search=withAttribution(q).toString();return root+p+(search?'?'+search:'');};
  const ticketBase='https://monks-commits.github.io/ticketing-core/site-project/pages/';
  const validSeance=id=>/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(id||'');
  function purchaseURL(x){
    const raw=x.participation?.url;
    if(x.participation?.kind!=='va_ticket'||!raw)return raw;
    try{
      const dest=new URL(raw);
      // Convert the already-verified first-party legacy purchase link to its actual hall.
      let id=dest.searchParams.get('seance')||dest.searchParams.get('seance_id');
      if(dest.origin==='https://vash-admin.com'&&['/afisha','/afisha/','/afisha/index.html','/afisha.html'].includes(dest.pathname)&&validSeance(id)){
        dest.href=ticketBase+'hall.html?seance='+encodeURIComponent(id);
      }
      if(dest.origin!=='https://monks-commits.github.io'||dest.pathname!=='/ticketing-core/site-project/pages/hall.html'||dest.searchParams.get('source')==='gateway'||dest.username||dest.password)return raw;
      id=dest.searchParams.get('seance');if(!validSeance(id))return raw;
      const campaign=(attribution.get('utm_campaign')||attribution.get('campaign_id')||'').trim();
      for(const k of attributionKeys){const v=attribution.get(k);if(v&&k!=='campaign_id'&&!dest.searchParams.has(k))dest.searchParams.set(k,v);}
      if(!/^(VAC|VAA)-[A-Za-z0-9_-]+$/.test(campaign)||campaign.length>160)return dest.href;
      const entry=new URL(ticketBase+'campaign-entry.html');
      entry.searchParams.set('campaign_id',campaign);entry.searchParams.set('seance_id',id);
      entry.searchParams.set('utm_source',attribution.get('utm_source')||'va');
      entry.searchParams.set('utm_medium',attribution.get('utm_medium')||'campaign');
      entry.searchParams.set('utm_campaign',campaign);
      for(const k of ['utm_content','ref']){const v=dest.searchParams.get(k);if(v)entry.searchParams.set(k,v);}
      return entry.href;
    }catch{return raw;}
  }
  const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const href=(p,q={})=>publicLink(p+'/index.html',q);
  const dateLabel=(s,opts={weekday:'short',day:'numeric',month:'short'})=>new Intl.DateTimeFormat('uk-UA',{...opts,timeZone:'Europe/Kyiv'}).format(new Date(s+'T12:00:00Z'));
  const venue=id=>V.venues.find(v=>v.id===id);
  const venueType=id=>V.venueTypes.find(t=>t.id===id);
  const venueURL=v=>href('venue',{id:v.id});
  const eventURL=x=>href('event',{id:x.id});
  const actionLabel=x=>({va_ticket:'Купити квитки',va_registration:'Зареєструватися',open_entry:'Вільний вхід',external:'Умови участі'}[x.participation?.kind]||'Умови участі');
  const actionMarkup=(x,cls='action small-action')=>{
    const a=x.participation||{};
    // Approved native links or precise links generated from the mapped public VA storefront.
    if(a.verified&&a.url&&window.VA_PUBLIC?.safeURL(a.url)){
      const intro=x.source==='va_ticket_storefront'?' data-va-ticket-session="'+e(x.sourceSessionId)+'" data-va-ticket-start="'+e(x.startsAt)+'" data-va-ticket-poster="'+e(x.posterUrl||'')+'" data-va-ticket-title="'+e(x.title)+'"':'';
      return '<a class="'+cls+'" href="'+e(purchaseURL(x))+'"'+intro+'>'+e(actionLabel(x))+'</a>';
    }
    if(a.kind==='open_entry')return '<span class="pill free">Вільний вхід</span>';
    return '<span class="meta">Умови участі уточнюються</span>';
  };

  const media=x=>{
    const poster=window.VA_PUBLIC?.safeURL(x.posterUrl);
    return '<div class="event-media '+e(x.color||'')+'"'+(x.free&&x.posterRevision?' data-event-poster="'+e(x.id)+'" data-poster-revision="'+e(x.posterRevision)+'" data-poster-title="'+e(x.title)+'"':'')+'>'+(poster?'<img loading="lazy" referrerpolicy="no-referrer" src="'+e(poster)+'" alt="Афіша: '+e(x.title)+'">':x.img?'<img loading="lazy" src="'+root+'assets/'+e(x.img)+'" alt="Архівна афіша: '+e(x.title)+'">':'<span class="media-title">'+e(x.title)+'</span>')+'</div>';
  };
  const card=x=>'<article class="event-card"><a href="'+eventURL(x)+'" aria-label="'+e(x.title)+'">'+media(x)+'</a><div class="event-body"><p class="date-line">'+e(dateLabel(x.date))+' · '+e(x.time)+'</p><h3><a href="'+eventURL(x)+'">'+e(x.title)+'</a></h3><p class="meta">'+e(venue(x.venue).name)+'</p><p class="meta">'+e(x.district)+' · '+e(x.type)+'</p><div class="event-bottom"><span class="pill '+(x.free?'free':'')+'">'+(x.free?'Безоплатно':(x.participation.kind==='external'?'Умови участі':'Квитки'))+'</span><a href="'+eventURL(x)+'">Детальніше →</a></div><div class="card-action">'+actionMarkup(x)+'</div></div></article>';
  // Native free-event poster is fetched only for visible cards. Keep title fallback on any error.
  const queue=[],seen=new WeakSet(),cache=new Map();let downloading=0;
  function pumpPosters(){
    while(downloading<2&&queue.length){
      const node=queue.shift();if(!node.isConnected)continue;
      downloading++;
      const session=node.dataset.eventPoster,revision=node.dataset.posterRevision,key=session+':'+revision;
      let request=cache.get(key);
      if(!request){request=window.VA_PUBLIC.eventPoster(session,revision).catch(()=>null);cache.set(key,request);if(cache.size>4)cache.delete(cache.keys().next().value);}
      request.then(src=>{if(!src||!node.isConnected)return;const img=document.createElement('img');img.alt='Афіша: '+node.dataset.posterTitle;img.onload=()=>{if(node.isConnected)node.replaceChildren(img);};img.src=src;}).finally(()=>{downloading--;pumpPosters();});
    }
  }
  function scanPosters(){
    for(const node of document.querySelectorAll('[data-event-poster]')){
      if(seen.has(node))continue;seen.add(node);
      if(posterObserver)posterObserver.observe(node);else{queue.push(node);pumpPosters();}
    }
  }
  const posterObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    for(const item of entries)if(item.isIntersecting){posterObserver.unobserve(item.target);queue.push(item.target);}pumpPosters();
  },{rootMargin:'100px'}):null;
  if(typeof MutationObserver==='function'&&window.VA_PUBLIC?.eventPoster){
    new MutationObserver(scanPosters).observe(document.body,{childList:true,subtree:true});
  }
  const sort=(a,b)=>(a.date+a.time).localeCompare(b.date+b.time);
  const nav=[['home','Головна',publicLink('index.html')],['afisha','Афіша',href('afisha')],['announcements','Оголошення',href('announcements')],['together','На події разом','https://vash-admin.com/club/?section=together'],['offers','Акції та розіграші','https://vash-admin.com/club/?section=offers'],['directions','Учасники',href('directions')],['weekend','Вихідні на районі',href('weekend')],['routes','Маршрут',href('routes')]];
  el('site-header').innerHTML=(isLive?'<div class="demo-bar">Сайт щойно створено й поступово наповнюється. Ласкаво просимо!</div>':'<div class="demo-bar">Демонстраційний режим · приклади, не чинна афіша</div>')+'<header class="site-header"><div class="wrap header-inner"><a class="brand" href="'+e(publicLink('index.html'))+'"><span class="mark">VA</span><span>Культурний простір<br>Кривого Рогу</span></a><nav class="nav" aria-label="Основне меню">'+nav.map(([id,label,url])=>'<a '+(['together','offers'].includes(id)?'class="club-benefit" data-club-benefit="'+id+'" ':'')+(id===page||(id==='directions'&&['participant','venues','venue','venue-type'].includes(page))?'aria-current="page" ':'')+'href="'+e(url)+'">'+label+'</a>').join('')+'<a href="'+V.links.club+'">Клуб</a></nav><a class="action" href="'+root+'pilot/participant.html'+'">Інформація та вхід для учасників</a></div></header>';
  el('site-footer').innerHTML='<footer class="site-footer"><div class="wrap footer-inner"><p>VA — Культурний простір Кривого Рогу<br>Незалежна культурна платформа</p><div class="footer-links"><a href="'+V.links.main+'">Ваш Адмін</a><a href="'+e(href('afisha'))+'">Афіша</a><a href="https://vash-admin.com/afisha/howto.html">Як придбати квитки VA</a><a href="https://vash-admin.com/afisha/docs.html?doc=offer">Умови придбання квитків VA</a><a href="https://vash-admin.com/afisha/contacts.html">Контакти квиткового сервісу</a><a href="'+V.links.club+'">Клуб</a><a href="'+V.links.transport+'">Міський транспорт</a></div></div></footer>';
  // A brief introduction to Club benefits. Links still work directly if dialogs are unsupported.
  const benefitDialog=document.createElement('dialog');
  if(typeof benefitDialog.showModal==='function'){
    const benefits={
      together:{
        title:'На події разом',
        intro:'Немає з ким піти на виставу, концерт, виставку чи іншу культурну подію?',
        items:['Знайомтеся з людьми зі спільними інтересами.','Створюйте власний культурний портрет.','Запрошуйте на події та спілкуйтеся приватно.'],
        note:'Пошук компанії доступний підтвердженим учасникам Клубу «Ваш Адмін».',
        action:'Знайти компанію',url:'https://vash-admin.com/club/?section=together'
      },
      offers:{
        title:'Акції та розіграші',
        intro:'Відкрийте можливості Клубу «Ваш Адмін».',
        items:['Розіграші квитків.','Спеціальні пропозиції.','Клубні привілеї.'],
        note:'Переглядайте актуальні пропозиції та умови участі.',
        action:'Переглянути пропозиції',url:'https://vash-admin.com/club/?section=offers'
      }
    };
    benefitDialog.id='va-club-benefit-dialog';
    benefitDialog.className='va-club-benefit-dialog';
    benefitDialog.setAttribute('aria-labelledby','va-benefit-title');
    benefitDialog.setAttribute('aria-describedby','va-benefit-intro');
    document.body.append(benefitDialog);
    let benefitTrigger=null;
    document.querySelectorAll('a[data-club-benefit]').forEach(a=>a.setAttribute('aria-haspopup','dialog'));
    document.addEventListener('click',ev=>{
      const link=ev.target.closest?.('a[data-club-benefit]');
      if(!link||ev.defaultPrevented||ev.button!==0||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;
      const benefit=benefits[link.dataset.clubBenefit];
      if(!benefit||benefitDialog.open)return;
      benefitDialog.innerHTML='<button class="dialog-close" type="button" aria-label="Закрити" autofocus>×</button>'
        +'<h2 id="va-benefit-title">'+e(benefit.title)+'</h2>'
        +'<p id="va-benefit-intro">'+e(benefit.intro)+'</p>'
        +'<ul>'+benefit.items.map(item=>'<li>'+e(item)+'</li>').join('')+'</ul>'
        +'<p class="meta va-benefit-note">'+e(benefit.note)+'</p>'
        +'<div class="va-benefit-actions"><a class="action" href="'+e(benefit.url)+'">'+e(benefit.action)+' →</a>'
        +'<a class="action secondary" href="https://vash-admin.com/club/#join">Отримати клубну картку</a></div>';
      benefitDialog.querySelector('button').addEventListener('click',()=>benefitDialog.close());
      try{benefitDialog.showModal();benefitTrigger=link;ev.preventDefault();}catch{/* Direct link is the fallback. */}
    });
    benefitDialog.addEventListener('click',ev=>{
      if(ev.target!==benefitDialog)return;
      const r=benefitDialog.getBoundingClientRect();
      if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)benefitDialog.close();
    });
    benefitDialog.addEventListener('close',()=>{
      if(benefitTrigger?.isConnected)benefitTrigger.focus({preventScroll:true});
      benefitTrigger=null;
    });
  }
  // Directions and participant views load filtered data in directions.js.
  if(!isLive||['directions','participant','announcements'].includes(page))return;
  if(!window.VA_PUBLIC){const notice=document.createElement('p');notice.className='notice';notice.textContent='Оновіть сторінку: публічний каталог ще не завантажився.';document.querySelector('main').prepend(notice);return;}
  const loading=document.createElement('p');loading.className='meta';loading.setAttribute('role','status');loading.textContent='Завантаження підтверджених даних…';document.querySelector('main').prepend(loading);
  try{V=await window.VA_PUBLIC.load(page==='event'&&/^va-ticket:[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(params.get('id')||'')?{session:params.get('id')}:{});loading.remove();if(V.mirrorUnavailable){const notice=document.createElement('p');notice.className='notice';notice.textContent='Квиткова афіша VA тимчасово недоступна. Інші події відображаються без змін.';document.querySelector('main').prepend(notice);}}
  catch(err){loadError=window.VA_PUBLIC?.errorText(err)||'Не вдалося підключити каталог.';loading.textContent=loadError;loading.className='notice';}
  if(attribution.size){
    for(const link of document.querySelectorAll('main a[href]')){
      try{const u=new URL(link.getAttribute('href'),location.href);
      if(u.origin===location.origin&&/\/index\.html$/.test(u.pathname)&&!u.pathname.includes('/pilot/')&&!u.pathname.includes('/apply/')){
        for(const [k,v] of attribution)if(!u.searchParams.has(k))u.searchParams.set(k,v);
        link.href=u.href;
      }}catch{}
    }
  }
  const weekend=V.events.filter(x=>[V.dates.sat,V.dates.sun].includes(x.date)).sort(sort);
  const empty=message=>'<div class="empty">'+e(loadError||message)+'</div>';
  const options=(list,all)=>'<option value="">'+all+'</option>'+list.map(i=>'<option value="'+e(i)+'">'+e(i)+'</option>').join('');
  const filterDistrict=()=>{const selector=el('district');selector.innerHTML=options(V.districts,'Усі райони');if(V.districts.includes(params.get('district')))selector.value=params.get('district');};
  const showCards=(target,items)=>{target.innerHTML=items.length?items.map(card).join(''):empty('За вибраними параметрами опублікованих подій немає.');};
  const categoryCards=()=>V.venueTypes.map(t=>'<a class="venue-type" href="'+href('venues',{type:t.id})+'"><span>'+e(t.label)+'</span><span aria-hidden="true">→</span></a>').join('');
  const venueCard=v=>'<article class="venue"><a class="venue-img" href="'+venueURL(v)+'" aria-label="'+e(v.name)+'">'+(v.img?'<img src="'+root+'assets/'+e(v.img)+'" alt="'+e(v.name)+'" loading="lazy">':e(v.type))+'</a><div class="venue-body"><p class="meta">'+e(v.type)+'</p><h3><a href="'+venueURL(v)+'">'+e(v.name)+'</a></h3><p>'+e([v.district,v.address].filter(Boolean).join(' · '))+'</p><div class="venue-actions"><a class="text-link" href="'+venueURL(v)+'">Профіль →</a><a class="text-link" href="'+href('afisha',{venue:v.id})+'">Події →</a></div></div></article>';
  const showVenues=(target,items)=>{target.innerHTML=items.length?items.map(venueCard).join(''):empty('У цьому розділі поки немає опублікованих майданчиків.');
    target.querySelectorAll('.venue-img').forEach((box,i)=>window.VAVenue?.mount(items[i],box,'cover'));};
  if(page==='home'){
    el('venue-types').innerHTML=categoryCards();
    el('districts').innerHTML=V.districts.map(d=>'<a class="district" href="'+href('weekend',{district:d})+'">'+e(d)+'<span>'+(loadError?'—':weekend.filter(x=>x.district===d).length)+' подій →</span></a>').join('');
    showCards(el('featured'),V.events.slice().sort(sort).slice(0,3));
  }
  if(page==='afisha'){
    filterDistrict();el('category').innerHTML=options([...new Set(V.events.map(x=>x.type))],'Усі жанри');
    // Show actual published session dates in Kyiv time, not just the weekend dates.
    const eventDates=[...new Set(V.events.map(x=>x.date))].sort();
    const period=el('period');
    period.innerHTML='<option value="">Усі дати</option><option value="today">Сьогодні</option><option value="weekend">Найближчі вихідні</option>'+eventDates.map(d=>'<option value="'+e(d)+'">'+e(dateLabel(d))+'</option>').join('');
    const requestedPeriod=params.get('period');
    const initialPeriod=requestedPeriod==='sat'?V.dates.sat:requestedPeriod==='sun'?V.dates.sun:requestedPeriod;
    if([...period.options].some(o=>o.value===initialPeriod))period.value=initialPeriod;
    let selectedVenue=params.get('venue')||null, selectedVenueType=params.get('venueType')||null,selectedOrg=params.get('org')||null;
    if(selectedVenue)el('venue-note').textContent='Майданчик: '+(venue(selectedVenue)?.name||'Недоступний');
    else if(selectedVenueType)el('venue-note').textContent='Тип майданчика: '+(venueType(selectedVenueType)?.label||'Невідомий');
    else if(selectedOrg)el('venue-note').textContent='Події учасника';
    const render=()=>{const q=el('va-city-event-search').value.trim().toLocaleLowerCase('uk');const p=el('period').value;
      const items=V.events.filter(x=>(!selectedOrg||x.organizer===selectedOrg)&&(!selectedVenue||x.venue===selectedVenue)&&(!selectedVenueType||venue(x.venue).typeId===selectedVenueType)&&(!q||(x.title+' '+venue(x.venue).name+' '+x.type).toLocaleLowerCase('uk').includes(q))&&(!el('district').value||x.district===el('district').value)&&(!el('category').value||x.type===el('category').value)&&(!el('free').checked||x.free)&&(!p||(p==='weekend'?[V.dates.sat,V.dates.sun].includes(x.date):x.date===(p==='today'?V.dates.today:p)))).sort(sort);
      el('count').textContent=loadError?'Дані недоступні':'Знайдено сеансів: '+items.length;showCards(el('results'),items);
    };
    ['va-city-event-search','district','category','period','free'].forEach(id=>el(id).addEventListener('input',render));
    el('reset').addEventListener('click',()=>{el('filters').reset();selectedVenue=null;selectedVenueType=null;selectedOrg=null;el('venue-note').textContent='';render()});
    el('filters').addEventListener('submit',ev=>ev.preventDefault());render();
  }
  if(page==='weekend'){
    filterDistrict();
    el('weekend-date').textContent=dateLabel(V.dates.sat,{day:'numeric',month:'long'})+' — '+dateLabel(V.dates.sun,{day:'numeric',month:'long'});
    const render=()=>{const selected=el('district').value;const items=weekend.filter(x=>!selected||x.district===selected);el('groups').innerHTML='';
      const ds=selected?[selected]:V.districts;
      for(const d of ds){const list=items.filter(x=>x.district===d);if(!list.length)continue;const section=document.createElement('section');section.className='group';section.innerHTML='<div class="section-head"><h2>'+e(d)+' район</h2><a class="text-link" href="'+href('routes',{district:d})+'">Скласти маршрут →</a></div><div class="cards">'+list.map(card).join('')+'</div>';el('groups').append(section);}
      if(!items.length)el('groups').innerHTML=empty('У цьому районі поки немає підтверджених подій на вихідні.');
    };el('district').addEventListener('change',render);render();
  }
  if(page==='event'){
    const x=V.events.find(x=>x.id===params.get('id'));if(!x){el('detail').innerHTML=empty('Подію не знайдено або знято з публікації.');return;}
    document.title=x.title+' — VA';
    el('detail').innerHTML='<div class="event-detail">'+media(x)+'<div><p class="eyebrow">'+e(x.type)+'</p><h1>'+e(x.title)+'</h1><p class="revision-details">'+e(x.desc)+'</p><div class="detail-info"><div><strong>Коли</strong> '+e(dateLabel(x.date,{weekday:'long',day:'numeric',month:'long'}))+' · '+e(x.time)+(Number.isInteger(x.duration)?' · '+e(x.duration)+' хв':'')+'</div><div><strong>Організатор</strong> '+(x.organizerProfilePublic===false?e(x.organizerName):'<a class="text-link" href="'+href('participant',{id:x.organizer})+'">'+e(x.organizerName)+'</a>')+'</div><div><strong>Майданчик</strong> <a class="text-link" href="'+venueURL(venue(x.venue))+'">'+e(venue(x.venue).name)+'</a></div><div><strong>Район</strong> '+e(x.district)+'</div><div><strong>Участь</strong> '+e(actionLabel(x))+'</div>'+(x.age?'<div><strong>Вік</strong> '+e(x.age)+'</div>':'')+'</div><div class="hero-actions">'+actionMarkup(x,'action')+'<a class="action secondary" href="'+href('routes',{district:x.district,date:x.date,event:x.id})+'">Додати в маршрут</a><a class="action secondary" href="'+V.links.club+'">До Клубу VA</a></div></div></div>';

  }
  if(page==='venues'){
    el('venue-types').innerHTML=categoryCards();
    const selected=params.get('type'),t=venueType(selected);
    if(selected){el('venue-heading').textContent=t?.label||'Тип майданчика не знайдено';el('venue-all').hidden=false;}
    showVenues(el('venue-list'),selected?V.venues.filter(v=>v.typeId===selected):V.venues);
  }
  if(page==='venue-type'){
    const t=venueType(document.body.dataset.type);
    const list=t?V.venues.filter(v=>v.typeId===t.id):[];
    showVenues(el('venue-list'),list);
    showCards(el('venue-events'),V.events.filter(x=>list.some(v=>v.id===x.venue)).sort(sort));
    if(t)el('type-afisha').href=href('afisha',{venueType:t.id});
  }
  if(page==='venue'){
    const v=venue(params.get('id'));
    if(!v){el('venue-detail').innerHTML=empty('Майданчик не знайдено або приховано.');el('venue-events').innerHTML=empty('Немає подій.');return;}
    const t=venueType(v.typeId);
    document.title=v.name+' — VA';
    el('venue-detail').innerHTML='<p class="breadcrumbs"><a href="'+href('venues')+'">Майданчики</a> / <a href="'+href('venues',{type:t.id})+'">'+e(t.label)+'</a></p><div class="venue-profile">'+(v.img?'<img class="venue-photo" src="'+root+'assets/'+e(v.img)+'" alt="'+e(v.name)+'">':'')+'<div><p class="eyebrow">'+e(v.type)+'</p><h1>'+e(v.name)+'</h1><p>'+e([v.district,v.address].filter(Boolean).join(' · '))+'</p><p><a class="text-link" href="'+href('participant',{id:v.organizationId})+'">'+e(v.organizationName)+'</a></p></div></div>';
    window.VAVenue?.mount(v,el('venue-detail').querySelector('.venue-profile'),'full');
    el('venue-afisha').href=href('afisha',{venue:v.id});
    showCards(el('venue-events'),V.events.filter(x=>x.venue===v.id).sort(sort));
  }
  if(page==='routes'){
    filterDistrict();if(!el('district').value)el('district').value=V.districts[0];
    el('day').innerHTML=[...new Set([V.dates.today,V.dates.sat,V.dates.sun,V.dates.next,...V.events.map(x=>x.date)])].filter(d=>d>=V.dates.today).sort().map(d=>'<option value="'+d+'">'+e(dateLabel(d,{weekday:'long',day:'numeric',month:'long'}))+'</option>').join('');
    if([...el('day').options].some(o=>o.value===params.get('date')))el('day').value=params.get('date');
    let selected=new Set(params.has('event')?[params.get('event')]:[]);
    const time=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};
    const renderRoute=()=>{const items=V.events.filter(x=>selected.has(x.id)&&x.date===el('day').value&&x.district===el('district').value).sort(sort);let overlap=false;for(let i=1;i<items.length;i++)if(Number.isInteger(items[i-1].duration)&&time(items[i-1].time)+items[i-1].duration>time(items[i].time))overlap=true;el('route-output').innerHTML=items.length?'<h3>Ваш план дня</h3><ol>'+items.map(x=>'<li class="route-plan-item"><div><strong>'+e(x.time)+'</strong> — <a href="'+eventURL(x)+'">'+e(x.title)+'</a><br><span class="meta">'+e(venue(x.venue).name)+(Number.isInteger(x.duration)?' · '+x.duration+' хв':' · тривалість уточнюється')+'</span></div><div class="route-plan-action">'+actionMarkup(x)+'</div></li>').join('')+'</ol>'+(overlap?'<p class="notice">Час подій перетинається. Змініть вибір.</p>':'')+'<p class="meta">Час переїзду не враховано. Для подій без вказаної тривалості перетин часу не перевіряється. Перед поїздкою перевірте чинний розклад та умови події.</p><a class="action secondary" href="'+V.links.transport+'">Міський транспорт ↗</a>':'<p>Оберіть події, щоб побачити план дня.</p>';};
    const renderList=()=>{const items=V.events.filter(x=>x.date===el('day').value&&x.district===el('district').value).sort(sort);el('route-list').innerHTML=items.length?items.map(x=>'<label class="route-row"><input type="checkbox" autocomplete="off" value="'+e(x.id)+'" '+(selected.has(x.id)?'checked':'')+'><span class="route-meta"><strong>'+e(x.title)+'</strong><span class="meta" style="display:block">'+e(venue(x.venue).name)+'</span></span><strong>'+e(x.time)+'</strong></label>').join(''):empty('Немає підтверджених подій для цієї дати й району.');
      const inputs=Array.from(el('route-list').querySelectorAll('input[type="checkbox"]'));
      inputs.forEach(c=>{c.checked=selected.has(c.value);});
      const sync=()=>{selected=new Set(inputs.filter(c=>c.checked).map(c=>c.value));renderRoute();};
      inputs.forEach(c=>{c.addEventListener('change',sync);c.addEventListener('input',sync);});renderRoute();};
    window.addEventListener('pageshow',()=>{const inputs=Array.from(el('route-list').querySelectorAll('input[type="checkbox"]'));if(inputs.length){inputs.forEach(c=>{c.checked=selected.has(c.value)});renderRoute();}});
    ['district','day'].forEach(id=>el(id).addEventListener('change',()=>{selected=new Set();renderList()}));renderList();
  }
})();
