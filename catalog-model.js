'use strict';
(function(root){
 const compare=(a,b)=>String(a||'').localeCompare(String(b||''),'zh-Hans-CN-u-co-pinyin',{numeric:true});
 const dateKey=p=>[p.videoPublishedDate||'',p.videoPublishedTime||'',p.id].join(' ');
 const family=p=>p.familyLatin||p.family||'未提供';
 function sort(items,mode='newest',direction,countRank='family'){
  const branch=p=>countRank==='species'?p.id:countRank==='genus'?[family(p),p.genusLatin||p.genus||'未提供'].join('/'):family(p);
  const counts=new Map();items.forEach(p=>counts.set(branch(p),(counts.get(branch(p))||0)+1));
  const path=p=>(p.ranks||[]).filter(r=>r.rank!=='species'&&r.scientific).map(r=>r.chinese||r.scientific).join('/');
  return [...items].sort((a,b)=>{
   let result=0;
   if(mode==='newest'||mode==='oldest')result=compare(dateKey(a),dateKey(b))*(mode==='newest'?-1:1);
   if(mode==='taxonomy')result=compare(path(a),path(b));
   if(mode==='count')result=counts.get(branch(b))-counts.get(branch(a))||compare(branch(a),branch(b));
   result=result||compare(a.name,b.name)||compare(a.id,b.id);
   const defaultDirection=(mode==='newest'||mode==='count')?'desc':'asc';
   return direction && direction!==defaultDirection ? -result : result;
  });
 }
 function companions(p,query){
  const terms=String(query||'').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if(!terms.length)return [];
  return (p.relatedPlants||[]).filter(o=>terms.some(t=>[o.name,o.scientific,...(o.cultivars||[]).flatMap(c=>[c.name,c.scientific])].join(' ').toLowerCase().includes(t))).map(o=>o.name);
 }
 function visitEntries(p) {
  const visits = p.observations || [];
  const reserved = new Set(visits.map(visit => visit.slug).filter(Boolean));
  return visits.map((visit, index) => {
   let slug = visit.slug;
   if (!slug) {
    let number = index + 2;
    while (reserved.has('visit-' + number)) number++;
    slug = 'visit-' + number;
    reserved.add(slug);
   }
   return {visit, index, slug};
  });
 }
 function visitCompanions(p, translations = {}) {
  return visitEntries(p).flatMap(({visit, index: i, slug}) => {
   const path = 'observations.' + i;
   return (visit.relatedPlants || []).map((item, j) => ({
    name: item.name || '', scientific: item.scientific || '',
    english: translations[path + '.relatedPlants.' + j + '.name'] || '',
    visitTitle: translations[path + '.title'] || visit.title || '',
    visitSlug: slug
   }));
  });
 }
 function resultHref(p, matches) {
  const href = '#plant/' + encodeURIComponent(p.id);
  const slug = matches[0]?.visitSlug;
  return slug && matches.every(item => item.visitSlug === slug)
   ? href + '/' + encodeURIComponent(slug) + '-companions' : href;
 }
 function recommendations(items,p){
  const all=sort(items,'oldest'),at=all.findIndex(x=>x.id===p.id);
  return [...all.slice(0,at).reverse(),...all.slice(at+1)].slice(0,3);
 }
 // The header, game selection page and species records use the same destinations.
 // Keep this list independent of data.js so links work while the photos load.
 function activities(language) {
  const en=language==='en';
  const url=path=>'https://yizhuzhiwudezhu.github.io/'+path+'/?lang='+(en?'en':'zh');
  return [
   {
    key:'waterlily', plantId:'nymphaea-field-notes', href:url('waterlily-pollination'),
    title:en?'Water Lily Pollination':'睡莲的授粉时差',
    hint:en?'Carry pollen from bloom to bloom':'帮蜜蜂在两朵睡莲间传粉',
    intro:en?'A water lily receives pollen on its first day and releases it on its second. Can you guide a bee to the right flower at the right time?':'同一朵睡莲，第一天收花粉，第二天才散花粉。跟着小蜜蜂飞一趟，看看该把花粉送到哪一朵。'
   },
   {
    key:'fern', plantId:'adiantum-flabellulatum', href:url('fern-catapult-game'),
    title:en?'Fern Catapult':'蕨间弹射',
    hint:en?'Read the wind and launch a spore':'看准风向，来一场孢子对战',
    intro:en?'Look under a fern frond to see how a spore takes flight. Then try a five-a-side game, adjusting for wind with each shot.':'翻到铁线蕨的叶背，看看一粒孢子是怎么被弹出去的。再来一场五对五的对战，试试风向会怎样改变它的落点。'
   }
  ];
 }
 root.CatalogModel={sort,companions,visitEntries,visitCompanions,resultHref,recommendations,activities};
 if(typeof module!=='undefined')module.exports=root.CatalogModel;
})(typeof window!=='undefined'?window:globalThis);
