(() => {
  'use strict';
  const script=document.currentScript;
  if(!script||document.getElementById('va-help'))return;
  const root=new URL('../',script.src);
  const mount=()=>{
    const page=document.body.dataset.visitPage||document.body.dataset.page;
    const pages=['home','afisha','directions','participant','weekend','routes','venues','venue','venue-type','event','announcements','participant-entry','apply'];
    if(!pages.includes(page)||document.getElementById('va-help'))return;
    const contact='mailto:vash-admin@ukr.net?subject='+encodeURIComponent('Запитання щодо Культурного простору');
    const attribution=['campaign_id','utm_source','utm_medium','utm_campaign','utm_content','ref','va_source','fbclid'];
    const linkTo=(path)=>{
      const url=new URL(path,root), current=new URLSearchParams(location.search);
      if(url.origin===location.origin&&url.pathname.startsWith(root.pathname)){
        for(const key of attribution){const v=current.get(key);if(v&&v.length<=500&&!url.searchParams.has(key))url.searchParams.set(key,v);}
      }
      return url.href;
    };
    const entry='pilot/participant.html',apply='apply/index.html',afisha='afisha/index.html';
    // Approved local help topics; no remote model, chat logging or credential collection.
    const topics=[
      {id:'about',q:'Що таке Культурний простір?',a:'Це незалежна платформа про культурне життя Кривого Рогу: міська афіша, творчі учасники, тематичні оголошення та можливості для спільного дозвілля. Сайт щойно створено й поступово наповнюється. Перегляд відкритий для всіх.',links:[['Головна сторінка','index.html'],['Учасники Простору','directions/index.html']],words:['що таке','что такое','що за сайт','что за сайт','про сайт','про простор','про простір','що це','что это','для чого','для чего']},
      {id:'join',q:'Як стати учасником?',a:'Культурні установи, творчі колективи, окремі митці та професійні партнери можуть подати заявку. Після її розгляду ви отримаєте лист щодо активації доступу до кабінету. Для перегляду афіші реєструватися не потрібно.',links:[['Подати заявку',apply],['Інформація для учасників',entry]],words:['стати учасник','учасником','приєднат','долучит','реєстрац','зареєстру','участник','присоедин','зарегистр','регистрац','вступит','анкета','заявк','хто може','кто может']},
      {id:'free',q:'Що доступно безкоштовно?',a:'Для учасників безкоштовні реєстрація, профіль із посиланнями на власні ресурси, публікація безоплатних подій і тематичних оголошень після модерації. Платні події, продаж квитків та окремі рекламні послуги мають свої умови.',links:[['Долучитися до Простору',entry]],words:['безкоштов','безоплат','бесплат','безплат','скільки кошту','сколько стоит','оплата','тариф','цена','ціна','вартість','стоимость','платно']},
      {id:'publish',q:'Як розмістити афішу?',a:'У кабінеті учасника оберіть «Створити подію». Заповніть інформацію про захід, додайте афішу та надішліть на модерацію. Безоплатні події розміщуються безкоштовно. Для платної події оберіть відповідний варіант розміщення.',links:[['Кабінет учасника',entry],['Стати учасником',apply]],words:['розмістит','опублікув','публікац','додати поді','створити поді','афішу','афишу','размест','опубликов','публикац','добавить собы','добавить меропр','анонс','організув','организов']},
      {id:'board',q:'Як подати оголошення?',a:'Тематична дошка призначена для пошуку однодумців, кастингів, творчої співпраці, навчання, майданчиків, обладнання та творчих послуг. Зареєстровані учасники безкоштовно подають оголошення через кабінет. Після модерації оголошення публікується на 30 днів.',links:[['Дошка оголошень','announcements/index.html'],['Подати оголошення',entry+'?view=announcements']],words:['оголошен','объявлен','обьявлен','кастинг','прослухов','репетиц','обладнан','оборудован','співпрац','сотруднич','послуг','услуг']},
      {id:'events',q:'Де знайти цікаві події?',a:'Відкрийте Афішу Простору. Події можна шукати за назвою, районом, жанром, датою та умовами відвідування. Розділи «Вихідні на районі» й «Маршрут» допоможуть спланувати дозвілля. Сайт щойно створено й поступово наповнюється.',links:[['Переглянути афішу',afisha],['Вихідні на районі','weekend/index.html'],['Маршрут дня','routes/index.html']],words:['знайти под','знайти зах','знайти вист','куда пойти','куди піти','найти мероприят','найти собы','афіша','афиша','події','подіі','выходн','вихідн','событи','мероприяти','район','маршрут','дозвіл','досуг']},
      {id:'tickets',q:'Як придбати квитки?',a:'Оберіть подію в Афіші. Для подій із продажем VA натисніть «Купити квитки», оберіть доступні місця та оплатіть замовлення. Електронні квитки VA надходять на email. Ціну та умови участі дивіться на сторінці обраної події. Для інших подій діють умови, зазначені організатором.',links:[['Афіша Простору',afisha],['Як придбати квитки VA','https://vash-admin.com/afisha/howto.html'],['Контакти квиткового сервісу','https://vash-admin.com/afisha/contacts.html']],words:['квиток','квитк','квитки','билет','білет','купити','купить','місця','места','броню','брон','повернен','возврат','не прийшов квит','не пришел билет']},
      {id:'club',q:'Як знайти компанію на подію?',a:'У Клубі «Ваш Адмін» є розділ «На події разом» для знайомств і спільного відвідування культурних подій. Підтверджені учасники Клубу можуть спілкуватися, а також користуватися актуальними клубними пропозиціями, акціями й розіграшами.',links:[['На події разом','https://vash-admin.com/club/?section=together'],['Акції та розіграші','https://vash-admin.com/club/?section=offers'],['Клуб Ваш Адмін','https://vash-admin.com/club/']],words:['клуб','компані','компани','разом','вместе','розіграш','розыгрыш','акці','акци','знайом','знаком','картка','карта']},
      {id:'login',q:'Не вдається увійти до кабінету?',a:'Використовуйте email та пароль облікового запису учасника, для якого підтверджено доступ до організації. Якщо заявку ще не схвалено або доступ не активний, зверніться до адміністратора. Не надсилайте свій пароль у повідомленнях.',links:[['Вхід до кабінету',entry],['Написати адміністратору',contact]],words:['увійти','войти','вход','вхід','парол','активац','активува','активир','не пуска','кабінет','кабинет','логін','логин','не можу зайти','не могу зайти','забув','забыл','доступ']},
      {id:'contact',q:'Як зв’язатися з адміністрацією?',a:'Якщо потрібна консультація, напишіть на vash-admin@ukr.net. Коротко опишіть ваше запитання. Не надсилайте паролі, платіжні реквізити або секретні коди.',links:[['Написати на email',contact]],words:['адмін','админ','контакт','зв’яз','звяз','связ','пошта','почта','підтрим','поддерж','телефон','людин','оператор','допомог','помощ','помог']}
    ];
    const normalized=s=>s.toLocaleLowerCase('uk').replace(/[’ʼ']/g,'').replace(/\s+/g,' ').trim();
    const byId=id=>topics.find(t=>t.id===id);
    const find=(value)=>{
      const q=normalized(value);
      if(!q)return null;
      // A question about the price of a ticket is a ticket question, not a membership tariff.
      if(/квит[окк]|билет|білет/.test(q)&&/кошту|вартіст|ціна|цін|сто[иі]|цен|оплат|плат/.test(q))return byId('tickets');
      const scores=topics.map(t=>({topic:t,score:t.words.reduce((sum,w)=>{const term=normalized(w);return sum+(q.includes(term)?(term.includes(' ')?4:term.length>=7?2:1):0);},0)})).sort((a,b)=>b.score-a.score);
      if(!scores[0].score)return null;
      if(scores[1].score===scores[0].score)return null;
      return scores[0].topic;
    };
    const widget=document.createElement('aside');
    widget.id='va-help';
    widget.setAttribute('aria-label','Допомога від Простору');
    widget.innerHTML=`
      <button class="vh-launch" id="vh-launch" type="button" aria-expanded="false" aria-controls="vh-panel"><span class="vh-bubble" aria-hidden="true">?</span><span>Допомога</span></button>
      <section class="vh-welcome" id="vh-welcome" hidden aria-labelledby="vh-welcome-title">
        <button class="vh-x" type="button" data-vh-close-welcome aria-label="Закрити привітання">×</button>
        <h2 id="vh-welcome-title">Вітаємо у Просторі! 👋</h2>
        <p>Підказати, як знайти подію, придбати квиток або стати учасником?</p>
        <button class="vh-primary" type="button" data-vh-open>Так, підкажіть</button>
      </section>
      <section class="vh-panel" id="vh-panel" hidden role="dialog" aria-modal="false" aria-labelledby="vh-title">
        <header class="vh-head"><div><h2 id="vh-title">Помічник Простору</h2><p>Автоматичні відповіді на часті запитання</p></div><button type="button" class="vh-x" data-vh-close aria-label="Закрити помічника">×</button></header>
        <div class="vh-content">
          <div class="vh-log" role="log" aria-label="Відповіді помічника" aria-live="polite"></div>
          <div class="vh-topics" aria-label="Поширені запитання"></div>
        </div>
        <form class="vh-form" novalidate><label class="vh-sr" for="vh-input">Ваше запитання</label><input id="vh-input" name="question" maxlength="180" placeholder="Напишіть запитання…" autocomplete="off" type="text"><button class="vh-primary" type="submit" aria-label="Знайти відповідь">→</button></form>
        <div class="vh-foot"><button type="button" data-vh-reset>На початок</button><button type="button" data-vh-contact>Запитати адміністратора</button></div>
        <section class="vh-inquiry" hidden aria-label="Звернення до адміністратора">
          <h3>Запитати адміністратора</h3>
          <p>Залиште запитання та email. Адміністратор відповість вам електронною поштою.</p>
          <form class="vh-inquiry-form">
            <label for="vh-inquiry-email">Ваш email</label><input type="email" id="vh-inquiry-email" name="email" autocomplete="email" maxlength="254" required placeholder="name@example.com">
            <label for="vh-inquiry-question">Запитання</label><textarea id="vh-inquiry-question" name="question" maxlength="2000" minlength="5" rows="4" required placeholder="Напишіть, чим можемо допомогти"></textarea>
            <div class="vh-trap" aria-hidden="true"><label for="vh-inquiry-website">Website</label><input id="vh-inquiry-website" name="website" tabindex="-1" autocomplete="off"></div>
            <p class="vh-privacy">Email і текст звернення доступні адміністратору та використовуються для відповіді. Не надсилайте паролі, дані карток або секретні коди.</p>
            <label class="vh-consent"><input type="checkbox" id="vh-inquiry-consent" required> <span>Погоджуюся на використання моїх даних для розгляду звернення.</span></label>
            <button class="vh-primary" type="submit">Надіслати звернення</button>
          </form>
          <p class="vh-inquiry-status" role="status" aria-live="polite"></p>
          <div class="vh-inquiry-actions"><button type="button" data-vh-back>← До помічника</button><button type="button" data-vh-again hidden>Нове звернення</button><a data-vh-email>Написати email</a></div>
        </section>
      </section>`;
    document.body.append(widget);
    const $=sel=>widget.querySelector(sel);
    const launch=$('#vh-launch'),welcome=$('#vh-welcome'),panel=$('#vh-panel'),log=$('.vh-log'),topicBox=$('.vh-topics'),input=$('#vh-input'),content=$('.vh-content');
    const greeting='Вітаю! Я довідковий помічник Простору. Чим можу допомогти?';
    const storageKey='va_culture_help_seen_v1';
    const remember=()=>{try{localStorage.setItem(storageKey,String(Date.now()));}catch{try{sessionStorage.setItem(storageKey,'1');}catch{}}};
    const already=()=>{try{const t=Number(localStorage.getItem(storageKey));return t>0&&Date.now()-t>=0&&Date.now()-t<86400000;}catch{try{return !!sessionStorage.getItem(storageKey);}catch{return true;}}};
    let timer=0, inquiryBusy=false, lastQuestion='', submitId=null, submitSignature='';
    const loginOnly=page==='participant-entry';
    const allowed=()=>!loginOnly||document.body.dataset.cabinet==='login';
    const scrollEnd=()=>{content.scrollTop=content.scrollHeight;};
    function bubble(text,user=false,links=[]){
      const item=document.createElement('div');item.className='vh-message'+(user?' vh-user':'');const p=document.createElement('p');p.textContent=text;item.append(p);
      if(links.length){const actions=document.createElement('div');actions.className='vh-links';for(const [label,target] of links){
        if(target===contact){
          const b=document.createElement('button');b.type='button';b.textContent='Запитати адміністратора';b.addEventListener('click',showInquiry);actions.append(b);
        }else{const a=document.createElement('a');a.textContent=label;a.href=linkTo(target);a.referrerPolicy='no-referrer';a.rel='noopener noreferrer';actions.append(a);}
      }item.append(actions);}
      log.append(item);
      // Bound the visible history; no chat messages are saved.
      while(log.childElementCount>21)log.firstElementChild.remove();
    }
    function showTopics(list=topics){
      topicBox.replaceChildren();const label=document.createElement('p');label.textContent='Оберіть запитання:';topicBox.append(label);
      for(const t of list){const b=document.createElement('button');b.type='button';b.textContent=t.q;b.dataset.topic=t.id;topicBox.append(b);}
      // Keep answers visible without scrolling past an unnecessarily long list of topics.
      topicBox.hidden=false;
    }
    function reset(){lastQuestion='';log.replaceChildren();bubble(greeting);showTopics();content.scrollTop=0;input.value='';}
    function answer(t,q=t?.q){
      if(q){lastQuestion=q;bubble(q,true);}
      if(t)bubble(t.a,false,t.links);
      else bubble('Не знайшов точної відповіді. Спробуйте обрати тему нижче або натисніть «Запитати адміністратора».',false);
      topicBox.hidden=!!t;
      if(t)scrollEnd();else content.scrollTop=Math.max(0,log.lastElementChild.offsetTop-log.offsetTop-10);
    }
    function hideWelcome(){welcome.hidden=true;clearTimeout(timer);remember();}
    function open(){if(!allowed())return;hideWelcome();panel.hidden=false;launch.setAttribute('aria-expanded','true');if(!log.hasChildNodes())reset();panel.querySelector('[data-vh-close]').focus({preventScroll:true});}
    function close(focus=true){panel.hidden=true;launch.setAttribute('aria-expanded','false');if(focus&&allowed())launch.focus({preventScroll:true});}
    launch.addEventListener('click',()=>panel.hidden?open():close());
    $('[data-vh-open]').addEventListener('click',open);
    $('[data-vh-close-welcome]').addEventListener('click',()=>{hideWelcome();launch.focus({preventScroll:true});});
    $('[data-vh-close]').addEventListener('click',()=>close());
    $('[data-vh-reset]').addEventListener('click',()=>{reset();topicBox.querySelector('button')?.focus({preventScroll:true});});
    const inquiry=$('.vh-inquiry'),inquiryForm=$('.vh-inquiry-form'),inquiryStatus=$('.vh-inquiry-status'),sendBtn=inquiryForm.querySelector('button[type=submit]'),questionInput=$('#vh-inquiry-question');
    const setInquiry=(visible)=>{
      inquiry.hidden=!visible;content.hidden=visible;$('.vh-form').hidden=visible;$('.vh-foot').hidden=visible;
    };
    function showInquiry(){
      setInquiry(true);
      // Preserve a typed question as an editable draft only. Nothing is transmitted automatically.
      if(!questionInput.value&&lastQuestion&&!inquiryForm.hidden)questionInput.value=lastQuestion;
      inquiry.scrollTop=0;inquiry.querySelector('[data-vh-back]').focus({preventScroll:true});
    }
    function clearInquiry(){
      if(inquiryBusy)return;
      inquiryForm.reset();inquiryForm.hidden=false;inquiryStatus.textContent='';$('[data-vh-again]').hidden=true;submitId=null;submitSignature='';
    }
    $('[data-vh-contact]').addEventListener('click',showInquiry);
    $('[data-vh-back]').addEventListener('click',()=>{setInquiry(false);$('[data-vh-contact]').focus({preventScroll:true});});
    $('[data-vh-again]').addEventListener('click',clearInquiry);
    $('[data-vh-email]').href=contact;
    async function submitInquiry(ev){
      ev.preventDefault();if(inquiryBusy||!inquiryForm.reportValidity())return;
      const email=$('#vh-inquiry-email').value.trim(),q=questionInput.value.trim(),website=$('#vh-inquiry-website').value;
      if(q.length<5||q.length>2000){inquiryStatus.textContent='Уточніть запитання (від 5 до 2000 символів).';return;}
      const sig=email.toLowerCase()+'\n'+q;
      if(sig!==submitSignature||!submitId){submitSignature=sig;submitId=crypto.randomUUID();}
      const origin='https://lyvdrqilglqwkmajmbai.supabase.co',cfg=window.VA_CULTURE_CONFIG;
      inquiryBusy=true;sendBtn.disabled=true;inquiryStatus.textContent='Надсилаємо звернення…';
      const controls=[...inquiryForm.querySelectorAll('input,textarea')];controls.forEach(n=>n.disabled=true);
      try{
        if(!cfg||cfg.projectUrl?.replace(/\/$/,'')!==origin||typeof cfg.publishableKey!=='string')throw Error('configuration');
        const key=cfg.publishableKey.trim(),headers={apikey:key,'Content-Type':'application/json','Content-Profile':'va_culture_public','Accept-Profile':'va_culture_public'};
        if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)){
          const parts=key.split('.');const claim=JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/')));
          if(parts.length!==3||claim.role!=='anon'||claim.ref!=='lyvdrqilglqwkmajmbai')throw Error('configuration');
          headers.Authorization='Bearer '+key;
        }
        const r=await fetch(origin+'/rest/v1/rpc/help_submit',{method:'POST',headers,body:JSON.stringify({p_id:submitId,p_email:email,p_question:q,p_page:page,p_consent:true,p_website:website}),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
        if(!r.ok)throw Error('server');const data=await r.json();
        if(data.status==='received'){
          inquiryForm.reset();inquiryForm.hidden=true;submitSignature='';submitId=null;lastQuestion='';
          inquiryStatus.textContent='Дякуємо! Звернення збережено. Відповідь надійде на вказаний email після розгляду.';
          $('[data-vh-again]').hidden=false;
        }else if(data.status==='limit')inquiryStatus.textContent='Ліміт звернень тимчасово вичерпано. Спробуйте пізніше або напишіть нам електронною поштою.';
        else if(data.status==='invalid')inquiryStatus.textContent='Перевірте email, запитання та згоду.';
        else throw Error('response');
      }catch{inquiryStatus.textContent='Не вдалося підтвердити надсилання. Повторіть спробу з тими самими даними або напишіть нам електронною поштою.';}
      finally{inquiryBusy=false;sendBtn.disabled=false;controls.forEach(n=>n.disabled=false);if(!allowed())clearInquiry();}
    }
    inquiryForm.addEventListener('submit',submitInquiry);
    topicBox.addEventListener('click',ev=>{const button=ev.target.closest('button[data-topic]');if(button){answer(byId(button.dataset.topic));$('[data-vh-reset]').focus({preventScroll:true});}});
    $('.vh-form').addEventListener('submit',ev=>{ev.preventDefault();const q=input.value.trim();if(!q)return;input.value='';answer(find(q),q);input.focus({preventScroll:true});});
    document.addEventListener('keydown',ev=>{if(ev.key!=='Escape'||document.querySelector('dialog[open]'))return;if(!panel.hidden&&widget.contains(document.activeElement)){close();ev.preventDefault();}else if(!welcome.hidden){hideWelcome();}});
    // Do not interrupt form filling, authenticated workspaces or another open modal.
    function sync(){
      widget.hidden=!allowed();
      if(widget.hidden){close(false);welcome.hidden=true;clearTimeout(timer);clearInquiry();setInquiry(false);reset();}
    }
    if(loginOnly)new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['data-cabinet']});
    reset();sync();
    if(page!=='apply'&&!already()&&allowed()&&!/bot\b|crawler|spider|facebookexternalhit|facebot|meta-external/i.test(navigator.userAgent)){
      timer=setTimeout(()=>{if(!allowed()||!panel.hidden||document.visibilityState==='hidden'||document.querySelector('dialog[open]')||document.activeElement?.matches('input, textarea, select, [contenteditable="true"]'))return;welcome.hidden=false;remember();},2400);
    }
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
