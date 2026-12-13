'use strict';
const plants = window.LIBRARY.plants;
const state = { query: '', kingdom: '', group: '', subclass: '', order: '', family: '', genus: '', drawings: false, page: 1, firstPage: 1, view: 'cards', pageSize: 20, sort: 'newest', sortDirection: 'desc', mobileLayout: 'double' };
const Home = window.HomeModel;
try{state.mobileLayout=localStorage.getItem("mobile-card-layout")||"double";}catch{}
const Catalog=window.CatalogModel;
function visitKeywords(p) {
  return Catalog.visitCompanions(p).flatMap(item => [item.name, item.scientific]);
}
function companionResult(p, query) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const original = Catalog.companions(p, query);
  const visits = terms.length ? Catalog.visitCompanions(p).filter(item =>
    terms.some(term => [item.name, item.scientific].join(' ').toLowerCase().includes(term))) : [];
  const hints = [];
  if (original.length) {
    const source = p.video && !isBilibiliProfile(p) ? '档案的视频中' : '的观察笔记中';
    hints.push(original.map(esc).join('、') + ' · 在' + esc(p.name) + source + '提及');
  }
  for (const item of visits) hints.push(esc(item.name) + ' · 见《' + esc(item.visitTitle) + '》');
  return {href: original.length ? link(p) : Catalog.resultHref(p, visits),
    hint: hints.map(text => '<small class="companion-hit">' + text + '</small>').join('')};
}
const main = document.querySelector('main');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link = p => `#plant/${encodeURIComponent(p.id)}`;
const lightbox = document.querySelector('#lightbox');

function isBilibiliProfile(record) {
  return /^https:\/\/space\.bilibili\.com\/\d+\/?$/.test(record.video || '');
}

function videoLinkLabel(record, language = 'zh', selected) {
  if (isBilibiliProfile(selected ? selected.visit : record)) return language === 'en' ? 'Bilibili profile ↗' : 'Bilibili 主页 ↗';
  if (record.observations?.length) {
    const number = selected ? selected.index + 2 : 1;
    return language === 'en' ? `Observation ${number} video` : observationNumber(number, false, true) + '视频';
  }
  return language === 'en' ? '▷ Watch video ↗' : '▷ 看这期视频 ↗';
}

function videoAccess(record, language = 'zh', selected) {
  const current = selected ? selected.visit : record;
  if (!current.video) return record.observations?.length ? '<div class="video-access" hidden></div>' : '';
  const english = language === 'en';
  const label = videoLinkLabel(record, language, selected);
  let qrAlt = english ? 'QR code for the video' : record.name + '视频二维码';
  if (isBilibiliProfile(current)) qrAlt = english ? 'QR code for the Bilibili profile' : 'Bilibili主页二维码';
  else if (record.observations?.length) qrAlt = label + (english ? ' QR code' : '二维码');
  const qrFile = selected ? `video-qr-${selected.slug}.png` : 'video-qr.png';
  return `<div class="video-access">
    <a class="video-qr" data-video-archive="${esc(record.id)}" data-video-position="二维码链接" href="${esc(current.video)}" target="_blank" rel="noopener noreferrer"><img src="assets/${esc(record.id)}/${esc(qrFile)}" alt="${esc(qrAlt)}"></a>
    <a class="video-link" data-video-archive="${esc(record.id)}" data-video-position="页头按钮" href="${esc(current.video)}" target="_blank" rel="noopener noreferrer">${label}</a>
  </div>`;
}

function publicationNote(record, language = 'zh', selected) {
  if (record.observations?.length) {
    const current = selected ? selected.visit : record;
    const number = selected ? selected.index + 2 : 1;
    const planned = current.videoPublicationStatus === 'planned' || (!current.videoPublishedDate && current.videoPlannedAt && !current.video);
    let date = [current.videoPublishedDate, current.videoPublishedTime].filter(Boolean).join(' ');
    if (!date && planned) {
      const scheduled = new Date(current.videoPlannedAt);
      if (Number.isFinite(scheduled.getTime())) date = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).format(scheduled);
    }
    if (!date) return '<p class="publication-note" hidden></p>';
    const label = language === 'en' ? `Observation ${number} video ${planned ? 'scheduled for' : 'published'}`
      : observationNumber(number, false, true) + (planned ? '视频预计发布于' : '视频发布于');
    return `<p class="publication-note">${label} ${esc(date)} (${language === 'en' ? 'Beijing time' : '北京时间'})</p>`;
  }
  const status = record.videoPublicationStatus;
  if (status !== 'planned' && status !== 'published') return '';
  const time = status === 'planned'
    ? String(record.videoPublishedTime || '').slice(0, 5)
    : String(record.videoPublishedTime || '');
  const label = language === 'en'
    ? (status === 'planned' ? 'Planned release' : 'Published')
    : (status === 'planned' ? '预设发布时间' : '视频发布时间');
  const zone = language === 'en' ? 'Beijing time' : '北京时间';
  return `<p class="publication-note">${label} · ${esc(record.videoPublishedDate)} ${esc(time)}（${zone}）</p>`;
}

function activityLink(record, language) {
  if (record.id === 'adiantum-flabellulatum') {
    const label = language === 'en' ? 'Play Fern Catapult (Chinese)' : '玩《蕨间弹射》';
    return `<p class="record-activity"><a href="https://yizhuzhiwudezhu.github.io/fern-catapult-game/"><img src="${esc(record.cover)}" width="36" height="36" alt=""><span>${label}</span><span aria-hidden="true">→</span></a></p>`;
  }
  if (record.interactiveActivity !== 'waterlily') return '';
  const label = language === 'en' ? 'How it works and the game (Chinese)' : '机制讲解和小游戏';
  return `<p class="record-activity"><a href="https://yizhuzhiwudezhu.github.io/waterlily-pollination/?lang=${language}"><img src="${esc(record.cover)}" width="36" height="36" alt=""><span>${label}</span><span aria-hidden="true">→</span></a></p>`;
}

function horticulturalLabel(p){
  if(p.cultivarIdentityStatus==='horticultural-aggregate-not-single-cultivar')return '园艺集合';
  if(p.cultivarIdentityStatus==='manuscript-cultivar-name-not-independently-verified')return '文稿园艺名';
  return '园艺品种';
}
function scientificLabel(p){
  const name=String(p.scientificName||'');
  const at=['cultivar','horticultural-hybrid'].includes(p.rank)?name.indexOf("'"):-1;
  return at<0?esc(name):`${esc(name.slice(0,at))}<span class="cultivar-epithet">${esc(name.slice(at))}</span>`;
}
function companionSection(p){
  if(!p.relatedPlants?.length&&!p.videoOtherVarieties)return '';
  const objects=p.relatedPlants||[];
  return `<section id="companions" class="detail-section companion-section"><p class="eyebrow">${p.video&&!isBilibiliProfile(p)?'IN THIS VIDEO / 同片记录':'IN THIS OBSERVATION / 同篇观察'}</p><h2>这一期，还看到了它们</h2><p>${esc(p.companionIntro||(p.video&&!isBilibiliProfile(p)?'以下对象与主对象出现在同一期视频中，保留各自的名称，不另计为独立档案。':'这一篇也提到了以下对象。'))}</p>${objects.length?`<div class="companion-list">${objects.map(o=>`<article><h3>${esc(o.name)}</h3>${o.archiveId&&plants.some(x=>x.id===o.archiveId&&x.id!==p.id)?`<a class="companion-archive" href="#plant/${esc(o.archiveId)}">查看独立档案 ↗</a>`:""}${o.note?`<p>${esc(o.note)}</p>`:""}${o.scientific?`<p class="companion-scientific">${esc(o.scientific)}</p>`:''}${o.identificationStatus?`<p class="companion-status">${esc(o.identificationStatus)}</p>`:''}${o.cultivars?.length?`<p>${o.cultivars.map(c=>esc(c.name+' '+c.scientific)).join('；')}</p>`:''}${o.source?.url&&/^https?:\/\//i.test(o.source.url)?`<a href="${esc(o.source.url)}" target="_blank" rel="noopener noreferrer">${esc(o.source.provider||'分类记录')} ↗</a>`:''}</article>`).join('')}</div>`:`<p>${esc(p.videoOtherVarieties)}</p>`}</section>`;
}

