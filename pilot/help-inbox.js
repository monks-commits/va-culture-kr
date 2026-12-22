(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const states={new:'Нове',processing:'Відповідь надсилається',answered:'Прийнято поштовим сервісом',problem:'Потребує перевірки',closed:'Закрито'};
 const messages={queued:'У черзі',sending:'Надсилається',accepted:'Прийнято поштовим сервісом',failed:'Повторна спроба запланована',needs_review:'Потребує перевірки'};
 const pages={home:'Головна',afisha:'Афіша',directions:'Учасники',participant:'Профіль учасника',weekend:'Вихідні на районі',routes:'Маршрут',venues:'Майданчики',venue:'Профіль майданчика','venue-type':'Майданчики',event:'Подія',announcements:'Оголошення','participant-entry':'Вхід учасника',apply:'Анкета'};
 const date=x=>{try{return new Intl.DateTimeFormat('uk-UA',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date(x));}catch{return '—';}};
 function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
 function mount({rpc,context}){
  const nav=$('nav-help-inbox'),badge=$('help-inbox-badge'),modal=$('help-inbox-modal'),items=$('help-inbox-items'),status=$('help-inbox-status'),filter=$('help-inbox-filter'),refresh=$('help-inbox-refresh'),prev=$('help-inbox-prev'),next=$('help-inbox-next'),counter=$('help-inbox-counts'),page=$('help-inbox-page');
  let seq=0,pollTimer=null,offset=0,total=0,busy=false,drafts=new Map();
  const admin=()=>context()?.admin===true;
  const same=(ctx,mine)=>admin()&&context()?.generation===ctx.generation&&seq===mine;
  function updateBadge(data){const n=Number(data.new_count)||0,p=Number(data.problem_count)||0;badge.textContent=p?String(n)+' · !'+p:String(n);badge.hidden=!n&&!p;counter.textContent='Нові: '+n+' · Потребують перевірки: '+p;}
  async function poll(){
   if(!admin()||modal.open||document.visibilityState==='hidden')return;
   const ctx=context(),mine=seq;
   try{const d=await rpc('admin_help_list',{p_filter:'new',p_offset:0});if(same(ctx,mine)&&!modal.open&&d&&Array.isArray(d.items))updateBadge(d);}catch{}
  }
  function sync(){nav.hidden=!admin();clearInterval(pollTimer);pollTimer=null;if(admin()){poll();pollTimer=setInterval(poll,60000);}}
  function reset(){seq++;clearInterval(pollTimer);pollTimer=null;offset=total=0;busy=false;drafts.clear();items.replaceChildren();counter.textContent='';page.textContent='';status.textContent='';badge.hidden=true;nav.hidden=true;refresh.disabled=false;filter.disabled=false;prev.disabled=next.disabled=true;if(modal.open)modal.close();}
  function toggleBusy(v){busy=v;refresh.disabled=v;filter.disabled=v;prev.disabled=v||offset===0;next.disabled=v||offset+25>=total;for(const b of items.querySelectorAll('button,textarea'))b.disabled=v;}
  function button(text,fn,cls='action secondary'){const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;}
  function validEmail(v){return typeof v==='string'&&v.length<=254&&/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(v);}
  function render(data){
   items.replaceChildren();total=Number(data.total)||0;
   page.textContent=total?String(offset+1)+'–'+Math.min(offset+25,total)+' із '+total:'0 звернень';
   if(!data.items.length){items.append(el('p','За цим фільтром звернень немає.','meta'));return;}
   for(const r of data.items){
    const wrap=el('article',undefined,'help-inbox-card');
    const head=el('div',undefined,'help-inbox-card-head');head.append(el('strong',validEmail(r.email)?r.email:'Адреса недоступна'),el('span',states[r.state]||'Невідомий стан','help-inbox-state '+r.state));
    wrap.append(head,el('p',date(r.created_at)+' · '+(pages[r.page]||'Простір'),'meta'),el('p',String(r.question||''),'help-inbox-question'),el('p','Сповіщення: '+(messages[r.notification_status]||'—'),'meta'));
    if(r.answer){
      wrap.append(el('h3','Ваша відповідь'),el('p',r.answer,'help-inbox-question'),el('p','Email: '+(messages[r.reply_status]||'—')+(r.reply_accepted_at?' · '+date(r.reply_accepted_at):''),'meta'));
    }
    if(r.state==='new'){
      const form=el('form',undefined,'help-inbox-answer'),id='help-reply-'+r.id;
      const label=el('label','Відповідь відвідувачу');label.htmlFor=id;
      const ta=el('textarea');ta.id=id;ta.rows=4;ta.maxLength=4000;ta.minLength=2;ta.required=true;ta.placeholder='Напишіть відповідь українською…';ta.value=drafts.get(r.id)||'';
      ta.addEventListener('input',()=>drafts.set(r.id,ta.value));
      const actions=el('div',undefined,'help-inbox-actions'),send=el('button','Надіслати відповідь','action');send.type='submit';
      actions.append(send,button('Закрити без відповіді',()=>closeRequest(r)));
      form.append(label,ta,actions);
      form.addEventListener('submit',ev=>{ev.preventDefault();const answer=ta.value.trim();if(answer.length<2){status.textContent='Введіть текст відповіді.';return;}if(!validEmail(r.email)){status.textContent='Невірна адреса відвідувача.';return;}if(!confirm('Поставити відповідь у чергу надсилання на '+r.email+'?'))return;action('admin_help_reply',{p_id:r.id,p_answer:answer},r.id);});
      wrap.append(form);
    }else if(r.state==='problem'){
      wrap.append(el('p','Автоматичні спроби завершено. Перевірте поштовий сервіс перед повторним ручним надсиланням.','meta'));
      if(validEmail(r.email)){
        const mail=el('a','Відкрити email (ручний спосіб)','action secondary');mail.href='mailto:'+r.email+'?subject='+encodeURIComponent('Відповідь на звернення — Культурний простір')+'&body='+encodeURIComponent(r.answer||'');wrap.append(mail);
      }
      wrap.append(button('Закрити звернення',()=>closeRequest(r)));
    }else if(r.state==='answered'){wrap.append(button('Закрити звернення',()=>closeRequest(r)));}
    items.append(wrap);
   }
  }
  function closeRequest(r){if(!confirm('Закрити звернення від '+r.email+'?'))return;action('admin_help_close',{p_id:r.id},r.id);}
  async function load(note=''){
    if(!admin()||!modal.open||busy)return;
    const ctx=context(),mine=++seq;toggleBusy(true);status.textContent='Завантажуємо звернення…';items.replaceChildren();
    try{
      const d=await rpc('admin_help_list',{p_filter:filter.value,p_offset:offset});
      if(!same(ctx,mine)||!modal.open)return;
      if(!d||!Array.isArray(d.items))throw Error('BAD_RESPONSE');
      if(offset>0&&d.total<=offset){offset=Math.max(0,Math.floor(Math.max(0,d.total-1)/25)*25);toggleBusy(false);return load(note);}
      updateBadge(d);render(d);status.textContent=note;
    }catch{if(same(ctx,mine)&&modal.open)status.textContent='Не вдалося отримати звернення. Перевірте доступ, міграцію 023 та інтернет.';}
    finally{if(same(ctx,mine))toggleBusy(false);}
  }
  async function action(name,args,id){
    if(!admin()||!modal.open||busy)return;
    const ctx=context(),mine=++seq;toggleBusy(true);status.textContent='Зберігаємо…';
    try{
      const d=await rpc(name,args);if(!same(ctx,mine)||!modal.open)return;
      if(!d||!['queued','accepted','sending','failed','needs_review','closed'].includes(d.status))throw Error('BAD_RESPONSE');
      drafts.delete(id);offset=0;toggleBusy(false);
      if(name==='admin_help_reply')filter.value=d.status==='accepted'?'answered':d.status==='needs_review'?'problem':'processing';
      return load(name==='admin_help_reply'?'Відповідь збережено. Стан відправлення показано нижче.':'Звернення закрито.');
    }catch{if(same(ctx,mine)&&modal.open)status.textContent='Не вдалося підтвердити дію. Оновіть список, перш ніж повторювати надсилання.';}
    finally{if(same(ctx,mine))toggleBusy(false);}
  }
  nav.addEventListener('click',()=>{if(!admin())return;offset=0;filter.value='new';modal.showModal();load();});
  $('help-inbox-close').addEventListener('click',()=>{if(!busy)modal.close();});
  modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  modal.addEventListener('close',()=>{seq++;busy=false;items.replaceChildren();status.textContent='';counter.textContent='';page.textContent='';refresh.disabled=false;filter.disabled=false;poll();});
  refresh.addEventListener('click',()=>load());filter.addEventListener('change',()=>{offset=0;load();});prev.addEventListener('click',()=>{offset=Math.max(0,offset-25);load();});next.addEventListener('click',()=>{offset+=25;load();});
  return {sync,reset};
 }
 window.VA_HELP_INBOX=Object.freeze({mount});
})();
