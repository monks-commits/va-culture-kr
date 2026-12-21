(() => {
  'use strict';
  window.VA_ANNOUNCEMENTS=Object.freeze({
    categories:Object.freeze({
      partners:'Шукаю однодумців',
      auditions:'Кастинги та прослуховування',
      venues:'Майданчики та приміщення',
      equipment:'Інструменти та обладнання',
      learning:'Навчання',
      services:'Творчі послуги',
      collaboration:'Співпраця'
    }),
    statuses:Object.freeze({pending:'На модерації',published:'Опубліковано',expired:'Термін завершився',rejected:'Відхилено',withdrawn:'Знято з публікації'}),
    date:value=>{try{return new Intl.DateTimeFormat('uk-UA',{dateStyle:'medium',timeZone:'Europe/Kyiv'}).format(new Date(value));}catch{return '—';}},
    url:value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname?u.href:null;}catch{return null;}}
  });
})();
