(() => {
  'use strict';
  const V=window.VA;
  const page=document.body.dataset.page;
  const root=document.body.dataset.root||(page==='home'?'./':'../');
  const el=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search);
  const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const href=(p,q={})=>root+p+'/index.html'+(Object.keys(q).length?'?'+new URLSearchParams(q):'');
  const dateLabel=(s,opts={weekday:'short',day:'numeric',month:'short'})=>new Intl.DateTimeFormat('uk-UA',opts).format(new Date(s+'T12:00:00'));
  const venue=id=>V.venues.find(v=>v.id===id);
  const venueType=id=>V.venueTypes.find(t=>t.id===id);
  const venueURL=v=>href('venue',{id:v.id});
  const eventURL=x=>href('event',{id:x.id});
  const actionLabel=x=>({va_ticket:'Купити квитки',va_registration:'Зареєструватися',open_entry:'Вільний вхід',external:'Перейти до реєстрації'}[x.participation?.kind]||'Умови участі');
  const actionMarkup=(x,cls='action small-action')=>{
    const a=x.participation||{};
    // Only use a precise, previously verified HTTPS destination. No generic ticket list as a substitute.
    if(a.verified&&a.url&&/^https:\/\//i.test(a.url))return '<a class="'+cls+'" href="'+e(a.url)+'">'+e(actionLabel(x))+'</a>';
    if(a.kind==='open_entry')return '<span class="pill free">Вільний вхід (демо)</span>';
    return '<button type="button" class="'+cls+'" data-participation-event="'+e(x.id)+'">'+e(actionLabel(x))+'</button>';
  };
  const actionDialog=x=>{
    let dlg=el('participation-dialog');
    if(!dlg){
      dlg=document.createElement('dialog');
      dlg.id='participation-dialog';dlg.className='participation-dialog';dlg.setAttribute('aria-label','Демонстрація участі в події');
      document.body.append(dlg);
    }
    dlg.innerHTML='<form method="dialog"><button class="dialog-close" aria-label="Закрити">×</button></form><p class="eyebrow">Демонстрація переходу</p><h2>'+e(actionLabel(x))+'</h2><h3>'+e(x.title)+'</h3><p class="meta">'+e(dateLabel(x.date))+' · '+e(x.time)+' · '+e(venue(x.venue).name)+'</p><p>На основі підтвердженого сеансу ця кнопка відкриватиме '+(x.participation?.kind==='va_registration'?'форму безоплатної реєстрації':'сторінку покупки квитків саме на цю подію')+'.<br>Зараз це приклад, реєстрація та оплата не виконуються.</p><form method="dialog"><button class="action">Повернутися</button></form>';
    dlg.showModal();
  };
  document.addEventListener('click',ev=>{const btn=ev.target.closest('[data-participation-event]');if(!btn)return;const x=V.events.find(i=>i.id===btn.dataset.participationEvent);if(x)actionDialog(x);});

  const media=x=>'<div class="event-media '+e(x.color||'')+'">'+(x.img?'<img loading="lazy" src="'+root+'assets/'+e(x.img)+'" alt="Архівна афіша: '+e(x.title)+'">':'<span class="media-title">'+e(x.title)+'</span>')+'</div>';
  const card=x=>'<article class="event-card"><a href="'+eventURL(x)+'" aria-label="'+e(x.title)+'">'+media(x)+'</a><div class="event-body"><p class="date-line">'+e(dateLabel(x.date))+' · '+e(x.time)+'</p><h3><a href="'+eventURL(x)+'">'+e(x.title)+'</a></h3><p class="meta">'+e(venue(x.venue).name)+'</p><p class="meta">'+e(x.district)+' · '+e(x.type)+'</p><div class="event-bottom"><span class="pill '+(x.free?'free':'')+'">'+(x.free?'Безоплатно (демо)':'Квитки (демо)')+'</span><a href="'+eventURL(x)+'">Детальніше →</a></div><div class="card-action">'+actionMarkup(x)+'</div></div></article>';
  const sort=(a,b)=>(a.date+a.time).localeCompare(b.date+b.time);
  const weekend=V.events.filter(x=>[V.dates.sat,V.dates.sun].includes(x.date)).sort(sort);
  const nav=[['home','Головна',root+'index.html'],['afisha','Афіша',href('afisha')],['directions','Учасники',href('directions')],['weekend','Вихідні на районі',href('weekend')],['routes','Маршрут',href('routes')],['venues','Майданчики',href('venues')]];
  el('site-header').innerHTML='<div class="demo-bar">Демонстраційна версія · дати, райони та умови участі є прикладами, не чинною афішею.</div><header class="site-header"><div class="wrap header-inner"><a class="brand" href="'+root+'index.html"><span class="mark">VA</span><span>Культурний простір<br>Кривого Рогу</span></a><nav class="nav" aria-label="Основне меню">'+nav.map(([id,label,url])=>'<a '+(id===page||(id==='venues'&&['venue','venue-type'].includes(page))?'aria-current="page" ':'')+'href="'+url+'">'+label+'</a>').join('')+'<a href="'+V.links.club+'">Клуб</a></nav><a class="action" href="'+href('pilot')+'">Кабінет</a></div></header>';
  el('site-footer').innerHTML='<footer class="site-footer"><div class="wrap footer-inner"><p>VA — Культурний простір Кривого Рогу<br>Незалежний демонстраційний каркас</p><div class="footer-links"><a href="'+V.links.main+'">Ваш Адмін</a><a href="'+V.links.tickets+'">Квитковий сервіс</a><a href="'+V.links.club+'">Клуб</a><a href="'+V.links.transport+'">Міський транспорт</a></div></div></footer>';
  const options=(list,all)=>'<option value="">'+all+'</option>'+list.map(i=>'<option value="'+e(i)+'">'+e(i)+'</option>').join('');
  const filterDistrict=()=>{const selector=el('district');selector.innerHTML=options(V.districts,'Усі райони');if(V.districts.includes(params.get('district')))selector.value=params.get('district');};
  const showCards=(target,items)=>{target.innerHTML=items.length?items.map(card).join(''):'<div class="empty">За вибраними параметрами прикладів немає.</div>';};
  const categoryCards=()=>V.venueTypes.map(t=>'<a class="venue-type" href="'+href('venues/'+t.id)+'"><span>'+e(t.label)+'</span><span aria-hidden="true">→</span></a>').join('');
  const venueCard=v=>'<article class="venue"><a class="venue-img" href="'+venueURL(v)+'" aria-label="'+e(v.name)+'">'+(v.img?'<img src="'+root+'assets/'+e(v.img)+'" alt="'+e(v.name)+'" loading="lazy">':e(v.type))+'</a><div class="venue-body"><p class="meta">'+e(v.type)+'</p><h3><a href="'+venueURL(v)+'">'+e(v.name)+'</a></h3><p>'+e(v.description)+'</p><div class="venue-actions"><a class="text-link" href="'+venueURL(v)+'">Профіль →</a><a class="text-link" href="'+href('afisha',{venue:v.id})+'">Події (демо) →</a></div></div></article>';
  const showVenues=(target,items)=>{target.innerHTML=items.length?items.map(venueCard).join(''):'<div class="empty">У цьому розділі поки немає демонстраційних майданчиків.</div>';};
  if(page==='home'){
    el('venue-types').innerHTML=categoryCards();
    el('districts').innerHTML=V.districts.map(d=>'<a class="district" href="'+href('weekend',{district:d})+'">'+e(d)+'<span>'+weekend.filter(x=>x.district===d).length+' прикл. →</span></a>').join('');
    showCards(el('featured'),weekend.slice(0,3));
  }
  if(page==='afisha'){
    filterDistrict();el('category').innerHTML=options([...new Set(V.events.map(x=>x.type))],'Усі жанри');
    el('period').innerHTML='<option value="">Усі дати</option><option value="today">Сьогодні</option><option value="weekend">Найближчі вихідні</option><option value="sat">'+e(dateLabel(V.dates.sat))+'</option><option value="sun">'+e(dateLabel(V.dates.sun))+'</option>';
    if(params.get('period')==='weekend')el('period').value='weekend';
    let selectedVenue=venue(params.get('venue'))?.id||null, selectedVenueType=venueType(params.get('venueType'))?.id||null;
    if(selectedVenue)el('venue-note').textContent='Майданчик: '+venue(selectedVenue).name;
    else if(selectedVenueType)el('venue-note').textContent='Тип майданчика: '+venueType(selectedVenueType).label;
    const render=()=>{const q=el('search').value.trim().toLocaleLowerCase('uk');const p=el('period').value;
      const items=V.events.filter(x=>(!selectedVenue||x.venue===selectedVenue)&&(!selectedVenueType||venue(x.venue).typeId===selectedVenueType)&&(!q||(x.title+' '+venue(x.venue).name+' '+x.type).toLocaleLowerCase('uk').includes(q))&&(!el('district').value||x.district===el('district').value)&&(!el('category').value||x.type===el('category').value)&&(!el('free').checked||x.free)&&(!p||(p==='weekend'?[V.dates.sat,V.dates.sun].includes(x.date):x.date===V.dates[p]))).sort(sort);
      el('count').textContent='Знайдено прикладів: '+items.length;showCards(el('results'),items);
    };
    ['search','district','category','period','free'].forEach(id=>el(id).addEventListener('input',render));
    el('reset').addEventListener('click',()=>{el('filters').reset();selectedVenue=null;selectedVenueType=null;el('venue-note').textContent='';render()});
    el('filters').addEventListener('submit',ev=>ev.preventDefault());render();
  }
  if(page==='weekend'){
    filterDistrict();
    el('weekend-date').textContent=dateLabel(V.dates.sat,{day:'numeric',month:'long'})+' — '+dateLabel(V.dates.sun,{day:'numeric',month:'long'});
    const render=()=>{const selected=el('district').value;const items=weekend.filter(x=>!selected||x.district===selected);el('groups').innerHTML='';
      const ds=selected?[selected]:V.districts;
      for(const d of ds){const list=items.filter(x=>x.district===d);if(!list.length)continue;const section=document.createElement('section');section.className='group';section.innerHTML='<div class="section-head"><h2>'+e(d)+' район</h2><a class="text-link" href="'+href('routes',{district:d})+'">Скласти маршрут →</a></div><div class="cards">'+list.map(card).join('')+'</div>';el('groups').append(section);}
      if(!items.length)el('groups').innerHTML='<div class="empty">У цьому районі поки немає демонстраційних подій на вихідні.</div>';
    };el('district').addEventListener('change',render);render();
  }
  if(page==='event'){
    const x=V.events.find(x=>x.id===params.get('id'));if(!x){el('detail').innerHTML='<p class="empty">Подію не знайдено. <a class="text-link" href="'+href('afisha')+'">До афіші</a></p>';return;}
    document.title=x.title+' — VA (демо)';
    el('detail').innerHTML='<div class="event-detail">'+media(x)+'<div><p class="eyebrow">'+e(x.type)+' · демонстраційна подія</p><h1>'+e(x.title)+'</h1><p>'+e(x.desc)+'</p><div class="detail-info"><div><strong>Коли</strong> '+e(dateLabel(x.date,{weekday:'long',day:'numeric',month:'long'}))+' · '+e(x.time)+'</div><div><strong>Майданчик</strong> <a class="text-link" href="'+venueURL(venue(x.venue))+'">'+e(venue(x.venue).name)+'</a></div><div><strong>Район</strong> '+e(x.district)+'</div><div><strong>Участь</strong> '+(x.participation?.kind==='open_entry'?'Безоплатно, вільний вхід (приклад)':x.free?'Безоплатна реєстрація (приклад)':'Квитки (приклад)')+'</div></div><div class="notice">Ця картка не є чинним анонсом. Продаж і реєстрацію не підключено.</div><div class="hero-actions">'+actionMarkup(x,'action')+(!x.free?'<a class="action secondary" href="'+V.links.tickets+'">Чинна афіша VA (окремо)</a>':'')+'<a class="action secondary" href="'+href('routes',{district:x.district,date:x.date,event:x.id})+'">Додати в маршрут (демо)</a><a class="action secondary" href="'+V.links.club+'">До Клубу VA</a></div><p class="meta" style="margin-top:16px">Перейдіть до чинного Клубу, щоб знайти розділ «До театру разом».</p></div></div>';
  }
  if(page==='venues'){
    el('venue-types').innerHTML=categoryCards();
    showVenues(el('venue-list'),V.venues);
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
    if(!v){el('venue-detail').innerHTML='<div class="empty">Майданчик не знайдено. <a class="text-link" href="'+href('venues')+'">До каталогу →</a></div>';el('venue-events').innerHTML='<div class="empty">Немає подій.</div>';return;}
    const t=venueType(v.typeId);
    document.title=v.name+' — VA (демо)';
    el('venue-detail').innerHTML='<p class="breadcrumbs"><a href="'+href('venues')+'">Майданчики</a> / <a href="'+href('venues/'+t.id)+'">'+e(t.label)+'</a></p><div class="venue-profile">'+(v.img?'<img class="venue-photo" src="'+root+'assets/'+e(v.img)+'" alt="'+e(v.name)+'">':'')+'<div><p class="eyebrow">'+e(v.type)+'</p><h1>'+e(v.name)+'</h1><p>'+e(v.description)+'</p><p class="meta">Демонстраційний профіль. Чинні адреси, контакти та репертуар додаються після перевірки.</p></div></div>';
    el('venue-afisha').href=href('afisha',{venue:v.id});
    showCards(el('venue-events'),V.events.filter(x=>x.venue===v.id).sort(sort));
  }
  if(page==='routes'){
    filterDistrict();if(!el('district').value)el('district').value=V.districts[0];
    el('day').innerHTML=[V.dates.sat,V.dates.sun,V.dates.next].map(d=>'<option value="'+d+'">'+e(dateLabel(d,{weekday:'long',day:'numeric',month:'long'}))+'</option>').join('');
    if([...el('day').options].some(o=>o.value===params.get('date')))el('day').value=params.get('date');
    let selected=new Set(params.has('event')?[params.get('event')]:[]);
    const time=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};
    const renderRoute=()=>{const items=V.events.filter(x=>selected.has(x.id)&&x.date===el('day').value&&x.district===el('district').value).sort(sort);let overlap=false;for(let i=1;i<items.length;i++)if(time(items[i-1].time)+items[i-1].duration>time(items[i].time))overlap=true;el('route-output').innerHTML=items.length?'<h3>Ваш план дня</h3><ol>'+items.map(x=>'<li class="route-plan-item"><div><strong>'+e(x.time)+'</strong> — <a href="'+eventURL(x)+'">'+e(x.title)+'</a><br><span class="meta">'+e(venue(x.venue).name)+' · '+x.duration+' хв (демо)</span></div><div class="route-plan-action">'+actionMarkup(x)+'</div></li>').join('')+'</ol>'+(overlap?'<p class="notice">Час подій перетинається. Змініть вибір.</p>':'')+'<p class="meta">Час переїзду не враховано. Перед поїздкою перевірте чинний розклад та умови події.</p><a class="action secondary" href="'+V.links.transport+'">Міський транспорт ↗</a>':'<p>Оберіть події, щоб побачити план дня.</p>';};
    const renderList=()=>{const items=V.events.filter(x=>x.date===el('day').value&&x.district===el('district').value).sort(sort);el('route-list').innerHTML=items.length?items.map(x=>'<label class="route-row"><input type="checkbox" autocomplete="off" value="'+e(x.id)+'" '+(selected.has(x.id)?'checked':'')+'><span class="route-meta"><strong>'+e(x.title)+'</strong><span class="meta" style="display:block">'+e(venue(x.venue).name)+'</span></span><strong>'+e(x.time)+'</strong></label>').join(''):'<div class="empty">Немає демонстраційних подій для цієї дати й району.</div>';
      const inputs=Array.from(el('route-list').querySelectorAll('input[type="checkbox"]'));
      inputs.forEach(c=>{c.checked=selected.has(c.value);});
      const sync=()=>{selected=new Set(inputs.filter(c=>c.checked).map(c=>c.value));renderRoute();};
      inputs.forEach(c=>{c.addEventListener('change',sync);c.addEventListener('input',sync);});renderRoute();};
    window.addEventListener('pageshow',()=>{const inputs=Array.from(el('route-list').querySelectorAll('input[type="checkbox"]'));if(inputs.length){inputs.forEach(c=>{c.checked=selected.has(c.value)});renderRoute();}});
    ['district','day'].forEach(id=>el(id).addEventListener('change',()=>{selected=new Set();renderList()}));renderList();
  }
})();
