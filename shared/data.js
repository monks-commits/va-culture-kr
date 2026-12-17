/* All records are illustrative, never actual availability, pricing or sessions. */
window.VA = (() => {
  const districts = ['Центрально-Міський','Металургійний','Довгинцівський','Саксаганський','Покровський','Тернівський','Інгулецький'];
  const localDate = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  const now = new Date(), sat = new Date(now);
  sat.setDate(now.getDate() + (6-now.getDay()+7)%7);
  const sun = new Date(sat); sun.setDate(sat.getDate()+1);
  const next = new Date(sat); next.setDate(sat.getDate()+7);
  const dates = {sat:localDate(sat),sun:localDate(sun),next:localDate(next),today:localDate(now)};
  // Venue categories are independent of event genres. IDs are stable URL slugs.
  const venueTypes = [
    {id:'theatres',label:'Театри',type:'Театр'},
    {id:'culture-houses',label:'Палаци та будинки культури',type:'Будинок культури'},
    {id:'libraries',label:'Бібліотеки',type:'Бібліотека'},
    {id:'museums',label:'Музеї',type:'Музей'},
    {id:'galleries',label:'Галереї та виставкові зали',type:'Галерея'},
    {id:'concert-venues',label:'Концертні майданчики',type:'Концертний майданчик'},
    {id:'creative-spaces',label:'Творчі простори',type:'Культурний простір'},
    {id:'art-schools',label:'Школи мистецтв',type:'Школа мистецтв'}
  ];
  const venues = [
    {id:'academy',name:'Театр «Академія руху»',type:'Театр',typeId:'theatres',img:'academia.webp',description:'Приклад профілю творчого майданчика.'},
    {id:'shevchenko',name:'Театр ім. Т. Г. Шевченка',type:'Театр',typeId:'theatres',img:'shevchenko.webp',description:'Приклад профілю репертуарного театру.'},
    {id:'demo-library',name:'Бібліотека (демо)',type:'Бібліотека',typeId:'libraries',description:'Умовний майданчик для відкритих подій.'},
    {id:'demo-museum',name:'Музей (демо)',type:'Музей',typeId:'museums',description:'Умовний майданчик для культурних зустрічей.'},
    {id:'demo-dk',name:'Будинок культури (демо)',type:'Будинок культури',typeId:'culture-houses',description:'Умовний профіль районного будинку культури.'},
    {id:'demo-space',name:'Творчий простір (демо)',type:'Культурний простір',typeId:'creative-spaces',description:'Умовний майданчик для майстер-класів та музики.'}
  ];
  const events = [
    {id:'light',title:'Світло Різдва',venue:'academy',district:districts[3],type:'Театр',date:dates.sat,time:'12:00',duration:70,free:false,img:'svitla-rizdva.webp',desc:'Різдвяна казка для родинного перегляду.'},
    {id:'dream',title:'Омріяні зорі',venue:'academy',district:districts[3],type:'Театр',date:dates.sun,time:'12:00',duration:60,free:false,img:'omriyani-zori.webp',desc:'Дитяча театральна історія.'},
    {id:'boards',title:'Чорні дошки',venue:'academy',district:districts[3],type:'Театр',date:dates.next,time:'17:00',duration:100,free:false,img:'chorni-doshky.webp',desc:'Драматична вистава.'},
    {id:'kaidash',title:'Кайдашева сім’я',venue:'shevchenko',district:districts[0],type:'Театр',date:dates.sat,time:'16:00',duration:110,free:false,img:'kaidasheva.webp',desc:'Приклад театральної події за класичним твором.'},
    {id:'museum',title:'Місто в об’єктиві',venue:'demo-museum',district:districts[0],type:'Виставки',date:dates.sat,time:'11:00',duration:90,free:true,desc:'Умовна фотовиставка про міські історії.',color:'terracotta'},
    {id:'read',title:'Суботня книжкова зустріч',venue:'demo-library',district:districts[3],type:'Зустрічі',date:dates.sat,time:'15:00',duration:75,free:true,desc:'Умовна відкрита зустріч для читачів.',color:'sage'},
    {id:'workshop',title:'Майстерня творчості',venue:'demo-space',district:districts[1],type:'Майстер-класи',date:dates.sun,time:'13:00',duration:90,free:true,desc:'Умовна творча зустріч.',color:'plum'},
    {id:'music',title:'Музичний вечір',venue:'demo-space',district:districts[4],type:'Музика',date:dates.sun,time:'17:00',duration:80,free:false,desc:'Умовна концертна подія.',color:'terracotta'}
  ];
  // Every demonstration event has an explicit participation mode; destinations remain unset.
  const modes={paid:'va_ticket',registered:'va_registration',open:'open_entry',external:'external'};
  for(const x of events){
    x.participation={kind:x.free?(x.id==='museum'||x.id==='read'?modes.registered:modes.open):modes.paid,verified:false,url:null};
  }
  const links={main:'https://vash-admin.com/',tickets:'https://vash-admin.com/afisha',club:'https://vash-admin.com/club/',transport:'https://kr.gov.ua/upravlinnya-transportu-ta-telekomunikacziyi-1'};
  return {districts,venueTypes,venues,events,dates,links,localDate};
})();