// One rank mapping feeds the tree, breadcrumb and full classification table.
function taxonomyRows(p,includeMissing=false) {
  if(p.ranks)return p.ranks.filter(r=>includeMissing||r.scientific).map(r=>[r.label,({kingdom:'Kingdom',phylum:'Phylum',class:'Class',subclass:'Subclass',order:'Order',family:'Family',genus:'Genus',species:'Species'})[r.rank],r.chinese||'',r.scientific||'',r.displayText||'来源未提供']);
  return [['界','Kingdom',p.kingdom,p.kingdomLatin],['门','Phylum',p.phylumName,p.phylumLatin],['纲','Class',p.className,p.classLatin],['亚纲','Subclass',p.subclassName,p.subclassLatin],['目','Order',p.orderName,p.orderLatin],['科','Family',p.family,p.familyLatin],['属','Genus',p.genus,p.genusLatin],['种','Species',p.name,p.speciesLatin]].filter(r=>r[2]||r[3]);
}
function additionalTaxonomyRows(p) {
  const english={subspecies:'Subspecies',variety:'Variety',subvariety:'Subvariety',form:'Form',forma:'Form',subform:'Subform'};
  const chinese={subspecies:'亚种',variety:'变种',subvariety:'亚变种',form:'变型',forma:'变型',subform:'亚变型'};
  return (Array.isArray(p.additionalRanks)?p.additionalRanks:[]).filter(r=>r&&typeof r==='object').map(r=>[r.label||chinese[r.rank]||r.rank||'种下等级',english[r.rank]||r.rank||'',r.chinese||'',r.scientific||'',r.displayText||'来源未提供']);
}
function detailBreadcrumb(p) {
  const extra=additionalTaxonomyRows(p);
  const rows=taxonomyRows(p).map(r=>esc(r[2]||r[3]));
  rows.push(...extra.map(r=>`${esc(r[2]||r[3])}（${esc(r[0])}）`));
  if(['cultivar','horticultural-hybrid'].includes(p.rank))rows.push(`${esc(p.name)}（${horticulturalLabel(p)}）`);
  else if(!extra.length&&['subspecies','variety','subvariety','form','forma'].includes(p.rank))rows.push(`${esc(p.name)}（本期${esc(({subspecies:'亚种',variety:'变种',subvariety:'亚变种',form:'变型',forma:'变型'})[p.rank])}名）`);
  return rows.join(' › ');
}
function nameSourceCitation(p) {
  const source=p.nameSource;
  if(!source||!/^https?:\/\//i.test(source.url||''))return '';
  const status=String(source.status||'').toLowerCase();
  const unresolved=String(p.rank||'').startsWith('unresolved');
  const label=status==='accepted'?'接受名记录':status==='synonym'?'异名记录':status==='species-synonym-with-manuscript-horticultural-usage'?'原种名异名记录':['unresolved','unplaced','doubtful'].includes(status)?'未定名称记录':'名称参考';
  const accepted=unresolved?'':String(p.acceptedScientificName||'').trim();
  const adopted=String(source.scientificName||p.scientificName||'').trim();
  return `<p>${unresolved?'原稿采用名':'本期采用名'}：${esc(adopted)} · <a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>${accepted&&accepted!==adopted?`<br>分类接受名：${esc(accepted)}`:''}${unresolved?'<br>本期具体种尚未确定。':''}</p>`;
}
function taxonHighlight(value,query,selected=false){
  const text=String(value||'');
  if(selected)return `<mark class="taxonomy-filter-hit" title="当前分类筛选">${esc(text)}</mark>`;
  const lower=text.toLocaleLowerCase();const ranges=[];
  for(const term of query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)){let pos=0;while((pos=lower.indexOf(term,pos))!==-1){ranges.push([pos,pos+term.length]);pos+=term.length;}}
  ranges.sort((a,b)=>a[0]-b[0]);const merged=[];for(const range of ranges){const last=merged[merged.length-1];if(last&&range[0]<=last[1])last[1]=Math.max(last[1],range[1]);else merged.push([...range]);}
  let out='',at=0;for(const [start,end] of merged){out+=esc(text.slice(at,start))+`<mark class="taxonomy-search-hit">${esc(text.slice(start,end))}</mark>`;at=end;}return out+esc(text.slice(at));
}
function taxonomyTree(items,openThrough=3,query='',filters={},sortMode='name',direction='asc') {
  const root={children:new Map()};
  const positions=new Map(items.map((p,i)=>[p.id,i]));
  function firstPosition(n){return n.plant?positions.get(n.plant.id):Math.min(...[...n.children.values()].map(firstPosition));}
  function compareNodes(a,b){
    if(sortMode==='newest')return firstPosition(a)-firstPosition(b);
    const byName=(a.row[2]||a.row[3]).localeCompare(b.row[2]||b.row[3],'zh-Hans-CN-u-co-pinyin',{numeric:true})||(a.row[3]||'').localeCompare(b.row[3]||'');
    return ((sortMode==='count'?a.count-b.count:0)||byName)*(direction==='desc'?-1:1);
  }
  for(const p of items){let node=root;const rows=[...taxonomyRows(p).filter(r=>r[0]!=='种'),['种','Species',p.name,p.scientificName]];const selectedRanks={'界':'kingdom','亚纲':'subclass','目':'order','科':'family','属':'genus'};const selectedDepth=rows.reduce((last,row,i)=>filters[selectedRanks[row[0]]]?i:last,-1);const target=Math.max(Home.searchDepth(rows,query,[p.scientificName,...(p.aliases||[]),...(p.relatedPlants||[]).flatMap(o=>[o.name,o.scientific]),...visitKeywords(p)]),selectedDepth);rows.forEach((row,depth)=>{const key=row[0]+':'+(row[3]||row[2])+(depth===rows.length-1?':'+p.id:'');if(!node.children.has(key))node.children.set(key,{row,children:new Map(),count:0,searchOpen:false,filterHit:false});node=node.children.get(key);node.count++;const matchers={'界':['kingdom',Home.kingdomKey],'亚纲':['subclass',Home.subclassKey],'目':['order',Home.orderKey],'科':['family',Home.familyKey],'属':['genus',Home.genusKey]};const matcher=matchers[row[0]];if(matcher&&filters[matcher[0]]&&filters[matcher[0]]===matcher[1](p))node.filterHit=true;if(depth<target)node.searchOpen=true;});node.plant=p;}
  function leaf(n) {
    const result = companionResult(n.plant, query);
    return `<a class="taxonomy-leaf" href="${result.href}"><span>${taxonHighlight(n.plant.name,query)}</span><i>${taxonHighlight(n.row[3],query)}</i><span>↗</span>${result.hint}</a>`;
  }
  function render(node,depth=0,path=''){return [...node.children.values()].sort(compareNodes).map(n=>n.plant?leaf(n):`<details class="taxonomy-node" data-tree-key="${esc(path+'/'+n.row[0]+':'+(n.row[3]||n.row[2]))}" ${(query.trim()?n.searchOpen:depth<openThrough)?'open':''}><summary><span>${taxonHighlight(n.row[2]||n.row[3],query,n.filterHit)}</span><i class="tree-latin">${taxonHighlight(n.row[3],query,n.filterHit)}</i><small>${esc(n.row[0])} · ${n.count} 个档案</small></summary><div>${render(n,depth+1,path+'/'+n.row[0]+':'+(n.row[3]||n.row[2]))}</div></details>`).join('');}
  return `<div class="taxonomy-tree">${render(root)}</div>`;
}
function taxonomyCitation(p) {
  const safe=url=>/^https?:\/\//i.test(url||'');
  return `<div class="taxonomy-citation"><p>分类来源：${safe(p.taxonomySource)?`<a href="${esc(p.taxonomySource)}" target="_blank" rel="noopener noreferrer">${esc(p.taxonomyProvider||'原始记录')} ↗</a>`:esc(p.taxonomyProvider||'待补充')}</p><p>记录编号：${esc(p.taxonomyRecord||'—')}<br>核对日期：${esc(p.taxonomyChecked||'—')}</p><p>${esc(p.taxonomyTranslation||'中文为辅助对照。')}</p>${p.classificationDisplayNote||p.taxonomyNote?`<p>${esc(p.classificationDisplayNote||p.taxonomyNote)}</p>`:''}<p>辅助类群：${esc(p.group)}${safe(p.groupSource)?` · <a href="${esc(p.groupSource)}" target="_blank" rel="noopener noreferrer">核对依据 ↗</a>`:''}（独立于原文等级）</p>${nameSourceCitation(p)}</div>`;
}

