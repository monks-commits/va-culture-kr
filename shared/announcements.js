(() => {
  'use strict';
  const $=id=>document.getElementById(id), {categories,date,url}=window.VA_ANNOUNCEMENTS;
  const make=(tag,value,cls)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(cls)el.className=cls;return el;};
  for(const [key,label] of Object.entries(categories)) {const o=make('option',label);o.value=key;$('ad-category').append(o);}
  let offset=0,seq=0,filters={p_category:null,p_query:''};
  const pageSize=24;
  function show(row){
    const card=make('article',undefined,'announcement-card');
    card.append(make('p',categories[row.category],'announcement-category'),make('h2',row.title),make('p',row.organization_name+' · до '+date(row.expires_at),'meta'),make('p',row.body,'ad-body'));
    const contact=make('div',undefined,'announcement-contact');contact.append(make('strong','Контакт автора'),make('p',row.public_contact));
    const link=url(row.public_url);if(link){const a=make('a','Сайт / сторінка автора');a.href=link;a.target='_blank';a.rel='noopener noreferrer';contact.append(a);}
    card.append(contact);return card;
  }
  async function load(){
    const s=++seq;$('ad-list').replaceChildren();$('ad-pages').hidden=true;$('ad-status').textContent='Завантаження оголошень…';
    try{
      const rows=await window.VA_PUBLIC.announcements({...filters,p_limit:pageSize+1,p_offset:offset});
      if(s!==seq)return;
      const valid=rows.filter(r=>r&&typeof r.title==='string'&&typeof r.body==='string'&&typeof r.public_contact==='string'&&typeof r.organization_name==='string'&&Object.hasOwn(categories,r.category)&&Date.parse(r.expires_at)>Date.now());
      const visible=valid.slice(0,pageSize);$('ad-list').replaceChildren(...visible.map(show));
      $('ad-status').textContent=visible.length?(offset===0?'Показано оголошень: '+visible.length:'Оголошення '+(offset+1)+'–'+(offset+visible.length)):'За вибраними параметрами актуальних оголошень немає.';
      $('ad-prev').disabled=offset===0;$('ad-next').disabled=rows.length<=pageSize;
      $('ad-pages').hidden=offset===0&&rows.length<=pageSize;
    }catch(e){if(s===seq)$('ad-status').textContent='Не вдалося завантажити оголошення. Спробуйте ще раз.';}
  }
  function search(){offset=0;filters={p_category:$('ad-category').value||null,p_query:$('ad-search').value.trim()};load();}
  $('ad-filter').addEventListener('submit',e=>{e.preventDefault();search();});
  $('ad-category').addEventListener('change',search);
  $('ad-reset').addEventListener('click',()=>{$('ad-filter').reset();search();});
  $('ad-prev').addEventListener('click',()=>{if(offset>=pageSize){offset-=pageSize;load();}});
  $('ad-next').addEventListener('click',()=>{offset+=pageSize;load();});
  load();
})();
