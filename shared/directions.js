(() => {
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
  const venueMap={theatres:'theatres','culture-houses':'culture-houses',libraries:'libraries',museums:'museums',galleries:'galleries','concert-venues':'concert-venues','cultural-centers':'creative-spaces','art-schools':'art-schools'};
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
  if(page==='directions'&&q.has('type')){
    const head=document.getElementById('direction-head'),detail=document.getElementById('direction-detail');
    if(!selected){
      detail.append(node('p','Напрям не знайдено. Оберіть напрям у списку нижче.','notice'));detail.hidden=false;return;
    }
    const group=groups.find(g=>g[0]===selected.group);
    document.title=selected.name+(activeStyle?' · '+activeStyle.name:'')+' — VA';
    head.replaceChildren(link('Усі напрями',root+'directions/index.html','text-link'),node('h1',activeStyle?activeStyle.name:selected.name),node('p',(activeStyle?selected.name+' · ':'')+group[1]+' · Кривий Ріг'));
    if(isMusic(selected))head.append(styleLinks(selected,true));
    const panel=node('article',undefined,'workspace-panel');
    panel.append(node('h2','Учасники напряму'),node('p','Публічний каталог цього напряму ще не підключено. Тут з’являтимуться підтверджені профілі та актуальні пропозиції учасників.','meta'));
    const actions=node('div',undefined,'hero-actions');
    if(Object.prototype.hasOwnProperty.call(venueMap,selected.code))actions.append(link('Демонстрація майданчиків',root+'venues/'+venueMap[selected.code]+'/index.html','action secondary'));
    actions.append(link('Умови співпраці',root+'partner/index.html','action secondary'));
    panel.append(actions);detail.append(panel);detail.hidden=false;
  }
})();
