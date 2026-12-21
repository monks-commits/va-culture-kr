(() => {
  'use strict';
  const {categories,statuses,date,url}=window.VA_ANNOUNCEMENTS;
  const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
  const button=(text,fn,cls='action secondary')=>{const b=make('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;};
  const option=(value,text)=>{const o=make('option',text);o.value=value;return o;};
  const field=(label,control)=>{const wrap=make('label',undefined,'va-board-field');wrap.append(make('span',label),control);return wrap;};
  const input=(max,min=0,kind='text')=>{const e=make('input');e.type=kind;e.maxLength=max;e.minLength=min;e.required=min>0;return e;};
  const area=(max,min,rows)=>{const e=make('textarea');e.maxLength=max;e.minLength=min;e.required=true;e.rows=rows;return e;};
  const messages={VA_AD_ACCESS:'Доступ відхилено. Перевірте роль та стан організації.',VA_AD_INVALID:'Перевірте поля оголошення та підтвердження контактів.',VA_AD_STALE:'Оголошення змінилося. Оновіть список і повторіть рішення.',VA_AD_ORG_INACTIVE:'Організація неактивна.',VA_AD_LIMIT:'Досягнуто ліміт 20 активних оголошень та заявок на модерації.'};
  function mount({rpc,context}){
    const nav=document.getElementById('nav-announcements');
    const dialog=make('dialog',undefined,'cabinet-modal va-board-dialog');
    dialog.id='dialog-announcements';dialog.setAttribute('aria-labelledby','va-board-cabinet-title');
    const head=make('header',undefined,'modal-head'),heading=make('h2','Оголошення','modal-title');heading.id='va-board-cabinet-title';heading.tabIndex=-1;
    const close=button('Закрити ×',closePanel,'action secondary modal-close');head.append(heading,close);
    const body=make('div',undefined,'modal-body va-board-body'),toolbar=make('div',undefined,'va-board-toolbar');
    const create=button('+ Подати оголошення',()=>edit(null),'action');
    const filter=make('select');filter.setAttribute('aria-label','Стан оголошення');
    for(const [v,t] of [['','Усі оголошення'],...Object.entries(statuses)])filter.append(option(v,t));
    const refresh=button('Оновити',()=>load());
    toolbar.append(create,filter,refresh);
    const message=make('p',undefined,'operation-status');message.setAttribute('role','status');message.setAttribute('aria-live','polite');
    const form=make('form',undefined,'va-board-form');form.hidden=true;form.autocomplete='off';
    const formTitle=make('h3','Нове оголошення');
    const category=make('select');category.required=true;category.append(option('','Оберіть рубрику'));
    for(const [v,t] of Object.entries(categories))category.append(option(v,t));
    const title=input(120,3);title.placeholder='Наприклад, шукаємо гітариста';
    const description=area(2500,10,6),contact=input(300,3),link=input(500,0,'url');
    contact.placeholder='Телефон, email або контакт у соцмережі';link.placeholder='https://… (необов’язково)';
    const consent=make('input');consent.type='checkbox';consent.required=true;
    const consentLabel=make('label',undefined,'va-board-consent');consentLabel.append(consent,make('span','Підтверджую, що оголошення тематичне і вказані контакти можна публікувати.'));
    const submit=make('button','Надіслати на модерацію','action');submit.type='submit';
    const cancel=button('Скасувати',()=>{if(!mutating){closeForm();load();}});
    const formActions=make('div',undefined,'hero-actions');formActions.append(submit,cancel);
    form.append(formTitle,field('Рубрика',category),field('Заголовок',title),field('Текст оголошення',description),field('Контакт для публікації',contact),field('Сайт або сторінка (необов’язково)',link),consentLabel,formActions);
    const items=make('div',undefined,'va-board-list'),pager=make('div',undefined,'hero-actions');
    const prev=button('← Попередні',()=>{if(!mutating&&offset>=30){offset-=30;load();}});
    const next=button('Наступні →',()=>{if(!mutating){offset+=30;load();}});pager.append(prev,next);pager.hidden=true;
    body.append(toolbar,message,form,items,pager);dialog.append(head,body);document.getElementById('session-panel').append(dialog);
    let offset=0,sequence=0,mutating=false,editing=null,draftId=null;
    const good=c=>c&&(c.admin||c.org);
    const current=(c,s)=>dialog.open&&sequence===s&&context()?.generation===c.generation;
    const say=s=>{message.textContent=s||'';};
    const err=e=>messages[e.adCode]||(e.message==='EXPIRED'?'Сеанс завершився. Увійдіть повторно.':'Не отримано підтвердження сервера. Оновіть список перед повторною дією.');
    function closeForm(){form.hidden=true;form.reset();editing=null;draftId=null;toolbar.hidden=false;items.hidden=false;pager.hidden=false;}
    function reset(){sequence++;mutating=false;nav.hidden=true;if(dialog.open)dialog.close();closeForm();items.replaceChildren();pager.hidden=true;say('');offset=0;for(const b of [close,submit,create,refresh,filter])b.disabled=false;}
    function sync(){
      const c=context();nav.hidden=!good(c);
      if(c?.admin){
        nav.textContent='Оголошення';
        rpc('announcement_list',{p_city:c.city,p_org:null,p_status:'pending',p_limit:1,p_offset:0}).then(data=>{
          if(context()?.generation===c.generation&&context()?.admin&&!nav.hidden)nav.textContent='Оголошення'+(Number(data?.total)>0?' ('+Number(data.total)+')':'');
        }).catch(()=>{});
      }
    }
    function closePanel(){if(!mutating){sequence++;dialog.close();closeForm();items.replaceChildren();say('');}}
    dialog.addEventListener('cancel',e=>{e.preventDefault();closePanel();});
    function open(){const c=context();if(!good(c)||dialog.open)return;offset=0;editing=null;closeForm();heading.textContent=c.admin?'Дошка оголошень · модерація':'Мої оголошення';create.hidden=!c.writable;filter.value=c.admin?'pending':'';dialog.showModal();heading.focus();load();}
    function edit(row){const c=context();if(!c?.writable||mutating)return;sequence++;editing=row;draftId=row?null:crypto.randomUUID();toolbar.hidden=true;form.hidden=false;items.hidden=true;pager.hidden=true;say(row?.status==='published'?'Після зміни оголошення буде приховано до повторної модерації.':'');form.reset();
      formTitle.textContent=row?'Редагування / продовження':'Нове оголошення';
      if(row){category.value=row.category;title.value=row.title;description.value=row.body;contact.value=row.public_contact;link.value=row.public_url||'';}
      category.focus();
    }
    function card(row,c){
      const card=make('article',undefined,'va-board-card');
      card.append(make('h3',row.title),make('p',[categories[row.category],statuses[row.status],c.admin?row.organization_name:''].filter(Boolean).join(' · '),'meta'),make('p',row.body,'va-board-text'));
      card.append(make('p','Контакт: '+row.public_contact,'va-board-text'));
      const validLink=url(row.public_url);if(validLink){const a=make('a','Посилання автора');a.href=validLink;a.target='_blank';a.rel='noopener noreferrer';card.append(a);}
      if(row.expires_at)card.append(make('p','Діє до '+date(row.expires_at),'meta'));
      if(row.moderation_note)card.append(make('p',row.moderation_note,'meta'));
      if(c.admin&&row.organization_status!=='active')card.append(make('p','Організація неактивна.','meta'));
      const actions=make('div',undefined,'hero-actions');
      if(c.admin){
        if(row.status==='pending'){
          const approve=button('Опублікувати',()=>decide(row,'publish'),'action');approve.disabled=row.organization_status!=='active';
          actions.append(approve,button('Відхилити',()=>decide(row,'reject')));
        }
        if(row.raw_status==='published')actions.append(button('Зняти з публікації',()=>decide(row,'withdraw')));
      }else if(c.writable){
        actions.append(button(row.status==='expired'||row.status==='withdrawn'?'Продовжити / подати знову':'Редагувати',()=>edit(row)));
        if(['pending','published','rejected'].includes(row.raw_status))actions.append(button('Зняти',()=>withdraw(row)));
      }
      card.append(actions);return card;
    }
    async function load(success=''){
      const c=context();if(!dialog.open||!good(c)||mutating)return;
      closeForm();const s=++sequence;items.replaceChildren();pager.hidden=true;say('Завантаження…');
      try{
        const data=await rpc('announcement_list',{p_city:c.city,p_org:c.admin?null:c.org,p_status:filter.value,p_limit:30,p_offset:offset});
        if(!current(c,s))return;
        if(!data||!Array.isArray(data.items)||!Number.isFinite(Number(data.total)))throw Error('BAD_RESPONSE');
        if(offset>0&&data.items.length===0){offset=Math.max(0,offset-30);return load(success);}
        items.replaceChildren(...data.items.map(r=>card(r,c)));
        prev.disabled=offset===0;next.disabled=offset+30>=Number(data.total);pager.hidden=prev.disabled&&next.disabled;
        say(success||(data.items.length?'Оголошень: '+data.total:(c.admin?'У цьому стані оголошень немає.':'Тут з’являться ваші оголошення.')));
      }catch(e){if(current(c,s))say(err(e));}
    }
    async function action(name,args,done){
      const c=context();if(!good(c)||!dialog.open||mutating)return;
      const s=++sequence;mutating=true;close.disabled=true;submit.disabled=true;create.disabled=true;refresh.disabled=true;filter.disabled=true;say('Збереження…');
      try{
        await rpc(name,args);if(!current(c,s))return;
        mutating=false;close.disabled=false;submit.disabled=false;create.disabled=false;refresh.disabled=false;filter.disabled=false;closeForm();if(name==='announcement_submit'){filter.value='';offset=0;}await load(done);sync();
      }catch(e){if(current(c,s))say(err(e));}
      finally{if(context()?.generation===c.generation){mutating=false;close.disabled=false;submit.disabled=false;create.disabled=false;refresh.disabled=false;filter.disabled=false;}}
    }
    function decide(row,decision){const c=context();if(!c?.admin)return;action('announcement_moderate',{p_city:c.city,p_id:row.id,p_version:row.version,p_action:decision,p_note:''},decision==='publish'?'Оголошення опубліковано на 30 днів.':decision==='reject'?'Оголошення відхилено.':'Оголошення знято з публікації.');}
    function withdraw(row){const c=context();if(!c?.writable)return;action('announcement_withdraw',{p_city:c.city,p_org:c.org,p_id:row.id,p_version:row.version},'Оголошення знято.');}
    form.addEventListener('submit',e=>{
      e.preventDefault();const c=context();if(!c?.writable||mutating||!form.reportValidity())return;
      if(link.value.trim()&&!url(link.value.trim())){say('Вкажіть коректне HTTPS-посилання.');return;}
      action('announcement_submit',{p_city:c.city,p_org:c.org,p_id:editing?.id||draftId,p_version:editing?.version||null,p_category:category.value,p_title:title.value.trim(),p_body:description.value.trim(),p_contact:contact.value.trim(),p_url:link.value.trim()||null,p_consent:consent.checked},'Оголошення надіслано на модерацію.');
    });
    filter.addEventListener('change',()=>{if(!mutating){offset=0;load();}});
    nav.addEventListener('click',open);return {sync,reset,open};
  }
  window.VA_AD_CABINET=Object.freeze({mount});
})();