function taxonomySection(p) {
  return `<section id="taxonomy" class="detail-section"><p class="eyebrow">CLASSIFICATION / 分类</p><h2>它在${p.group==='绿藻'?'绿藻':p.kingdom==='真菌界'?'真菌':'植物'}世界中的位置</h2><div class="taxonomy-table-wrap"><table class="taxonomy-table"><thead><tr><th scope="col">等级</th><th scope="col">中文名称 / 辅助对照</th><th scope="col">来源科学名称</th></tr></thead><tbody>${[...taxonomyRows(p,true),...additionalTaxonomyRows(p)].map(r=>`<tr><th scope="row">${esc(r[0])}<small>${esc(r[1])}</small></th><td>${esc(r[2]||(r[3]?'—':r[4]))}</td><td lang="la">${esc(r[3]||'—')}</td></tr>`).join('')}</tbody></table></div>${['cultivar','horticultural-hybrid'].includes(p.rank)?`<div class="cultivar-note"><p>${horticulturalLabel(p)} · 本期主对象</p><p class="scientific">${scientificLabel(p)}</p><p>上表保留来源中的正式分类等级，${horticulturalLabel(p)}名称另列。</p></div>`:''}</section>`;
}

function photoButton(src, alt, cls = '') {
  const en=document.documentElement.lang==='en';
  const size=en&&window.EnglishImageSizes?.[src];
  const dims=size?` width="${Number(size[0])}" height="${Number(size[1])}"`:'';
  return `<button class="photo-button ${cls}" data-photo="${esc(src)}" data-caption="${esc(alt)}" aria-label="${en?'Enlarge: ':'放大：'}${esc(alt)}"><img src="${esc(src)}" alt="${esc(alt)}"${dims} loading="lazy"><span>${en?'View image':'查看大图'} ↗</span></button>`;
}
function visitCompanions(visit, plant, translate, en, slug) {
  const objects = visit.relatedPlants || [];
  if (!objects.length) return '';
  const cards = objects.map((item, i) => {
    const name = translate(item.name, `relatedPlants.${i}.name`);
    const note = translate(item.note, `relatedPlants.${i}.note`);
    const archive = item.archiveId && plants.find(p => p.id === item.archiveId && p.id !== plant.id);
    return `<article><h4>${esc(name)}</h4>
      ${item.scientific ? `<p class="companion-scientific" lang="la">${esc(item.scientific)}</p>` : ''}
      ${note ? `<p>${esc(note)}</p>` : ''}
      ${archive ? `<a class="companion-archive" href="${link(archive)}">${en ? 'Read the species record' : '查看独立档案'} ↗</a>` : ''}</article>`;
  }).join('');
  return `<section class="companion-section visit-companions" id="${esc(slug)}-companions">
    <h3>${en ? 'Other plants on this visit' : '这一期，还看到了它们'}</h3><div class="companion-list">${cards}</div></section>`;
}

function observationNumber(number, en, record = false) {
  if (en) return ['First observation', 'Second observation', 'Third observation'][number - 1] || `Observation ${number}`;
  const numeral = ['一','二','三','四','五','六','七','八','九','十'][number - 1] || number;
  return `第${numeral}次${record ? '记录' : '观察'}`;
}

function observationSwitch(plant, selected, en) {
  const entries = Catalog.visitEntries(plant);
  if (!entries.length) return '';
  return `<nav class="observation-switch" aria-label="${en ? 'Observations' : '观察记录'}">
    <span class="observation-count">${en ? `${entries.length + 1} observations` : `共 ${entries.length + 1} 次观察`}</span>
    ${['', ...entries.map(entry => entry.slug)].map((slug, i) =>
      `<a href="${link(plant)}${slug ? '/' + esc(slug) : ''}" data-observation-slug="${esc(slug)}" ${slug === (selected?.slug || '') ? 'aria-current="page"' : ''}>${observationNumber(i + 1, en)}</a>`).join('')}
  </nav>`;
}

