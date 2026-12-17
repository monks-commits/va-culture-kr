(() => {
  'use strict';
  // This intentionally uses no network, persistence, credentials or production records.
  const V=window.VA, $=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const modes={va_ticket:'Купити квитки',external:'Перейти до квитків / реєстрації',va_registration:'Зареєструватися',open_entry:'Вільний вхід'};
  const genres=['Театр','Музика','Виставки','Зустрічі','Майстер-класи','Екскурсії','Література','Кіно','Танці','Інше'];
  const options=(xs,placeholder)=>'<option value="">'+esc(placeholder)+'</option>'+xs.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.label)+'</option>').join('');
  $('event-venue').innerHTML=options(V.venues.map(v=>({value:v.id,label:v.name})), 'Оберіть майданчик');
  $('event-district').innerHTML=options(V.districts.map(x=>({value:x,label:x})), 'Оберіть район');
  $('event-genre').innerHTML=options(genres.map(x=>({value:x,label:x})), 'Оберіть жанр');
  let state='draft',snapshot=null,reviewNote='',posterURL=null,examplePoster=false,counter=0,role='organizer';
  const datestr=d=>d?new Intl.DateTimeFormat('uk-UA',{day:'numeric',month:'long',year:'numeric'}).format(new Date(d+'T12:00:00')):'Дата не вказана';
  const venueName=id=>V.venues.find(v=>v.id===id)?.name||'Майданчик не обрано';
  const form=$('event-form');
  function addSession({date=V.dates.sat,time='12:00',duration='60'}={}){
    if($('session-list').children.length>=12){$('form-message').textContent='У демонстрації можна створити до 12 сеансів.';return}
    const n=++counter,node=document.createElement('div');
    node.className='session-entry';
    node.innerHTML='<div class="field"><label for="date-'+n+'">Дата</label><input id="date-'+n+'" class="s-date" type="date" required min="'+esc(V.dates.today)+'" value="'+esc(date)+'"></div><div class="field"><label for="time-'+n+'">Час</label><input id="time-'+n+'" class="s-time" type="time" required value="'+esc(time)+'"></div><div class="field"><label for="duration-'+n+'">Тривалість (хв)</label><input id="duration-'+n+'" class="s-duration" type="number" min="1" max="720" step="1" required value="'+esc(duration)+'"></div><button type="button" class="link-button" aria-label="Видалити сеанс">Видалити</button>';
    node.querySelector('button').addEventListener('click',()=>{if($('session-list').children.length>1){node.remove();syncRemovers();preview()}});
    $('session-list').append(node);syncRemovers();
  }
  function syncRemovers(){const rows=[...$('session-list').children];rows.forEach(r=>{r.querySelector('button').disabled=rows.length===1});}
  function collect(){
    return {title:$('event-title').value.trim(),venue:$('event-venue').value,district:$('event-district').value,genre:$('event-genre').value,mode:$('event-mode').value,description:$('event-description').value.trim(),poster:posterURL||(examplePoster?'../assets/svitla-rizdva.webp':null),external:$('external-url').value.trim(),support:$('event-support').value,sessions:[...$('session-list').children].map(row=>({date:row.querySelector('.s-date').value,time:row.querySelector('.s-time').value,duration:Number(row.querySelector('.s-duration').value)})).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))};
  }
  function card(x){
    const sessions=x.sessions.filter(s=>s.date&&s.time);
    return '<article class="event-card"><div class="event-media '+(!x.poster?'sage':'')+'">'+(x.poster?'<img src="'+esc(x.poster)+'" alt="Передперегляд афіші">':'<span class="media-title">'+esc(x.title||'Ваша подія')+'</span>')+'</div><div class="event-body"><p class="date-line">'+(sessions.length?esc(datestr(sessions[0].date))+' · '+esc(sessions[0].time):'Дата і час')+'</p><h3>'+esc(x.title||'Назва події')+'</h3><p class="meta">'+esc(venueName(x.venue))+'</p><p class="meta">'+esc(x.district||'Район')+' · '+esc(x.genre||'Жанр')+'</p><p class="preview-description">'+esc(x.description||'Опис події з’явиться тут.')+'</p><div class="preview-times">'+sessions.map(s=>esc(datestr(s.date))+' · '+esc(s.time)+' · '+esc(s.duration)+' хв').join('<br>')+'</div><div class="preview-action"><span class="pill '+(x.mode==='open_entry'||x.mode==='va_registration'?'free':'')+'">'+esc(modes[x.mode]||'Умови участі')+' (демо)</span></div></div></article>';
  }
  function preview(){if(state==='draft'||state==='returned')$('event-preview').innerHTML=card(collect());else if(snapshot)$('event-preview').innerHTML=card(snapshot)}
  function modeChange(){const isExternal=$('event-mode').value==='external';$('external-field').hidden=!isExternal;$('external-url').disabled=!isExternal;$('external-url').required=false;preview()}
  function clearPoster(){if(posterURL)URL.revokeObjectURL(posterURL);posterURL=null;examplePoster=false;$('event-poster').value='';$('remove-poster').classList.add('hidden');$('poster-note').textContent='Необов’язково. Перегляд лише на цьому пристрої.';}
  $('event-poster').addEventListener('change',()=>{
    const file=$('event-poster').files?.[0];if(posterURL)URL.revokeObjectURL(posterURL);posterURL=null;examplePoster=false;
    if(file&&['image/png','image/jpeg','image/webp'].includes(file.type)&&file.size<=5*1024*1024){posterURL=URL.createObjectURL(file);$('poster-note').textContent='Локальний передперегляд. Файл не завантажено.';$('remove-poster').classList.remove('hidden')}
    else{clearPoster();if(file)$('poster-note').textContent='Оберіть PNG, JPG або WEBP до 5 МБ.'}
    preview();
  });
  $('remove-poster').addEventListener('click',()=>{clearPoster();preview()});
  function setState(next){
    state=next;
    const labels={draft:'Чернетка',review:'На модерації',returned:'Потрібне доопрацювання',approved:'Схвалено (демо)'};
    $('workflow-status').textContent=labels[state];$('workflow-status').className='workflow-status '+state;
    const writable=state==='draft'||state==='returned';$('event-fields').disabled=!writable;$('fill-example').disabled=!writable;$('send-review').hidden=!writable;$('reset-form').hidden=state==='review';$('reset-form').textContent=state==='approved'?'Нова подія':'Очистити';
    $('organizer-status').innerHTML=state==='review'?'<div class="review-banner">Заявка очікує перевірки. Перейдіть у режим «Модератор», щоб продовжити демонстрацію.</div>':state==='returned'?'<div class="review-banner"><strong>Коментар модератора:</strong> '+esc(reviewNote)+'</div>':state==='approved'?'<div class="review-banner approved"><strong>Подію схвалено.</strong> У реальному процесі вона потрапляє в міську афішу та відповідні добірки. У демо нічого не публікується.</div>':'';
    preview();renderModeration();
  }
  function renderModeration(){
    const show=state==='review'&&snapshot;$('moderation-actions').hidden=!show;
    if(!snapshot||state==='draft'){$('moderation-queue').innerHTML='<p class="empty">Заявок немає. Створіть подію в режимі «Організатор» і надішліть її на перевірку.</p>';$('moderation-preview').innerHTML='<p class="meta">Тут відобразиться подана картка.</p>';return}
    const desc=state==='review'?'Очікує перевірки':state==='returned'?'Повернено організатору':'Схвалено (демо)';
    $('moderation-queue').innerHTML='<div class="route-row"><div class="route-meta"><strong>'+esc(snapshot.title)+'</strong><p class="meta">'+esc(venueName(snapshot.venue))+' · '+snapshot.sessions.length+' сеанс(и)</p><p class="meta">'+esc(desc)+'</p></div></div><p class="meta" style="margin-top:12px">Рекламні матеріали: '+(snapshot.support==='request'?'запит на додаткове оформлення':'стандартне розміщення')+'</p>'+(snapshot.mode==='external'?'<p class="meta">Зовнішнє посилання: '+esc(snapshot.external||'Не вказано')+' (не перевірено, неактивне)</p>':'')+(state==='returned'?'<p class="review-banner">'+esc(reviewNote)+'</p>':'');
    $('moderation-preview').innerHTML=card(snapshot);
  }
  function setRole(next){role=next==='moderator'?'moderator':'organizer';$('organizer-workspace').hidden=role!=='organizer';$('moderator-workspace').hidden=role!=='moderator';for(const r of ['organizer','moderator']){const b=$(r+'-tab');b.className='action'+(r===role?'':' secondary');b.setAttribute('aria-pressed',r===role?'true':'false')}if(role==='moderator')renderModeration()}
  function reset(){form.reset();clearPoster();$('session-list').innerHTML='';addSession();snapshot=null;reviewNote='';$('review-note').value='';$('review-message').textContent='';$('form-message').textContent='';setState('draft');modeChange();}
  $('fill-example').addEventListener('click',()=>{
    if(!['draft','returned'].includes(state))return;
    clearPoster();examplePoster=true;$('poster-note').textContent='Архівний матеріал VA, використано лише як демонстраційний приклад.';$('remove-poster').classList.remove('hidden');
    $('event-title').value='Світло Різдва (демо)';$('event-venue').value='academy';$('event-district').value=V.districts[3];$('event-genre').value='Театр';$('event-mode').value='va_ticket';$('event-description').value='Різдвяна казка для родинного перегляду. Приклад заповнення картки, не чинна вистава.';$('event-support').value='standard';$('session-list').innerHTML='';addSession({date:V.dates.sat,time:'12:00',duration:'70'});addSession({date:V.dates.sun,time:'12:00',duration:'70'});modeChange();preview();
  });
  $('event-mode').addEventListener('change',modeChange);
  form.addEventListener('input',preview);form.addEventListener('change',preview);
  $('add-session').addEventListener('click',()=>{addSession();preview()});
  $('reset-form').addEventListener('click',()=>{if(state!=='review')reset()});
  $('organizer-tab').addEventListener('click',()=>setRole('organizer'));
  $('moderator-tab').addEventListener('click',()=>setRole('moderator'));
  form.addEventListener('submit',ev=>{
    ev.preventDefault();if(!['draft','returned'].includes(state))return;
    const x=collect(), msg=$('form-message');
    if(!form.checkValidity()){form.reportValidity();return}
    if(x.title.length<3||!x.description.trim()){msg.textContent='Заповніть назву та опис події.';return}
    if(new Set(x.sessions.map(s=>s.date+' '+s.time)).size!==x.sessions.length){msg.textContent='Однакові дата й час — видаліть дубль сеансу.';return}
    if(x.mode==='external'&&x.external&&!/^https:\/\//i.test(x.external)){msg.textContent='Посилання має починатися з https://.';return}
    snapshot=x;reviewNote='';$('review-note').value='';$('review-message').textContent='';msg.textContent='Подано в демонстраційну чергу — без надсилання на сервер.';setState('review');
  });
  $('approve-event').addEventListener('click',()=>{if(state==='review'){reviewNote='';setState('approved')}});
  $('return-event').addEventListener('click',()=>{if(state!=='review')return;const note=$('review-note').value.trim();if(!note){$('review-message').textContent='Напишіть коротко, що необхідно виправити.';return}reviewNote=note;$('form-message').textContent='Внесіть виправлення та повторно надішліть подію.';$('review-message').textContent='';setState('returned')});
  addSession();modeChange();setState('draft');if(location.hash==='#moderation')setRole('moderator');
})();
