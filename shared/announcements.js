(() => {
  'use strict';
  const $=id=>document.getElementById(id), {categories,date,url}=window.VA_ANNOUNCEMENTS;
  const make=(tag,value,cls)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(cls)el.className=cls;return el;};
  for(const [key,label] of Object.entries(categories)) {const o=make('option',label);o.value=key;$('va-board-category').append(o);}
  let offset=0,seq=0,filters={p_category:null,p_query:''};
  const pageSize=24;
  function show(row){
    const card=make('article',undefined,'announcement-card');
    card.append(make('p',categories[row.category],'announcement-category'),make('h2',row.title),make('p',row.organization_name+' · до '+date(row.expires_at),'meta'),make('p',row.body,'va-board-text'));
    const contact=make('div',undefined,'announcement-contact');contact.append(make('strong','Контакт автора'),make('p',row.public_contact));
    const link=url(row.public_url);if(link){const a=make('a','Сайт / сторінка автора');a.href=link;a.target='_blank';a.rel='noopener noreferrer';contact.append(a);}
    card.append(contact);return card;
  }
  async function load(){
    const s=++seq;$('va-board-list').replaceChildren();$('va-board-pages').hidden=true;$('va-board-status').textContent='Завантаження оголошень…';
    try{
      const rows=await window.VA_PUBLIC.announcements({...filters,p_limit:pageSize+1,p_offset:offset});
      if(s!==seq)return;
      const valid=rows.filter(r=>r&&typeof r.title==='string'&&typeof r.body==='string'&&typeof r.public_contact==='string'&&typeof r.organization_name==='string'&&Object.hasOwn(categories,r.category)&&Date.parse(r.expires_at)>Date.now());
      const visible=valid.slice(0,pageSize);$('va-board-list').replaceChildren(...visible.map(show));
      $('va-board-status').textContent=visible.length?(offset===0?'Показано оголошень: '+visible.length:'Оголошення '+(offset+1)+'–'+(offset+visible.length)):'За вибраними параметрами актуальних оголошень немає.';
      $('va-board-prev').disabled=offset===0;$('va-board-next').disabled=rows.length<=pageSize;
      $('va-board-pages').hidden=offset===0&&rows.length<=pageSize;
    }catch(e){if(s===seq)$('va-board-status').textContent='Не вдалося завантажити оголошення. Спробуйте ще раз.';}
  }
  function search(){offset=0;filters={p_category:$('va-board-category').value||null,p_query:$('va-board-search').value.trim()};load();}
  $('va-board-filter').addEventListener('submit',e=>{e.preventDefault();search();});
  $('va-board-category').addEventListener('change',search);
  $('va-board-reset').addEventListener('click',()=>{$('va-board-filter').reset();search();});
  $('va-board-prev').addEventListener('click',()=>{if(offset>=pageSize){offset-=pageSize;load();}});
  $('va-board-next').addEventListener('click',()=>{offset+=pageSize;load();});
  load();
})();