function renderRecord(main, plant, selected, en, reuseShell, header, body, footer = '') {
  const entries = plant.observations?.length;
  const speciesName = en ? (plant.scientificName || plant.name) : plant.name;
  if (!reuseShell) {
    const album = entries ? `data-first-observation="${esc(plant.id)}" data-album-title="${esc(speciesName)} · ${observationNumber(1, en)}"` : '';
    main.innerHTML = `<div class="detail${en ? ' en-detail' : ''}${entries ? ' has-observations' : ''}" ${album}>${header}<div class="record-content">${body}</div>${footer}</div>`;
  } else {
    main.querySelector('.record-content').innerHTML = body;
    const language = en ? 'en' : 'zh';
    main.querySelector('.detail-hero .video-access').outerHTML = videoAccess(plant, language, selected);
    main.querySelector('.detail-hero .publication-note').outerHTML = publicationNote(plant, language, selected);
    for (const button of main.querySelectorAll('.observation-switch a')) {
      if (button.dataset.observationSlug === (selected?.slug || '')) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
  }
  if (selected || reuseShell) {
    const content = main.querySelector('.record-content');
    if (selected) content.dataset.albumTitle = en ? FieldLanguages.translate(plant.id, selected.visit.title, `observations.${selected.index}.title`) : selected.visit.title;
    else delete content.dataset.albumTitle;
  }
}

function visitContent(plant, selected, translate, taxonomy, sources) {
  const en = Boolean(translate);
  const {visit, slug, index} = selected;
  const t = (value, field) => translate ? translate(value, `observations.${index}.${field}`) : value;
  const title = t(visit.title, 'title');
  const paragraphs = text => (text || '').split(/\n+/).filter(Boolean).map(line => `<p>${esc(line)}</p>`).join('');
  const photos = new Map();
  for (const [i, photo] of (visit.photos || []).entries()) {
    if (photo.image && !photos.has(photo.image)) photos.set(photo.image, t(photo.caption, `photos.${i}.caption`));
  }
  const used = new Set();
  function figure(path) {
    if (!photos.has(path) || used.has(path)) return '';
    used.add(path);
    const caption = photos.get(path);
    return `<figure>${photoButton(path, caption || title)}${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
  }
  const chapters = (visit.chapters || []).map((chapter, i) => {
    const image = figure((chapter.images || []).find(path => photos.has(path) && !used.has(path)));
    return `<article id="chapter-${i+1}" class="story-chapter ${image ? 'with-image' : 'text-only'}">
      <div class="story-copy"><div class="chapter-title"><span>${String(i+1).padStart(2,'0')}</span><h3>${esc(t(chapter.heading, `chapters.${i}.heading`))}</h3></div>
      <div class="chapter-text">${paragraphs(t(chapter.text, `chapters.${i}.text`))}</div></div>
      ${image}</article>`;
  }).join('');
  const remaining = [...photos.keys()].filter(path => !used.has(path));
  const gallery = remaining.map(figure).join('');
  const recordName = en ? (plant.scientificName || plant.name) : plant.name;
  document.title = `${title} · ${recordName} · 一株植物的株`;
  const base = `${link(plant)}/${esc(slug)}`;
  const sections = [['notes', en ? 'Field notes' : '观察笔记', visit.chapters?.length],
    ...(remaining.length ? [['photos', en ? 'Photographs' : '实拍影像', remaining.length]] : []),
    ['taxonomy', en ? 'Taxonomy' : '分类'], ['sources', en ? 'Sources' : '资料来源']];
  return `<nav class="detail-nav" aria-label="${en ? 'Record sections' : '档案章节'}">${sections.map(([id, label, n]) =>
    `<a href="${base}/${id}">${label}${n ? ` <small>${n}</small>` : ''}</a>`).join('')}</nav>
    <div class="detail-columns"><div>
      <section id="notes" class="detail-section return-visit">
        <p class="eyebrow">${en ? 'FIELD NOTES' : 'FIELD NOTES / 观察笔记'}</p>
        <h2>${observationNumber(index + 2, en, true)}</h2>
        ${chapters || `<div class="chapter-text">${paragraphs(t(visit.text, 'text'))}</div>`}
      </section>
      ${gallery ? `<section id="photos" class="detail-section visit-gallery"><p class="eyebrow">${en ? 'IN THE FIELD' : 'IN THE FIELD / 实拍影像'}</p><h2>${en ? 'Field photographs' : '再多看几眼'} <span>${remaining.length}</span></h2><div class="gallery">${gallery}</div></section>` : ''}
      ${taxonomy}${visitCompanions(visit, plant, t, en, slug)}${sources}
    </div></div>`;
}
const searchPlants=plants.map(p=>({...p,searchText:[p.name,p.scientificName,p.id,...(p.originalVideoTitles||[]),p.videoOtherVarieties,...taxonomyRows(p).flat(),...(p.aliases||[]),p.group,...(p.tags||[]),p.summary,...p.chapters.map(c=>c.heading),...visitKeywords(p),...(p.observations||[]).flatMap(o=>[o.title,o.location,o.text,...(o.chapters||[]).flatMap(c=>[c.heading,c.text])])].join(' ')}));
const homeTreeState=new Map();
let homeTreeFilter='';
function rememberHomeTree(){main.querySelectorAll('#results .taxonomy-node').forEach(n=>homeTreeState.set(n.dataset.treeKey,n.open));}
function indexPage() {
  document.title = '植物观察 · 一株植物的株';
  main.innerHTML = `<section class="intro"><div><p class="eyebrow">一份持续生长的自然观察档案</p><h1>从一株植物，<br class="mobile-break">认识一片自然。</h1><p class="intro-text">那些路过、停留、认真看过的植物，都记录在这里。</p></div><div class="intro-overview"><div class="stats"><div><strong>${String(plants.length).padStart(2,'0')}</strong><span>个物种，持续记录中</span></div></div><button id="random-species" class="random-species" ${plants.some(p=>p.id)?'':'disabled'} title="从当前物种档案中随机认识一个">随机认识一个物种 <span aria-hidden="true">↗</span></button></div></section>
  <div class="workspace home-workspace"><aside class="sidebar home-sidebar" id="home-filters" aria-label="分类筛选"><p class="eyebrow">浏览目录</p><h2>按分类筛选</h2><button class="category" data-kingdom=""><span>全部物种</span><span>${plants.length}</span></button>${Home.options(plants,'kingdom').sort((a,b)=>(a.key==='Plantae'?-1:a.key==='Fungi'?0:1)-(b.key==='Plantae'?-1:b.key==='Fungi'?0:1)).map(k=>`<button class="category" data-kingdom="${esc(k.key)}"><span>${esc(k.name)}</span><span>${k.count}</span></button>`).join('')}
  <div class="rank-filter"><label for="group-select">辅助类群 <small>Group</small></label><input type="search" id="group-search" aria-label="查找辅助类群" placeholder="查找辅助类群名称"><select id="group-select" aria-label="按辅助类群筛选"></select></div>
  <div class="rank-filter"><label for="subclass-select">亚纲 <small>Subclass</small></label><input type="search" id="subclass-search" aria-label="查找亚纲" placeholder="查找亚纲名称"><select id="subclass-select" aria-label="按亚纲筛选"></select></div>
  <div class="rank-filter"><label for="order-select">目 <small>Order</small></label><input type="search" id="order-search" aria-label="查找目" placeholder="查找目名称或科学名称"><select id="order-select" aria-label="按目筛选"></select></div>
  <div class="rank-filter"><label for="family-select">科 <small>Family</small></label><input type="search" id="family-search" aria-label="查找科" placeholder="查找科名称或科学名称"><select id="family-select" aria-label="按科筛选"></select></div>
  <div class="rank-filter"><label for="genus-select">属 <small>Genus</small></label><input type="search" id="genus-search" aria-label="查找属" placeholder="查找属名称或科学名称"><select id="genus-select" aria-label="按属筛选"></select></div>
  <a class="full-taxonomy-link" href="#classification">查看完整分类查找 ↗</a><button class="mobile-filter-done" id="filter-done">查看结果</button></aside>
  <section class="catalog" aria-label="首页"><form class="search" role="search"><span aria-hidden="true">⌕</span><label class="sr-only" for="search">搜索名称、学名、科属或观察关键词</label><input id="search" type="search" value="${esc(state.query)}" placeholder="搜索名称、学名、科属或观察关键词…" autocomplete="off"><kbd>/</kbd></form>
  <div class="toolbar"><div><h2 id="result-heading">全部物种</h2><span id="result-count" role="status" aria-live="polite"></span></div><div class="catalog-controls"><div class="view-switch" role="group" aria-label="浏览方式"><button data-view="cards">▦ 图鉴</button><button data-view="tree">☷ 分类树</button></div><button class="mobile-filter-toggle" id="filter-toggle" aria-controls="home-filters" aria-expanded="false">筛选</button></div></div><div id="active-filters" class="active-filters" aria-label="当前筛选条件"></div><div class="sort-line"><label>排序 <select id="archive-sort"><option value="newest">发布时间</option><option value="name">物种名称</option><option value="taxonomy">分类名称</option><option value="count">种收录数</option></select></label><label>顺序 <select id="sort-direction"><option value="asc">升序</option><option value="desc">降序</option></select></label><label class="mobile-layout-control">图鉴 <select id="mobile-layout"><option value="double">双列</option><option value="large">大图</option></select></label></div><div class="filter-line"><label><input type="checkbox" id="drawings" ${state.drawings?'checked':''}> 有手绘记录</label><button id="reset">重置筛选</button></div><div class="view-options"><div id="tree-controls" hidden><button id="home-tree-expand">全部展开</button><button id="home-tree-collapse">全部收起</button></div></div><div id="results"></div>
  <button type="button" id="load-more" aria-controls="results" hidden>继续加载</button>
  <nav id="pagination" class="pagination" aria-label="物种列表分页"><label id="page-size-control">每页 <select id="page-size" aria-label="每页图鉴数量">${[10,20,50].map(n=>`<option value="${n}" ${n===state.pageSize?'selected':''}>${n}</option>`).join('')}</select> 个</label>
    <div id="pagination-buttons" class="pagination-buttons">
      <button type="button" data-step="-1">上一页</button>
      <form class="page-jump"><input name="page" type="text" inputmode="numeric" enterkeyhint="go" autocomplete="off"><span class="page-count"></span><button type="submit">跳转</button></form>
      <span class="single-page" hidden>1 / 1</span>
      <button type="button" data-step="1">下一页</button>
    </div>
  </nav></section></div>`;
  main.querySelector('#random-species').addEventListener('click',()=>{const pool=plants;if(pool.length)location.hash=link(pool[Math.floor(Math.random()*pool.length)]);});
  main.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{state.view=b.dataset.view;results();}));
  main.querySelector('#sort-direction').value=state.sortDirection;main.querySelector('#sort-direction').onchange=e=>{state.sortDirection=e.target.value;state.page=1;results();};
  main.querySelector('#archive-sort').value=state.sort;main.querySelector('#archive-sort').onchange=e=>{state.sort=e.target.value;state.page=1;results();};
  main.querySelector('#mobile-layout').value=state.mobileLayout;main.querySelector('#mobile-layout').onchange=e=>{state.mobileLayout=e.target.value;try{localStorage.setItem('mobile-card-layout',state.mobileLayout);}catch{}results();};
  main.querySelector('#page-size').addEventListener('change',e=>{state.pageSize=Number(e.target.value);state.page=1;results();});
  main.querySelector('#home-tree-expand').addEventListener('click',()=>main.querySelectorAll('#results .taxonomy-node').forEach(n=>n.open=true));
  main.querySelector('#home-tree-collapse').addEventListener('click',()=>main.querySelectorAll('#results .taxonomy-node').forEach(n=>n.open=false));
  main.querySelector('form').addEventListener('submit',e=>e.preventDefault());
  main.querySelector('#search').addEventListener('input',e=>{state.query=e.target.value;state.page=1;results();});
  main.querySelector('#drawings').addEventListener('change',e=>{state.drawings=e.target.checked;state.page=1;results();});
  main.querySelector('#reset').addEventListener('click',()=>{Object.assign(state,{query:'',kingdom:'',group:'',subclass:'',order:'',family:'',genus:'',drawings:false,page:1});main.querySelector('#search').value='';main.querySelector('#drawings').checked=false;main.querySelector('#group-search').value='';main.querySelector('#subclass-search').value='';main.querySelector('#order-search').value='';main.querySelector('#family-search').value='';main.querySelector('#genus-search').value='';results();});
  main.querySelectorAll('[data-kingdom]').forEach(b=>b.addEventListener('click',()=>{state.kingdom=b.dataset.kingdom;state.group='';state.subclass='';state.order='';state.family='';state.genus='';state.page=1;main.querySelector('#group-search').value='';main.querySelector('#subclass-search').value='';main.querySelector('#order-search').value='';main.querySelector('#family-search').value='';main.querySelector('#genus-search').value='';results();}));
  for(const rank of ['group','subclass'])main.querySelector('#'+rank+'-select').addEventListener('change',e=>{state[rank]=e.target.value;if(rank==='group')state.subclass='';state.order=state.family=state.genus='';state.page=1;for(const key of ['subclass','order','family','genus'])if(key!==rank)main.querySelector('#'+key+'-search').value='';results();});
  main.querySelector('#order-select').addEventListener('change',e=>{state.order=e.target.value;state.family='';state.genus='';state.page=1;main.querySelector('#family-search').value='';main.querySelector('#genus-search').value='';results();});
  main.querySelector('#family-select').addEventListener('change',e=>{state.family=e.target.value;state.genus='';main.querySelector('#genus-search').value='';state.page=1;results();});
  main.querySelector('#genus-select').addEventListener('change',e=>{state.genus=e.target.value;state.page=1;results();});
  for(const rank of ['group','subclass','order','family','genus'])main.querySelector('#'+rank+'-search').addEventListener('input',()=>rankOptions(rank));
  main.querySelector('#filter-toggle').addEventListener('click',e=>{const open=e.currentTarget.getAttribute('aria-expanded')!=='true';e.currentTarget.setAttribute('aria-expanded',open);main.querySelector('.home-workspace').classList.toggle('filters-open',open);});
  function closeFilters(){main.querySelector('.home-workspace').classList.remove('filters-open');main.querySelector('#filter-toggle').setAttribute('aria-expanded','false');main.querySelector('#filter-toggle').focus();}
  main.querySelector('#filter-done').addEventListener('click',closeFilters);
  main.querySelector('#home-filters').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeFilters();}});
  const pagination=main.querySelector('#pagination');
  function goToPage(number) {
    const anchor=pagination.querySelector('#pagination-buttons');
    const oldTop=anchor.getBoundingClientRect().top;
    state.firstPage=number;
    state.page=number;
    results();
    // Keep the controls under the pointer even when the last page has fewer rows.
    window.scrollBy({top:anchor.getBoundingClientRect().top-oldTop,behavior:'instant'});
  }
  pagination.addEventListener('click',e=>{
    const button=e.target.closest('[data-step]');
    if(button && !button.disabled)goToPage(state.page+Number(button.dataset.step));
  });
  main.querySelector('#load-more').addEventListener('click',()=>{
    const grid=main.querySelector('#results .cards');
    const firstNew=grid.children.length;
    const oldScroll=window.scrollY;
    state.page+=1;
    results(true);
    grid.children[firstNew]?.focus({preventScroll:true});
    window.scrollTo({top:oldScroll,behavior:'instant'});
  });
  pagination.addEventListener('focusin',e=>{
    if(e.target.name==='page')e.target.select();
  });
  pagination.addEventListener('submit',e=>{
    e.preventDefault();
    const input=e.target.elements.page;
    const number=Number(input.value);
    const last=Number(e.target.dataset.total);
    if(!/^[0-9]+$/.test(input.value) || number<1 || number>last) {
      input.setCustomValidity(`请输入 1 至 ${last} 之间的整数页码。`);
      input.reportValidity();
      input.setCustomValidity('');
      input.select();
      return;
    }
    goToPage(number);
  });
  main.querySelector('#active-filters').addEventListener('click',e=>{const b=e.target.closest('[data-clear]');if(!b)return;const key=b.dataset.clear;state[key]='';if(key==='kingdom')state.group=state.subclass=state.order=state.family=state.genus='';if(key==='group')state.subclass=state.order=state.family=state.genus='';if(key==='subclass')state.order=state.family=state.genus='';if(key==='order')state.family=state.genus='';if(key==='family')state.genus='';state.page=1;main.querySelector('#group-search').value='';main.querySelector('#subclass-search').value='';main.querySelector('#order-search').value='';main.querySelector('#family-search').value='';main.querySelector('#genus-search').value='';results();});
  results();
}
function rankOptions(rank) {
  const base=rank==='group'?Home.byKingdom(plants,state):rank==='subclass'?Home.byGroup(plants,state):rank==='order'?Home.bySubclass(plants,state):rank==='family'?Home.byOrder(plants,state):Home.byFamily(plants,state);
  const options=Home.options(base,rank);const query=main.querySelector('#'+rank+'-search').value.trim().toLocaleLowerCase();
  const select=main.querySelector('#'+rank+'-select');const matches=options.filter(o=>o.key===state[rank]||[o.name,o.latin].join(' ').toLocaleLowerCase().includes(query));
  select.innerHTML=`<option value="">全部${rank==='group'?'类群':rank==='subclass'?'亚纲':rank==='order'?'目':rank==='family'?'科':'属'}（${options.length}）</option>${matches.map(o=>`<option value="${esc(o.key)}">${esc(o.name)} · ${o.count}</option>`).join('')}${query&&!matches.length?'<option disabled>没有匹配项</option>':''}`;select.value=state[rank];
}
function catalogCard(p) {
  const result = companionResult(p, state.query);
  return `<a class="plant-card" href="${result.href}"><div class="card-image"><img src="${esc(p.cover)}" alt="${esc(p.name)}实拍" loading="lazy"><span class="image-label">${esc(p.group)}</span>${p.drawings.length?'<span class="drawing-label">附手绘</span>':''}</div><div class="card-body">${result.hint}<p class="card-family">${[p.orderName,p.family,p.genus].filter(Boolean).map(esc).join(' <span>/</span> ')}</p><h3>${esc(p.name)}<span aria-hidden="true">↗</span></h3><p class="latin">${scientificLabel(p)}</p><p class="card-description">${esc(p.summary)}</p><div class="tags">${p.tags.map(t=>`<span>${esc(t)}</span>`).join('')}</div></div></a>`;
}
function results(append=false) {
  rememberHomeTree();
  const filterKey=JSON.stringify([state.query,state.kingdom,state.group,state.subclass,state.order,state.family,state.genus,state.drawings]);
  if(filterKey!==homeTreeFilter){homeTreeState.clear();homeTreeFilter=filterKey;}
  rankOptions('group');rankOptions('subclass');rankOptions('order');rankOptions('family');rankOptions('genus');
  const filtered=Catalog.sort(Home.filter(searchPlants,state),state.sort,state.sortDirection,state.genus?'species':state.family?'genus':'family');const page=Home.page(filtered,state.page,state.pageSize);state.page=page.current;
  state.firstPage=Math.min(state.firstPage,page.current);
  const labels=[['kingdom','界',Home.options(plants,'kingdom')],['group','辅助类群',Home.options(plants,'group')],['subclass','亚纲',Home.options(plants,'subclass')],['order','目',Home.options(plants,'order')],['family','科',Home.options(plants,'family')],['genus','属',Home.options(plants,'genus')]].map(([key,rank,options])=>({key,rank,item:options.find(o=>o.key===state[key])})).filter(x=>x.item);
  main.querySelector('#result-heading').textContent=labels.length?labels[labels.length-1].item.name:'全部物种';
  main.querySelector('#result-count').textContent=`${filtered.length} / ${plants.length} 个档案`;
  main.querySelector('#active-filters').innerHTML=labels.map(x=>`<button data-clear="${x.key}" aria-label="取消${x.rank}筛选：${esc(x.item.name)}">${x.rank} · ${esc(x.item.name)} <span aria-hidden="true">×</span></button>`).join('');
  main.querySelectorAll('[data-kingdom]').forEach(b=>{const active=b.dataset.kingdom===state.kingdom;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);});
  const container=main.querySelector('#results');
  main.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===state.view;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);});
  main.querySelector('#page-size-control').hidden=state.view!=='cards';
  main.querySelector('#tree-controls').hidden=state.view!=='tree';
  main.querySelector('#pagination').hidden=state.view==='tree';
  const more=main.querySelector('#load-more');
  const nextCount=Math.min(state.pageSize,page.total-page.end);
  more.hidden=state.view!=='cards' || nextCount===0;
  more.textContent=`继续加载 ${nextCount} 个图鉴`;
  if(state.view==='tree'){container.innerHTML=filtered.length?taxonomyTree(filtered,state.genus?8:state.family?7:state.order?6:state.subclass?5:state.kingdom?2:1,state.query,state,state.sort,state.sortDirection):'<div class="empty">没有找到相符的记录，试试其它关键词或重置筛选。</div>';container.querySelectorAll('.taxonomy-node').forEach(n=>{if(homeTreeState.has(n.dataset.treeKey))n.open=homeTreeState.get(n.dataset.treeKey);});return;}
  if(append) {
    container.querySelector('.cards').insertAdjacentHTML('beforeend',page.items.map(catalogCard).join(''));
  } else if(page.total) {
    const visible=filtered.slice((state.firstPage-1)*state.pageSize,page.end);
    container.innerHTML=`<div class="cards mobile-${state.mobileLayout}">${visible.map(catalogCard).join('')}</div>`;
  } else {
    container.innerHTML='<div class="empty"><h3>没有找到相符的记录</h3><p>试试名称、科属或观察关键词，也可以重置筛选。</p></div>';
  }
  const controls=main.querySelector('#pagination-buttons');
  controls.hidden=!page.total;
  controls.querySelector('[data-step="-1"]').disabled=page.current===1;
  controls.querySelector('[data-step="1"]').disabled=page.current===page.totalPages;
  controls.querySelector('.single-page').hidden=page.totalPages>1;
  const jump=controls.querySelector('.page-jump');
  jump.hidden=page.totalPages===1;
  jump.dataset.total=page.totalPages;
  jump.elements.page.value=page.current;
  jump.elements.page.setAttribute('aria-label',`跳转页码，共 ${page.totalPages} 页`);
  jump.querySelector('.page-count').textContent=`/ ${page.totalPages}`;
}
function detailPage(id, selected, reuseShell = false) {
  const canonical=window.LIBRARY.legacyAliases?.[id]||id;
  const p = plants.find(p => p.id === canonical);
  if (!p) { document.title = '档案未找到 · 植物观察'; main.innerHTML = '<div class="empty"><h1>这份档案还没有收录</h1><a href="#">返回首页</a></div>'; return; }
  const aliases=p.aliases.filter(a=>![p.name,p.scientificName,p.speciesLatin,p.genusLatin].includes(a));
  const used = new Set([p.cover, ...p.chapters.map(c=>c.image)]);
  const photos = (p.photos || []).filter(photo => { if (!photo.image || used.has(photo.image)) return false; used.add(photo.image); return true; });
  const paragraphs = text => String(text || '').split(/\n+/).filter(Boolean).map(t=>`<p>${esc(t)}</p>`).join('');
  document.title = `${p.name} · 一株植物的株`;
  const sourceVideo = selected ? selected.visit.video : p.video;
  const sources = `<section id="sources" class="detail-section"><p class="eyebrow">SOURCE / 资料来源</p><h2>从记录到档案</h2><h3>分类来源</h3>${taxonomyCitation(p)}${!selected && p.references?.length?`<h3>文稿引用与核对资料</h3><ol class="references">${p.references.map(r=>`<li>${r.url && /^https?:\/\//i.test(r.url)?`<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)} ↗</a>`:esc(r.title)}${r.author||r.year?`<span>${[r.author,r.year].filter(Boolean).map(esc).join(' · ')}</span>`:''}</li>`).join('')}</ol>`:''}<h3>素材来源</h3><p>${selected ? '' : esc(p.sourceText)}${sourceVideo && /^https?:\/\//i.test(sourceVideo)?`<a data-video-archive="${esc(p.id)}" data-video-position="资料来源" href="${esc(sourceVideo)}" target="_blank" rel="noopener noreferrer">${selected ? '观看本次游记视频 ↗' : videoLinkLabel(p)}</a>`:""}</p></section>`;
  const header = `<a class="back" href="#">← 返回首页</a><p class="breadcrumb">${detailBreadcrumb(p)}</p>
  <section class="detail-hero"><div class="detail-cover">${p.cover?photoButton(p.cover,p.coverCaption||`${p.name} · 实拍影像`):''}</div><div class="detail-heading"><div class="heading-top"><div><p class="eyebrow">${p.rank==='genus'?'属级观察档案':'物种观察档案'} · ${esc(p.archiveId||p.id)}</p><h1>${esc(p.name)}</h1></div>${videoAccess(p, 'zh', selected)}</div><p class="scientific">${scientificLabel(p)}</p><p class="class-group">类群 · ${esc(p.group)}${['cultivar','horticultural-hybrid'].includes(p.rank)?' · '+horticulturalLabel(p):''}</p><p class="detail-summary">${esc(p.summary)}</p>${activityLink(p, 'zh')}${publicationNote(p, 'zh', selected)}${p.relatedPlants?.length?`<p class="companion-shortcut">本期另有 ${p.relatedPlants.length} 个${p.video&&!isBilibiliProfile(p)?'同片对象':'观察对象'} · <a href="#plant/${p.id}/companions">${p.video&&!isBilibiliProfile(p)?'查看同片记录':'查看同篇观察'} ↗</a></p>`:''}<dl>${[['目',p.orderName,p.orderLatin],['科',p.family,p.familyLatin],['属',p.genus,p.genusLatin]].filter(([,cn,latin])=>cn||latin).map(([rank,cn,latin])=>`<div><dt>${rank}</dt><dd><span>${esc(cn)}</span>${latin?`<span class="taxon-latin">${esc(latin)}</span>`:''}</dd></div>`).join('')}${aliases.length?`<div><dt>常用名 / 别名</dt><dd>${aliases.map(esc).join('、')}</dd></div>`:''}</dl></div></section>${observationSwitch(p, selected, false)}`;
  const body = selected ? visitContent(p, selected, null, taxonomySection(p), sources) : `<nav class="detail-nav" aria-label="档案章节"><a href="#plant/${p.id}/notes">观察笔记 <small>${p.chapters.length}</small></a>${photos.length?`<a href="#plant/${p.id}/photos">实拍影像 <small>${photos.length}</small></a>`:''}${p.drawings.length?`<a href="#plant/${p.id}/drawings">自然手绘 <small>${p.drawings.length}</small></a>`:''}<a href="#plant/${p.id}/taxonomy">分类</a><a href="#plant/${p.id}/sources">资料来源</a></nav>
  <div class="detail-columns"><div><section id="notes" class="detail-section"><p class="eyebrow">FIELD NOTES / 观察笔记</p><h2>${p.observations.length?'第一次记录':'一起认识它'}</h2>${p.contentStatus==='preparing'?'<p class="preparing-notes">观察笔记正在整理。</p>':''}${p.chapters.map((c,i)=>`<article class="story-chapter ${c.image ? 'with-image' : 'text-only'}"><div class="story-copy"><div class="chapter-title"><span>${String(i+1).padStart(2,'0')}</span><h3>${esc(c.heading)}</h3></div><div class="chapter-text">${paragraphs(c.text)}</div></div>${c.image?`<figure>${photoButton(c.image, c.caption || `${p.name} · ${c.heading}`)}${c.caption?`<figcaption>${esc(c.caption)}</figcaption>`:''}</figure>`:''}</article>`).join('')}</section>
  ${photos.length?`<section id="photos" class="detail-section"><p class="eyebrow">IN THE FIELD / 实拍影像</p><h2>再多看几眼 <span>${photos.length}</span></h2><div class="gallery">${photos.map(photo=>`<figure>${photoButton(photo.image,photo.caption||p.name)}${photo.caption?`<figcaption>${esc(photo.caption)}</figcaption>`:''}</figure>`).join('')}</div></section>`:''}
  ${p.drawings.length?`<section id="drawings" class="detail-section"><p class="eyebrow">NATURE SKETCHES / 自然手绘</p><h2>用画笔，再认识一次</h2><div class="sketches">${p.drawings.map((d,i)=>`<figure>${photoButton(d.image,d.caption || `${p.name} · 手绘 ${i+1}`)}${d.caption?`<figcaption>${esc(d.caption)}</figcaption>`:''}</figure>`).join('')}</div></section>`:''}
  ${taxonomySection(p)}${companionSection(p)}
  ${sources}</div>
  </div>`;
  const footer = `<section class="more"><h2>继续认识身边的自然</h2><div>${Catalog.recommendations(plants,p).map(x=>`<a href="${link(x)}">${x.cover?`<img src="${esc(x.cover)}" alt="${esc(x.name)}" loading="lazy">`:''}<span>${esc(x.name)}<small>${esc(x.family)}</small></span><span aria-hidden="true">↗</span></a>`).join('')}</div></section>`;
  renderRecord(main, p, selected, false, reuseShell, header, body, footer);
  main.querySelectorAll('.story-chapter').forEach((el,i)=>el.id=`chapter-${i+1}`);

}

function classificationPage() {
  document.title = '分类查找 · 一株植物的株';
  main.innerHTML = `<section class="classification-intro classification-compact"><p class="eyebrow">CLASSIFICATION / 分类查找</p></section>
  <section class="classification-database database-compact" aria-label="物种分类数据库"><p>目前收录 ${plants.length} 个物种档案：${plants.filter(p=>p.kingdom!=='真菌界').length} 种植物、${plants.filter(p=>p.kingdom==='真菌界').length} 种真菌。</p><form class="search" role="search"><span aria-hidden="true">⌕</span><label class="sr-only" for="taxonomy-search">搜索分类数据库</label><input id="taxonomy-search" type="search" placeholder="搜索中文名、科学名称或任意分类等级…" autocomplete="off"></form><div class="database-actions"><span id="taxonomy-count" role="status" aria-live="polite"></span><button id="expand-taxonomy">全部展开</button><button id="collapse-taxonomy">全部收起</button><a href="taxonomy.json" download>下载 JSON</a><a href="plant-taxonomy.sqlite" download>下载 SQLite</a><a href="plant-taxonomy.csv" download>下载 CSV</a></div><div id="taxonomy-results"></div></section><section class="classification-source"><p>采用英国皇家植物园邱园 <a href="https://powo.science.kew.org/about-wcvp" target="_blank" rel="noopener noreferrer">POWO / WCVP</a> 的植物分类记录；真菌采用 <a href="https://www.speciesfungorum.org/" target="_blank" rel="noopener noreferrer">Species Fungorum</a>；海葡萄等藻类记录参考 <a href="https://www.marinespecies.org/" target="_blank" rel="noopener noreferrer">WoRMS</a> / <a href="https://www.algaebase.org/" target="_blank" rel="noopener noreferrer">AlgaeBase</a>。</p><p>界、门、纲、亚纲、目、科、属、种，按所链接记录保留科学名称和等级。中文名称是辅助对照；另补充类群作为辅助。</p></section>`;
  const input=main.querySelector('#taxonomy-search');
  function renderDatabase(){const terms=input.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);const items=plants.filter(p=>terms.every(t=>[p.name,p.scientificName,p.group,p.id,...p.aliases,...(p.originalVideoTitles||[]),p.videoOtherVarieties,...visitKeywords(p),...taxonomyRows(p).flat()].join(' ').toLocaleLowerCase().includes(t)));main.querySelector('#taxonomy-count').textContent=`${items.length} / ${plants.length} 个物种档案`;main.querySelector('#taxonomy-results').innerHTML=items.length?taxonomyTree(items,1,input.value):'<p class="empty">没有找到匹配的物种，试试名称或科属。</p>';}
  main.querySelector('form').addEventListener('submit',e=>e.preventDefault());input.addEventListener('input',renderDatabase);
  main.querySelector('#expand-taxonomy').addEventListener('click',()=>main.querySelectorAll('.taxonomy-node').forEach(n=>n.open=true));main.querySelector('#collapse-taxonomy').addEventListener('click',()=>main.querySelectorAll('.taxonomy-node').forEach(n=>n.open=false));renderDatabase();
}
function statisticsPage(en=false) {
  document.title = en?'Visitor statistics · 一株植物的株':'访问数据统计 · 一株植物的株';
  main.innerHTML = en ? `<section class="statistics-page" aria-labelledby="statistics-title">
    <a class="statistics-back" href="#">← Species index</a>
    <div class="statistics-heading"><div><p class="eyebrow">VISITOR STATISTICS</p><h1 id="statistics-title">What are people exploring?</h1></div>
    <a class="statistics-open" href="https://cloud.umami.is/analytics/us/share/PVKBx7aokbYPgAo7?locale=en" target="_blank" rel="noopener noreferrer">Open dashboard ↗</a></div>
    <p class="statistics-note">Explore visits, page views and trends in our public Umami dashboard. Choose a period in the dashboard to change the dates.</p>
    <div class="statistics-tabs" role="group" aria-label="Statistics category"><button type="button" data-statistics="overview" aria-pressed="true">Overview</button><button type="button" data-statistics="species" aria-pressed="false">Species views</button><button type="button" data-statistics="graphs" aria-pressed="false">Chart selections</button><button type="button" data-statistics="videos" aria-pressed="false">Video clicks</button><button type="button" data-statistics="defaults" aria-pressed="false">Default chart opens</button></div>
    <iframe class="statistics-frame" src="https://cloud.umami.is/analytics/us/share/PVKBx7aokbYPgAo7?locale=en" title="Public visitor statistics" referrerpolicy="strict-origin-when-cross-origin"></iframe>
    <p class="statistics-note">If the dashboard does not appear, use the link above to open it separately. Local previews are excluded.</p>
    <details class="statistics-guide"><summary>How to read the rankings</summary><p>Species views count visits to a record. Moving between sections of the same record counts once. Chart selections count charts a visitor chooses; the chart that opens by default is counted separately. Video clicks count visits to the video link. Playback and QR scans are not measured here.</p><p>Species and chart event names use the original Chinese labels across both editions.</p></details>
    <details class="statistics-guide"><summary>Dashboard terms</summary><p>Visitors (访客), Visits (访问次数), Views (浏览量), Bounce rate (跳出率) and Visit duration (访问时长).</p></details></section>` : `<section class="statistics-page" aria-labelledby="statistics-title">
    <a class="statistics-back" href="#">← 返回首页</a>
    <div class="statistics-heading"><div><p class="eyebrow">VISITS / 访问数据统计</p><h1 id="statistics-title">看看大家的足迹</h1></div><a class="statistics-open" href="https://cloud.umami.is/analytics/us/share/PVKBx7aokbYPgAo7?locale=zh-CN" target="_blank" rel="noopener noreferrer">单独打开统计面板 ↗</a></div>
    <p class="statistics-note">访客数、浏览量与访问趋势，由 Umami 提供。面板默认使用简体中文，可在面板中选择统计时间。</p>
    <div class="statistics-tabs" role="group" aria-label="统计类别"><button type="button" data-statistics="overview" aria-pressed="true">访问概览</button><button type="button" data-statistics="species" aria-pressed="false">物种浏览</button><button type="button" data-statistics="graphs" aria-pressed="false">图谱切换</button><button type="button" data-statistics="videos" aria-pressed="false">视频点击</button><button type="button" data-statistics="defaults" aria-pressed="false">默认图谱（参考）</button></div>
    <iframe class="statistics-frame" src="https://cloud.umami.is/analytics/us/share/PVKBx7aokbYPgAo7?locale=zh-CN" title="一株植物的株公开访问统计" referrerpolicy="strict-origin-when-cross-origin"></iframe>
    <p class="statistics-note">若面板未能显示，可使用上方链接单独打开。统计从接入后开始记录，本地预览不计入。</p>
    <details class="statistics-guide"><summary>怎么看内容排行？</summary><p>上方按钮已按事件名称筛选：<strong>物种浏览｜</strong>看物种人气，<strong>图谱切换｜</strong>看主动选择的图谱，<strong>视频点击｜</strong>看视频入口点击。名称后直接显示中文物种名或图谱名。</p><p><strong>图谱默认｜</strong>单独记录默认打开的图谱，不与主动选择混算。同一物种内切换栏目不重复计入物种浏览；离开后再次进入或刷新会计为新一次浏览。视频点击不等于实际播放，外部扫码不计入。</p></details>
    <details class="statistics-guide"><summary>统计名词中英文对照</summary><p>访客（Visitors） · 访问次数（Visits） · 浏览量（Views） · 跳出率（Bounce rate） · 平均访问时长（Visit duration）</p><p>事件 / 行为类别（Events） · 筛选器（Filter） · 网页（Pages） · 来源（Sources） · 浏览器（Browsers） · 设备（Devices） · 位置（Location）</p><p>备注（Notes，部分面板显示为 label.notes）</p></details>
  </section>`;
  const locale=en?'en':'zh-CN';
  const share = 'https://cloud.umami.is/analytics/us/share/PVKBx7aokbYPgAo7?locale='+locale;
  const eventShare = 'https://cloud.umami.is/analytics/us/share/PVKBx7aokbYPgAo7/events';
  const prefixes = {species:'物种浏览｜',graphs:'图谱切换｜',videos:'视频点击｜',defaults:'图谱默认｜'};
  main.querySelectorAll('[data-statistics]').forEach(button => button.addEventListener('click',()=>{
    if (button.getAttribute('aria-pressed') === 'true') return;
    const key = button.dataset.statistics;
    const url = key === 'overview' ? share : eventShare+'?locale='+locale+'&event='+encodeURIComponent('c.'+prefixes[key]);
    main.querySelector('.statistics-frame').src = url;
    main.querySelector('.statistics-frame').title = (en?'Public statistics · ':'公开访问统计 · ')+button.textContent;
    main.querySelector('.statistics-open').href = url;
    main.querySelectorAll('[data-statistics]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  }));
}
function atlasPage(en=false) {
  document.title = en?'Interactive atlas · 一株植物的株':'图谱 · 一株植物的株';
  main.innerHTML = `<iframe id="atlas-frame" class="atlas-frame" src="atlas/index.html?lang=${en?'en':'zh'}" title="${en?'Interactive species atlas':'物种分类图谱与碰撞漫游'}" allow="fullscreen" allowfullscreen></iframe>`;
}
window.addEventListener('message', event => {
  const frame = document.getElementById('atlas-frame');
  if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin || event.data?.type !== 'atlas-height') return;
  const height = Number(event.data.height);
  if (Number.isFinite(height) && height >= 400 && height <= 12000) frame.style.height = Math.ceil(height) + 'px';
});
let currentId, currentVisitSlug, observedSwitch, switchObserver;
function trackObservationSwitch(bar) {
  if (bar === observedSwitch) return;
  switchObserver?.disconnect();
  observedSwitch = bar;
  if (!bar) return;
  const setHeight = () => bar.parentElement.style.setProperty('--observation-switch-height', `${bar.getBoundingClientRect().height}px`);
  setHeight();
  switchObserver = new ResizeObserver(setHeight);
  switchObserver.observe(bar);
}
function route(options) {
  rememberHomeTree();
  const en=FieldLanguages.updateShell();
  if (location.hash === '#main') { main.focus({preventScroll:true}); return; }
  const parts = location.hash.slice(1).split('/');
  if(en&&!['statistics','atlas'].includes(parts[0])&&!FieldLanguages.ready(main,route))return;
  if (parts[0] !== 'plant') {
    trackObservationSwitch(null);
    window.AtlasAnalytics?.leaveSpecies();
  }
  document.querySelector('.nav-index').classList.toggle('current',!['classification','atlas','statistics'].includes(parts[0]));
  document.querySelector('.nav-classification').classList.toggle('current',parts[0] === 'classification');
  document.querySelector('.nav-atlas').classList.toggle('current',parts[0] === 'atlas');
  document.body.classList.toggle('atlas-page',parts[0] === 'atlas');
  if (['statistics','atlas','classification'].includes(parts[0])) {
    currentId=null;
    if(parts[0]==='statistics')statisticsPage(en);
    else if(parts[0]==='atlas')atlasPage(en);
    else if(en&&window.EnglishClassification)window.EnglishClassification.render(main,plants);
    else classificationPage();
    window.scrollTo(0,0);
    if(parts[0]==='statistics')main.focus({preventScroll:true});
    return;
  }
  if (parts[0] === 'plant') {
    let id; try { id = decodeURIComponent(parts[1] || ''); } catch { id = ''; }
    const canonical=window.LIBRARY.legacyAliases?.[id];
    if(canonical){location.replace('#plant/'+encodeURIComponent(canonical)+(parts[2]?'/'+parts[2]:''));return;}
    const plant = plants.find(p => p.id === id);
    const section = parts[2] === 'chapters' ? 'notes' : parts[2];
    const entries = plant ? Catalog.visitEntries(plant) : [];
    const selected = section === 'observations' ? entries[entries.length-1]
      : entries.find(entry => section === entry.slug || section === entry.slug+'-companions');
    const sameRecord = currentId === id;
    const changed = !sameRecord || currentVisitSlug !== selected?.slug;
    if (changed) {
      if(en) FieldLanguages.detail(main, plant, selected, sameRecord); else detailPage(id, selected, sameRecord);
      trackObservationSwitch(main.querySelector('.observation-switch'));
      currentId = id;
      currentVisitSlug = selected?.slug;
      if (!sameRecord) main.focus({preventScroll:true});
    }
    window.AtlasAnalytics?.species(id);
    if (options?.switchObservation) return;
    if (section) {
      let targetId = section;
      if (selected && section !== selected.slug+'-companions') {
        targetId = parts[3] && parts[3] !== 'observations' ? parts[3] : 'notes';
      }
      const target = document.getElementById(targetId);
      if (target) target.scrollIntoView({behavior: changed || selected ? 'instant' : 'smooth'});
      else if (changed) window.scrollTo({top:0,behavior:'instant'});
    } else window.scrollTo({top:0,behavior:'instant'});
  } else {
    currentId=null;
    if(en)FieldLanguages.index(main,plants); else indexPage();
    window.scrollTo(0,0);
  }
}
document.addEventListener('keydown', e => { if (e.key === '/' && !['INPUT','TEXTAREA'].includes(document.activeElement.tagName) && document.querySelector('#search')) { e.preventDefault(); document.querySelector('#search').focus(); } });
window.addEventListener('hashchange', route);
main.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const switchLink = event.target.closest('.observation-switch a');
  if (switchLink) {
    event.preventDefault();
    if (switchLink.hash !== location.hash) {
      history.pushState(null, '', switchLink.href);
      route({switchObservation: true});
    }
    return;
  }
  const anchor = event.target.closest('.detail-nav a');
  if (anchor && anchor.hash === location.hash) {
    event.preventDefault();
    route();
  }
});
route();
if (['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
  const editorLink = document.createElement('a');
  editorLink.href = '/editor';
  editorLink.textContent = document.documentElement.lang==='en'?'Local editor (中文) ↗':'本地编辑 ↗';
  (document.querySelector('.footer-links') || document.querySelector('footer')).append(editorLink);
}
