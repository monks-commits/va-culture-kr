(async () => {
  'use strict';
  const types=window.VA_DIRECTIONS, styles=window.VA_MUSIC_STYLES||[];
  if(!Array.isArray(types))return;
  const page=document.body.dataset.page,root=page==='home'?'./':'../';
  const groups=[
    ['culture','Культурні установи','Вистави, концерти, виставки та відкриті зустрічі.'],
    ['education','Мистецька освіта','Навчання, творчий розвиток та звітні концерти.'],
    ['creative','Творчі учасники','Музиканти, колективи й незалежні творчі діячі.'],
    ['professional','Професійні послуги','Організація подій, інструменти, обладнання та студії.'],
    ['media','Медіа та спільноти','Інформаційні партнери та культурні об’єднання.']
  ];
  const q=new URLSearchParams(location.search),selected=page==='directions'?types.find(t=>t.code===q.get('type')):null;
  const isMusic=t=>t&&['musicians','ensembles'].includes(t.code);
  const activeStyle=isMusic(selected)?styles.find(s=>s.code===q.get('style')):null;
  const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
  const link=(title,href,cls)=>{const a=node('a',title,cls);a.href=href;return a;};
  const styleLinks=(t,includeAll=false)=>{
    const list=node('div',undefined,'music-style-links');
    if(includeAll)list.append(link('Усі стилі',root+'directions/index.html?type='+encodeURIComponent(t.code),'music-style'));
    for(const style of styles){
      const a=link(style.name,root+'directions/index.html?type='+encodeURIComponent(t.code)+'&style='+encodeURIComponent(style.code),'music-style');
      if(activeStyle?.code===style.code&&selected?.code===t.code)a.setAttribute('aria-current','page');list.append(a);
    }
    return list;
  };
  const directory=document.getElementById('direction-directory');
  if(directory){
    for(const [code,title,description] of groups){
      const card=node('article',undefined,'direction-card direction-'+code);
      card.append(node('h3',title),node('p',description,'meta'));
      const list=node('ul',undefined,'direction-links');
      for(const t of types.filter(t=>t.group===code)){
        const li=node('li'),a=link(t.name,root+'directions/index.html?type='+encodeURIComponent(t.code));
        if(selected?.code===t.code)a.setAttribute('aria-current','page');
        a.append(node('span','→','direction-arrow'));li.append(a);if(t.code==='musicians')li.append(styleLinks(t));list.append(li);
      }
      card.append(list);directory.append(card);
    }
  }
  const api=window.VA_PUBLIC;
  const typeNames=o=>o.types.map(code=>types.find(t=>t.code===code)?.name||code);
  const styleNames=o=>o.music_styles.map(code=>styles.find(t=>t.code===code)?.name||code);
  const cardLinkLabels={website:'Сайт',facebook:'Facebook',instagram:'Instagram',telegram:'Telegram',youtube:'YouTube'};
  function fillOrganizationCard(target,data,full=false){
    if(!data)return;
    const d=data.details,fragment=document.createDocumentFragment();
    if(data.image){const img=node('img',undefined,'org-card-public-image');img.src=data.image;img.alt='Фото або логотип учасника';img.loading='lazy';fragment.append(img);}
    if(d.description)fragment.append(node('p',full?d.description:(d.description.length>180?d.description.slice(0,177)+'…':d.description),'org-card-public-description'));
    if(full){const links=node('div',undefined,'org-card-public-links');for(const key of Object.keys(cardLinkLabels)){const url=api.safeURL(d[key]);if(url){const a=link(cardLinkLabels[key],url,'text-link');a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';links.append(a);}}if(links.children.length)fragment.append(links);}
    if(fragment.childNodes.length){target.append(fragment);target.hidden=false;}
  }
  // Bound concurrent image requests and lazy-load only visible catalog cards.
  const cardQueue=[],cardCache=new Map();let cardActive=0;
  function drainCardQueue(){
    while(cardActive<3&&cardQueue.length){
      const {id,target}=cardQueue.shift();if(!target.isConnected)continue;cardActive++;
      let promise=cardCache.get(id);if(!promise){promise=api.organizationCard(id).catch(()=>null);cardCache.set(id,promise);if(cardCache.size>12)cardCache.delete(cardCache.keys().next().value);}
      promise.then(data=>{if(target.isConnected)fillOrganizationCard(target,data);}).finally(()=>{cardActive--;drainCardQueue();});
    }
  }
  const cardObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    for(const e of entries)if(e.isIntersecting){cardObserver.unobserve(e.target);const visual=e.target.querySelector('.org-card-public-list');if(visual)cardQueue.push({id:visual.dataset.cardId,target:visual});}drainCardQueue();
  },{rootMargin:'100px'}):null;
  const orgCard=o=>{
    const card=node('article',undefined,'participant-card'),name=node('h3');
    name.append(link(o.name,root+'participant/index.html?id='+encodeURIComponent(o.id)));
    card.append(name);
    const visual=node('div',undefined,'org-card-public-list');visual.dataset.cardId=o.id;card.prepend(visual);
    if(typeof api.organizationCard==='function'){if(cardObserver)cardObserver.observe(card);else queueMicrotask(()=>{cardQueue.push({id:o.id,target:visual});drainCardQueue();});}
    const labels=[...typeNames(o),...styleNames(o)];
    if(labels.length)card.append(node('p',labels.join(' · '),'meta'));
    card.append(link('Профіль →',root+'participant/index.html?id='+encodeURIComponent(o.id),'text-link'));
    return card;
  };
  const renderOrganizations=async(parent,filters)=>{
    const status=node('p','Завантаження учасників…','meta'),list=node('div',undefined,'participant-grid');
    status.setAttribute('role','status');parent.append(status,list);
    try{
      const records=await api.orgs(filters);
      if(!records.length){status.textContent='У цьому розділі поки немає опублікованих учасників.';return;}
      const search=node('input');search.type='search';search.id='va-culture-participant-search';search.name='va_culture_participant_search';search.setAttribute('autocomplete','off');search.placeholder='Пошук за назвою';search.setAttribute('aria-label','Пошук учасників');
      const render=()=>{
        const query=search.value.trim().toLocaleLowerCase('uk'),items=records.filter(o=>(o.name+' '+typeNames(o).join(' ')+' '+styleNames(o).join(' ')).toLocaleLowerCase('uk').includes(query));
        list.replaceChildren(...items.map(orgCard));status.textContent='Учасників: '+items.length;
        if(!items.length)list.append(node('p','За пошуком нічого не знайдено.','meta'));
      };
      parent.insertBefore(search,status);search.addEventListener('input',render);render();
    }catch(err){status.textContent=api?.errorText(err)||'Не вдалося підключити каталог.';status.className='notice';}
  };
  if(page==='directions'){
    const head=document.getElementById('direction-head'),detail=document.getElementById('direction-detail');
    if(q.has('type')&&!selected){
      detail.append(node('p','Напрям не знайдено. Оберіть напрям у списку нижче.','notice'));detail.hidden=false;return;
    }
    if(selected){
      if(q.has('style')&&!activeStyle){
        detail.append(node('p','Музичний стиль не знайдено. Оберіть стиль зі списку.','notice'));detail.hidden=false;return;
      }
      const group=groups.find(g=>g[0]===selected.group);
      document.title=selected.name+(activeStyle?' · '+activeStyle.name:'')+' — VA';
      head.replaceChildren(link('Усі напрями',root+'directions/index.html','text-link'),node('h1',activeStyle?activeStyle.name:selected.name),node('p',(activeStyle?selected.name+' · ':'')+group[1]+' · Кривий Ріг'));
      if(isMusic(selected))head.append(styleLinks(selected,true));
    }
    const panel=node('article',undefined,'workspace-panel');
    panel.append(node('h2',selected?'Учасники напряму':'Публічний каталог учасників'));
    detail.append(panel);detail.hidden=false;
    await renderOrganizations(panel,{type:selected?.code||null,style:activeStyle?.code||null});
  }
  if(page==='participant'){
    const target=document.getElementById('participant-detail'),content=document.getElementById('participant-content'),id=q.get('id');
    const back=link('← Усі учасники',root+'directions/index.html','text-link');
    if(!api?.uuid(id)){target.replaceChildren(back,node('p','Учасника не знайдено.','notice'));return;}
    try{
      const rs=await api.orgs({id}),o=rs.find(x=>x.id===id);
      if(!o){target.replaceChildren(back,node('p','Учасника не знайдено або профіль приховано.','notice'));return;}
      target.replaceChildren(back,node('h1',o.name),node('p',typeNames(o).join(' · '),'meta'));
      if(o.music_styles.length)target.append(node('p',styleNames(o).join(' · '),'meta'));
      document.title=o.name+' — VA';
      const visual=node('div',undefined,'org-card-public-detail');visual.hidden=true;target.append(visual);
      if(typeof api.organizationCard==='function')api.organizationCard(id).then(data=>{if(visual.isConnected)fillOrganizationCard(visual,data,true);}).catch(()=>{});
      const [vs,es]=await Promise.all([api.venues({org:id}),api.events({org:id})]);
      const vSection=node('section',undefined,'section'),eSection=node('section',undefined,'section');
      vSection.append(node('h2','Майданчики'));eSection.append(node('h2','Найближчі події'));
      const vList=node('div',undefined,'participant-grid'),eList=node('div',undefined,'participant-grid');
      for(const v of vs){
        const a=node('article',undefined,'participant-card'),h=node('h3');h.append(link(v.name,root+'venue/index.html?id='+encodeURIComponent(v.id)));
        a.append(h,node('p',[v.type,v.district,v.address].filter(Boolean).join(' · '),'meta'));vList.append(a);window.VAVenue?.mount(v,a,'tile');
      }
      if(es.mirrorUnavailable)eSection.append(node('p','Квиткова афіша VA тимчасово недоступна.','notice'));
      for(const x of es){
        const a=node('article',undefined,'participant-card'),h=node('h3');h.append(link(x.title,root+'event/index.html?id='+encodeURIComponent(x.id)));
        a.append(h,node('p',new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}).format(new Date(x.startsAt))+' · '+x.venueName,'meta'));if(x.source==='va_ticket_storefront'&&api.safeURL(x.participation.url)){
          const buy=link('Купити квитки',x.participation.url,'text-link');
          buy.setAttribute('data-va-ticket-session',x.sourceSessionId);buy.setAttribute('data-va-ticket-start',x.startsAt);
          buy.setAttribute('data-va-ticket-poster',x.posterUrl||'');buy.setAttribute('data-va-ticket-title',x.title);a.append(buy);
        }eList.append(a);
      }
      vSection.append(vs.length?vList:node('p','Опублікованих майданчиків поки немає.','meta'));
      eSection.append(es.length?eList:node('p','Найближчих опублікованих подій поки немає.','meta'));
      content.append(vSection,eSection);
    }catch(err){target.replaceChildren(back,node('p',api?.errorText(err)||'Не вдалося завантажити профіль.','notice'));content.replaceChildren();}
  }
})();
