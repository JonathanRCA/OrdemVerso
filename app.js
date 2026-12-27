const STORAGE_KEY = "ordemverso-library-v1";
const THEME_KEY = "ordemverso-theme";
function safeStorageGet(key){try{return localStorage.getItem(key)}catch(error){console.warn("Armazenamento local indisponível:",error);return null}}
function safeStorageSet(key,value){try{localStorage.setItem(key,value);return true}catch(error){console.warn("Não foi possível salvar os dados localmente:",error);return false}}
function safeStorageRemove(key){try{localStorage.removeItem(key)}catch(error){console.warn("Não foi possível limpar o armazenamento local:",error)}}
const SUPABASE_URL = "https://xqnxubivpoxtcstrwxcr.supabase.co";
const SUPABASE_KEY = "sb_publishable_FC6W9PpIgllYL2QAw47-_w_ReKxjxOI";
let supabase = null;
let supabaseLoadPromise = null;
async function ensureSupabase(){
  if(supabase) return supabase;
  if(!supabaseLoadPromise){
    supabaseLoadPromise = new Promise((resolve,reject)=>{
      if(window.supabase?.createClient){resolve();return}
      const script=document.createElement("script");
      script.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
      script.async=true;
      script.onload=resolve;
      script.onerror=()=>reject(new Error("Não foi possível carregar o serviço de sincronização."));
      document.head.appendChild(script);
    }).then(()=>{
      if(!window.supabase?.createClient) throw new Error("Biblioteca de sincronização indisponível.");
      supabase=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
      return supabase;
    }).catch(error=>{supabaseLoadPromise=null;throw error});
  }
  return await supabaseLoadPromise;
}
let currentUser = null;
let cloudReady = false;
let cloudSaving = Promise.resolve();
const starterItems = [];
let items = loadItems();
let activeView = "library";
let quickStatus = "Todos";
let activeGuideId = window.ORDER_GUIDES?.[0]?.id || null;
let orderChecks = loadOrderChecks();
function loadOrderChecks(){try{const value=JSON.parse(safeStorageGet("ordemverso-order-checks")||"{}");return value&&typeof value==="object"&&!Array.isArray(value)?value:{}}catch{return {}}}
function saveOrderChecks(){
  safeStorageSet("ordemverso-order-checks",JSON.stringify(orderChecks));
  if(!currentUser||!cloudReady||!supabase)return;
  const userId=currentUser.id;
  const rows=Object.entries(orderChecks).map(([key,completed])=>{
    const separator=key.lastIndexOf("-");
    const guideId=key.slice(0,separator);
    const entryIndex=Number(key.slice(separator+1));
    return guideId&&Number.isInteger(entryIndex)&&entryIndex>=0?{user_id:userId,guide_id:guideId,entry_index:entryIndex,completed:!!completed}:null;
  }).filter(Boolean);
  if(!rows.length)return;
  cloudSaving=cloudSaving.then(async()=>{
    const {error}=await supabase.from("guide_progress").upsert(rows,{onConflict:"user_id,guide_id,entry_index"});
    if(error)throw error;
  }).catch(error=>console.error("Cloud guide progress:",error));
}
const $ = (id) => document.getElementById(id);
function loadItems(){try{const saved=safeStorageGet(STORAGE_KEY);const parsed=saved?JSON.parse(saved):[];if(!Array.isArray(parsed))return [];return parsed.filter(item=>item&&typeof item==="object"&&item.id!=null&&typeof item.title==="string"&&!String(item.id).startsWith("seed-"))}catch{return []}}
function save(){
  safeStorageSet(STORAGE_KEY,JSON.stringify(items));
  render();
  if(currentUser&&cloudReady&&supabase){
    const userId=currentUser.id;
    const snapshot=items.map(item=>({user_id:userId,client_id:String(item.id),title:item.title,type:item.type,universe:item.universe||"",author:item.author||"",status:item.status,progress:Math.max(0,Number(item.progress)||0),total:Math.max(0,Number(item.total)||0),description:item.description||"",link:item.link||"",favorite:!!item.favorite,cover_url:item.cover_url||"",created:Number(item.created)||Date.now()}));
    cloudSaving=cloudSaving.then(async()=>{
      if(!snapshot.length)return;
      const {error}=await supabase.from("library_items").upsert(snapshot,{onConflict:"user_id,client_id"});
      if(error)throw error;
    }).catch(error=>console.error("Cloud save:",error));
  }
}
function escapeHTML(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function safeHttpUrl(value=""){try{const u=new URL(String(value),location.href); if(u.protocol==="https:"||u.protocol==="http:") return u.href;}catch{} return "";}
function slugify(value=""){return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80)||"obra";}
function workId(item){return item?.id?String(item.id):slugify(item?.title||"obra");}
function progressPercent(item){if(item.total>0)return Math.min(100,Math.round(item.progress/item.total*100));return item.status==="Concluído"?100:0}
function renderStats(){
  $("stat-total").textContent=items.length;
  $("stat-done").textContent=items.filter(x=>x.status==="Concluído").length;
  $("stat-progress").textContent=items.filter(x=>x.status==="Em andamento").length;
  $("stat-planned").textContent=items.filter(x=>x.status==="Quero começar").length;
  $("count-hq").textContent=items.filter(x=>x.type==="HQ").length;
  $("count-manga").textContent=items.filter(x=>x.type==="Mangá").length;
  $("count-anime").textContent=items.filter(x=>x.type==="Anime").length;
  $("count-novel").textContent=items.filter(x=>x.type==="Novel"||x.type==="Novel chinesa").length;
  if($("count-chinese-novel"))$("count-chinese-novel").textContent=items.filter(x=>x.type==="Novel chinesa").length;
}
function getVisibleItems(){
  const query=$("search-input").value.trim().toLocaleLowerCase("pt-BR");
  const type=$("type-filter").value,status=$("status-filter").value,sort=$("sort-filter").value;
  let result=items.filter(item=>{
    const matches=[item.title,item.universe,item.author].join(" ").toLocaleLowerCase("pt-BR").includes(query);
    return matches&&(type==="Todos"||item.type===type)&&(status==="Todos"||item.status===status)&&(quickStatus==="Todos"||item.status===quickStatus)&&(activeView!=="favorites"||item.favorite);
  });
  if(activeView==="discover")result=result.filter(x=>x.status==="Quero começar");
  if(sort==="az")result.sort((a,b)=>a.title.localeCompare(b.title,"pt-BR"));
  else if(sort==="progress")result.sort((a,b)=>progressPercent(b)-progressPercent(a));
  else result.sort((a,b)=>b.created-a.created);
  return result;
}
let libraryCoverLookupRunning=false;
function ensureLibraryCovers(){
  if(libraryCoverLookupRunning)return;
  const pending=items.filter(item=>!item.cover_url&&!item._coverLookupDone).slice(0,30);
  if(!pending.length)return;
  libraryCoverLookupRunning=true;
  pending.forEach(item=>item._coverLookupDone=true);
  const lookup=pending.map(item=>({...item,cover:""}));
  let changed=false;
  ensureRealCovers(lookup,()=>{
    lookup.forEach(found=>{
      if(found.cover){
        const original=items.find(item=>item.id===found.id);
        if(original&&!original.cover_url){original.cover_url=found.cover;changed=true}
      }
    });
    if(changed){
      try{localStorage.setItem(STORAGE_KEY,JSON.stringify(items))}catch{}
      renderCards();
    }
  }).then(()=>{
    libraryCoverLookupRunning=false;
    if(changed)save();
    const stillMissing=items.some(item=>!item.cover_url&&!item._coverLookupDone);
    if(stillMissing)ensureLibraryCovers();
  }).catch(error=>{libraryCoverLookupRunning=false;console.warn("Busca de capas da biblioteca:",error)});
}
function renderCards(){
  ensureLibraryCovers();
  const list=getVisibleItems();$("title-grid").innerHTML=list.map(item=>{
    const percent=progressPercent(item),kind=item.type==="HQ"?"cover-hq":item.type==="Mangá"?"cover-manga":item.type==="Novel"?"cover-gold":"cover-anime";
    const statusClass=item.status==="Concluído"?"done":item.status==="Em andamento"?"progress":"";
    const progressText=item.total>0?item.progress+" / "+item.total:(item.status==="Concluído"?"Finalizado":item.progress+" registrados");
    return `<article class="title-card"><div class="cover ${kind}">${item.cover_url?`<img src="${escapeHTML(item.cover_url)}" alt="Capa de ${escapeHTML(item.title)}" loading="lazy" referrerpolicy="no-referrer">`:`<div class="cover-word">${escapeHTML(item.title)}</div>`}<span class="cover-tag">${escapeHTML(item.type.toUpperCase())}</span></div><div class="card-content"><div class="card-top"><h3 class="card-title">${escapeHTML(item.title)}</h3><button class="favorite-btn ${item.favorite?"active":""}" data-favorite="${item.id}" title="Favoritar">${item.favorite?"♥":"♡"}</button></div><div class="card-meta">${escapeHTML(item.universe||"Sem universo")} · ${escapeHTML(item.author||"Autor não informado")}</div><div class="status-line"><span class="status-pill ${statusClass}">${escapeHTML(item.status)}</span><span>${progressText}</span></div><div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div><div class="card-actions"><button data-edit="${item.id}">Editar</button><button data-next="${item.id}">Atualizar progresso</button>${safeHttpUrl(item.link)?'<button data-link="'+escapeHTML(item.id)+'">Link oficial ↗</button>':""}</div></div></article>`;
  }).join("");
  $("empty-state").hidden=list.length!==0;
}
function render(){
  renderStats();
  const isOrders=activeView==="orders";
  const isCatalog=activeView==="discover";
  $("library-section").hidden=isOrders||isCatalog;
  $("catalog-section").hidden=!isCatalog;
  $("orders-section").hidden=!isOrders;
  document.querySelector(".welcome").hidden=isOrders||isCatalog;
  document.querySelector(".stats-grid").hidden=isOrders||isCatalog;
  if(isOrders){renderOrderGuides();renderOrderDetail();}
  else if(isCatalog){renderCatalogMessage();}
  else renderCards();
  const names={library:"Minha biblioteca",discover:"Explorar catálogo",orders:"Ordens de leitura",favorites:"Favoritos"};
  $("breadcrumb-current").textContent=names[activeView]||"Minha biblioteca";
  $("section-title").textContent=activeView==="discover"?"Para descobrir":activeView==="favorites"?"Meus favoritos":activeView==="orders"?"Ordens de leitura":"Minha biblioteca";
  $("section-subtitle").textContent=activeView==="discover"?"Títulos que estão esperando por você.":activeView==="favorites"?"Suas histórias favoritas reunidas.":"Tudo o que você acompanha, em um só lugar.";
}
function openDialog(item=null){
  $("title-form").reset();$("edit-id").value=item?.id||"";
  $("dialog-title").textContent=item?"Editar título":"Adicionar título";
  $("field-title").value=item?.title||"";$("field-type").value=item?.type||"HQ";$("field-status").value=item?.status||"Quero começar";
  $("field-universe").value=item?.universe||"";$("field-author").value=item?.author||"";
  $("field-progress").value=item?.progress??0;$("field-total").value=item?.total||"";
  $("field-link").value=item?.link||"";$("field-description").value=item?.description||"";
  $("title-dialog").showModal();
}
function updateStatus(id,status){const item=items.find(x=>x.id===id);if(!item)return;item.status=status;if(status==="Concluído"&&item.total>0)item.progress=item.total;save()}
$("open-add").addEventListener("click",()=>openDialog());$("empty-add").addEventListener("click",()=>openDialog());
$("close-dialog").addEventListener("click",()=>$("title-dialog").close());$("cancel-dialog").addEventListener("click",()=>$("title-dialog").close());
$("title-form").addEventListener("submit",e=>{
  e.preventDefault();const id=$("edit-id").value;
  const rawLink=$("field-link").value.trim();
  const safeLink=rawLink?safeHttpUrl(rawLink):"";
  if(rawLink && !safeLink){ alert("Use um link válido começando com http:// ou https://"); return; }
  const item={id:id||"item-"+Date.now(),title:$("field-title").value.trim(),type:$("field-type").value,status:$("field-status").value,universe:$("field-universe").value.trim(),author:$("field-author").value.trim(),progress:Math.max(0,Number($("field-progress").value)||0),total:Math.max(0,Number($("field-total").value)||0),link:safeLink,description:$("field-description").value.trim(),cover_url:"",favorite:false,created:Date.now()};
  if(item.total>0)item.progress=Math.min(item.progress,item.total);
  const existing=items.find(x=>x.id===id);if(existing){item.favorite=existing.favorite;item.cover_url=existing.cover_url||"";item.created=existing.created||item.created;}
  if(id){items=items.map(x=>x.id===id?item:x);}else{
    const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const dup=items.find(x=>norm(x.title)===norm(item.title)&&x.type===item.type);
    if(dup){ alert("Esse título já está na sua biblioteca."); return; }
    items.unshift(item);
  }
  save();$("title-dialog").close();
});
$("title-grid").addEventListener("click",e=>{
  const fav=e.target.closest("[data-favorite]");if(fav){const item=items.find(x=>x.id===fav.dataset.favorite);item.favorite=!item.favorite;save();return}
  const edit=e.target.closest("[data-edit]");if(edit){openDialog(items.find(x=>x.id===edit.dataset.edit));return}
  const next=e.target.closest("[data-next]");if(next){const item=items.find(x=>x.id===next.dataset.next);if(item.total>0)item.progress=Math.min(item.total,item.progress+1);else item.progress++;if(item.total>0&&item.progress>=item.total)item.status="Concluído";else item.status="Em andamento";save();return}
  const remove=e.target.closest("[data-remove]");if(remove){const item=items.find(x=>x.id===remove.dataset.remove); if(!item) return; if(confirm('Remover "'+item.title+'" da sua biblioteca?')){items=items.filter(x=>x.id!==item.id); save();} return}
  const link=e.target.closest("[data-link]");if(link){const item=items.find(x=>x.id===link.dataset.link);const url=safeHttpUrl(item?.link); if(url)window.open(url,"_blank","noopener,noreferrer")}
});
$("search-input").addEventListener("input",renderCards);
["type-filter","status-filter","sort-filter"].forEach(id=>$(id).addEventListener("change",renderCards));
document.querySelectorAll(".chip").forEach(chip=>chip.addEventListener("click",()=>{quickStatus=chip.dataset.status;document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c===chip));$("status-filter").value="Todos";renderCards()}));
function setView(view,{pushHash=true}={}){
  activeView=["library","discover","orders","favorites"].includes(view)?view:"library";
  quickStatus="Todos";
  document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));
  document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c.dataset.status==="Todos"));
  if($("status-filter")) $("status-filter").value="Todos";
  render();
  if(pushHash){
    const hash="#/"+activeView;
    if(location.hash!==hash) history.pushState({view:activeView},"",hash);
  }
}
window.addEventListener("popstate",(e)=>{
  if(catalogDetailOpen && !(location.hash||"").startsWith("#obra/")){
    catalogDetailOpen=false;
    renderCatalogResults(catalogItems);
    return;
  }
  if((location.hash||"").startsWith("#obra/")){
    // Sem estado para reconstruir a obra, volta para o catálogo.
    if(!catalogDetailOpen){ setView("discover",{pushHash:false}); }
    return;
  }
  const view=e.state?.view || (location.hash||"").replace("#/","");
  setView(view||"library",{pushHash:false});
});
document.querySelectorAll(".nav-item,[data-view]").forEach(btn=>btn.addEventListener("click",()=>{setView(btn.dataset.view)}));
document.querySelector(".brand")?.addEventListener("click",e=>{e.preventDefault();setView("library");window.scrollTo({top:0,behavior:"smooth"})});
document.querySelectorAll("[data-filter-type]").forEach(btn=>btn.addEventListener("click",()=>{$("type-filter").value=btn.dataset.filterType;setView("library");}));
$("clear-filters").addEventListener("click",()=>{$("search-input").value="";$("type-filter").value="Todos";$("status-filter").value="Todos";$("sort-filter").value="recent";quickStatus="Todos";document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c.dataset.status==="Todos"));render()});
if(safeStorageGet(THEME_KEY)==="light")document.body.classList.add("light-mode");
$("theme-toggle").addEventListener("click",()=>{
  const isLight=document.body.classList.toggle("light-mode");
  safeStorageSet(THEME_KEY,isLight?"light":"dark");
});

function renderOrderGuides(){
 const raw=($("order-search").value||"").toLocaleLowerCase("pt-BR").trim();
 const query=raw.replace(/ordem\s+(?:de\s+leitura|para\s+ler|pra\s+ler)\s*/g,"").replace(/como\s+ler\s*/g,"").trim();
 const universe=$("order-universe").value||"Todos";
 const guides=(window.ORDER_GUIDES||[]).filter(g=>(universe==="Todos"||g.universe===universe)&&[g.title,g.universe,g.creator,g.description,g.keywords||[]].flat().join(" ").toLocaleLowerCase("pt-BR").includes(query));
 if(guides.length&&!guides.some(g=>g.id===activeGuideId))activeGuideId=guides[0].id;
 $("order-guide-list").innerHTML=guides.length?guides.map(g=>'<button class="guide-choice '+(g.id===activeGuideId?'active':'')+'" data-guide="'+g.id+'"><span class="guide-type">'+escapeHTML(g.universe)+' · '+escapeHTML(g.type)+'</span><strong>'+escapeHTML(g.title)+'</strong><small>'+escapeHTML(g.years)+' · '+g.entries.length+' etapas</small></button>').join(""):'<div class="order-empty">Nenhum guia encontrado. Experimente pesquisar pelo nome do herói, como “Batman”.</div>';
}
function renderOrderDetail(){
 const guide=(window.ORDER_GUIDES||[]).find(g=>g.id===activeGuideId);if(!guide){$("order-detail").innerHTML='<div class="order-empty">Selecione um guia para ver a ordem.</div>';return}
 const done=guide.entries.filter((entry,i)=>orderChecks[guide.id+"-"+i]).length;const pct=Math.round(done/guide.entries.length*100);let lastPhase="";let body="";
 guide.entries.forEach((entry,i)=>{if(entry.phase!==lastPhase){body+=`<h4 class="order-phase">${escapeHTML(entry.phase)}</h4>`;lastPhase=entry.phase}const key=guide.id+"-"+i;const checked=!!orderChecks[key];const optional=/opcional|complementar|paralelo/i.test(entry.kind);body+=`<article class="order-entry ${checked?"completed":""}"><input class="order-check" type="checkbox" data-order-check="${key}" ${checked?"checked":""} aria-label="Marcar ${escapeHTML(entry.title)} como concluído"><div><div class="entry-title">${escapeHTML(entry.title)}</div><div class="entry-detail">${escapeHTML(entry.detail)}</div><div class="entry-meta"><span>${escapeHTML(entry.year)}</span><span>${escapeHTML(entry.author)}</span></div><a class="entry-link" href="${escapeHTML(entry.link)}" target="_blank" rel="noopener noreferrer">Detalhes e referência ↗</a></div><span class="entry-kind ${optional?"optional":""}">${escapeHTML(entry.kind)}</span></article>`});
 $("order-detail").innerHTML=`<div class="order-detail-head"><div class="eyebrow">${escapeHTML(guide.universe)} · GUIA DE ${escapeHTML(guide.type)}</div><h3>${escapeHTML(guide.title)}</h3><p>${escapeHTML(guide.description)}</p><div class="guide-meta"><span>${escapeHTML(guide.years)}</span><span>${escapeHTML(guide.creator)}</span><span>${escapeHTML(guide.level)}</span></div></div><div class="guide-progress"><div class="guide-progress-top"><span>Seu progresso neste guia</span><strong>${done}/${guide.entries.length} etapas · ${pct}%</strong></div><div class="guide-progress-track"><div class="guide-progress-fill" style="width:${pct}%"></div></div></div><div class="order-entries">${body}</div><div class="order-sources"><strong>FONTES E LEITURAS DE REFERÊNCIA</strong>${guide.sources.map(s=>`<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(s.label)} ↗</a>`).join("")}</div>`;
}
$("order-guide-list").addEventListener("click",e=>{const btn=e.target.closest("[data-guide]");if(!btn)return;activeGuideId=btn.dataset.guide;renderOrderGuides();renderOrderDetail()});
$("order-detail").addEventListener("change",e=>{const check=e.target.closest("[data-order-check]");if(!check)return;orderChecks[check.dataset.orderCheck]=check.checked;saveOrderChecks();renderOrderDetail()});
$("order-search").addEventListener("input",()=>{renderOrderGuides();renderOrderDetail()});$("order-universe").addEventListener("change",()=>{renderOrderGuides();renderOrderDetail()});



let catalogItems=[];
let allCatalogItems=[];
let featuredLoaded=false;
function renderCatalogMessage(){
  if(!featuredLoaded){
    $("catalog-results").innerHTML='<div class="catalog-loading">Carregando sugestões de mangás e HQs para você explorar…</div>';
    loadFeaturedCatalog();
  }
}
const featuredFallback=[
 {id:"featured-batman-year-one",title:"Batman: Ano Um",author:"Frank Miller e David Mazzucchelli",type:"HQ",year:"1987",url:"https://openlibrary.org/search?q=Batman+Year+One",shelf:"HQs para começar"},
 {id:"featured-watchmen",title:"Watchmen",author:"Alan Moore e Dave Gibbons",type:"HQ",year:"1986",url:"https://openlibrary.org/search?q=Watchmen+Alan+Moore",shelf:"HQs para começar"},
 {id:"featured-sandman",title:"Sandman",author:"Neil Gaiman",type:"HQ",year:"1989",url:"https://openlibrary.org/search?q=The+Sandman+Neil+Gaiman",shelf:"HQs para começar"},
 {id:"featured-superman",title:"All-Star Superman",author:"Grant Morrison e Frank Quitely",type:"HQ",year:"2005",url:"https://openlibrary.org/search?q=All+Star+Superman",shelf:"HQs para começar"},
 {id:"featured-spiderman",title:"Homem-Aranha: Azul",author:"Jeph Loeb e Tim Sale",type:"HQ",year:"2002",url:"https://openlibrary.org/search?q=Spider-Man+Blue",shelf:"HQs para começar"},
 {id:"featured-akira",title:"Akira",author:"Katsuhiro Otomo",type:"Mangá",year:"1982",url:"https://openlibrary.org/search?q=Akira+Katsuhiro+Otomo",shelf:"Mangás para descobrir"},
 {id:"featured-onepiece",title:"One Piece",author:"Eiichiro Oda",type:"Mangá",year:"1997",url:"https://openlibrary.org/search?q=One+Piece+Eiichiro+Oda",shelf:"Mangás para descobrir"},
 {id:"featured-berserk",title:"Berserk",author:"Kentaro Miura",type:"Mangá",year:"1989",url:"https://openlibrary.org/search?q=Berserk+Kentaro+Miura",shelf:"Mangás para descobrir"},
 {id:"featured-deathnote",title:"Death Note",author:"Tsugumi Ohba e Takeshi Obata",type:"Mangá",year:"2003",url:"https://openlibrary.org/search?q=Death+Note",shelf:"Mangás para descobrir"},
 {id:"featured-fullmetal",title:"Fullmetal Alchemist",author:"Hiromu Arakawa",type:"Mangá",year:"2001",url:"https://openlibrary.org/search?q=Fullmetal+Alchemist",shelf:"Mangás para descobrir"},
 {id:"featured-naruto",title:"Naruto",author:"Masashi Kishimoto",type:"Mangá",year:"1999",url:"https://openlibrary.org/search?q=Naruto+Masashi+Kishimoto",shelf:"Mangás para descobrir"},
 {id:"featured-vinland",title:"Vinland Saga",author:"Makoto Yukimura",type:"Mangá",year:"2005",url:"https://openlibrary.org/search?q=Vinland+Saga",shelf:"Mangás para descobrir"}
];
  const featuredCovers={
    "Batman: Ano Um": "https://covers.openlibrary.org/b/id/6462744-L.jpg",
    "Watchmen": "https://covers.openlibrary.org/b/id/7774899-L.jpg",
    "Sandman": "https://covers.openlibrary.org/b/id/7508162-L.jpg",
    "All-Star Superman": "https://covers.openlibrary.org/b/id/11956378-L.jpg",
    "Homem-Aranha: Azul": "https://covers.openlibrary.org/b/id/535727-L.jpg"
  };
  featuredFallback.forEach(item=>{if(featuredCovers[item.title])item.cover=featuredCovers[item.title]});
async function loadFeaturedCatalog(){
  featuredLoaded=true;
  const curated=[["Frieren e a Jornada para o Além","Kanehito Yamada","Mangá","Fantasia"],["Dandadan","Yukinobu Tatsu","Mangá","Ação e comédia"],["Sakamoto Days","Yuto Suzuki","Mangá","Ação e comédia"],["Blue Lock","Muneyuki Kaneshiro","Mangá","Esportes"],["Spy x Family","Tatsuya Endo","Mangá","Comédia"],["Kaiju No. 8","Naoya Matsumoto","Mangá","Ação"],["Chainsaw Man","Tatsuki Fujimoto","Mangá","Ação"],["Jujutsu Kaisen","Gege Akutami","Mangá","Ação"],["Tokyo Ghoul","Sui Ishida","Mangá","Terror e fantasia"],["Monster","Naoki Urasawa","Mangá","Suspense"],["One Piece","Eiichiro Oda","Mangá","Aventura"],["Naruto","Masashi Kishimoto","Mangá","Aventura"],["Berserk","Kentaro Miura","Mangá","Fantasia sombria"],["Akira","Katsuhiro Otomo","Mangá","Ficção científica"],["Fumando Atrás do Supermercado com Você","Jinushi","Mangá","Slice of life e romance"],["Ten Count","Rihito Takarai","Mangá","BL — Boys' Love","BL — Boys' Love"],["Hitorijime My Hero","Memeco Arii","Mangá","BL — Boys' Love","BL — Boys' Love"],["Sekaiichi Hatsukoi","Shungiku Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],["Junjou Romantica","Shungiku Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],["Love Stage!!","Eiki Eiki e Taishi Zaou","Mangá","BL — Boys' Love","BL — Boys' Love"],["Yuri!!! on Ice","Sayo Yamamoto / MAPPA","Anime","Esportes, drama","Animes para descobrir"],["Haru wo Daiteita","Youka Nitta","Mangá","BL — Boys' Love","BL — Boys' Love"],["Hana no Miyako de","Rihito Takarai","Mangá","BL — Boys' Love","BL — Boys' Love"],["Escape Journey","Ogeretsu Tanaka","Mangá","BL — Boys' Love","BL — Boys' Love"],["Pink Heart Jam","Shikke","Mangá","BL — Boys' Love","BL — Boys' Love"],["Therapy Game","Meguru Hinohara","Mangá","BL — Boys' Love","BL — Boys' Love"],["The Yakuza’s Bias","Teki Yatsuda","Mangá","BL — Boys' Love","BL — Boys' Love"],["Fangs","Billy Balibally","Mangá","BL — Boys' Love","BL — Boys' Love"],["Coyote","Ranmaru Zariya","Mangá","BL — Boys' Love","BL — Boys' Love"],["Twittering Birds Never Fly","Kou Yoneda","Mangá","BL — Boys' Love","BL — Boys' Love"],["The Cornered Mouse Dreams of Cheese","Setona Mizushiro","Mangá","BL — Boys' Love","BL — Boys' Love"],["Dakaichi","Hashigo Sakurabi","Mangá","BL — Boys' Love","BL — Boys' Love"],["Ameiro Paradox","Isaku Natsume","Mangá","BL — Boys' Love","BL — Boys' Love"],["Hidamari ga Kikoeru","Yuki Fumino","Mangá","BL — Boys' Love","BL — Boys' Love"],["Megumi to Tsugumi","Mitsuru Si","Mangá","GL / Romance","Mangás para descobrir"],["Kieta Hatsukoi (My Love Mix-Up!)","Wataru Hinekure e Aruko","Mangá","Romance e comédia","Mangás para descobrir"],["The End of the World, With You","Maki Marukido","Mangá","BL — Boys' Love","BL — Boys' Love"],["The Other World's Books Depend on the Bean Counter","Kazuki Irodori","Mangá","BL — Boys' Love","BL — Boys' Love"],["Kiss Me, Liar","ZIG","Mangá","BL — Boys' Love","BL — Boys' Love"],["Our Not-So-Lonely Planet Travel Guide","Mone Sorai","Mangá","BL — Boys' Love","BL — Boys' Love"],["Dorohedoro","Q Hayashida","Mangá","Mangá para descobrir"],["Golden Kamuy","Satoru Noda","Mangá","Mangá para descobrir"],["Real","Takehiko Inoue","Mangá","Mangá para descobrir"],["The Climber","Shinichi Sakamoto","Mangá","Mangá para descobrir"],["Land of the Lustrous","Haruko Ichikawa","Mangá","Mangá para descobrir"],["Witch Hat Atelier","Kamome Shirahama","Mangá","Mangá para descobrir"],["Delicious in Dungeon","Ryoko Kui","Mangá","Mangá para descobrir"],["The Ancient Magus' Bride","Kore Yamazaki","Mangá","Mangá para descobrir"],["Blue Period","Tsubasa Yamaguchi","Mangá","Mangá para descobrir"],["Fire Punch","Tatsuki Fujimoto","Mangá","Mangá para descobrir"],["Ajin: Demi-Human","Gamon Sakurai","Mangá","Mangá para descobrir"],["The Girl from the Other Side","Nagabe","Mangá","Mangá para descobrir"],["Yotsuba&!","Kiyohiko Azuma","Mangá","Mangá para descobrir"],["Barakamon","Satsuki Yoshino","Mangá","Mangá para descobrir"],["The Case Study of Vanitas","Jun Mochizuki","Mangá","Mangá para descobrir"],["Black Clover","Yuki Tabata","Mangá","Mangá para descobrir"],["World Trigger","Daisuke Ashihara","Mangá","Mangá para descobrir"],["Eyeshield 21","Riichiro Inagaki","Mangá","Mangá para descobrir"],["Initial D","Shuichi Shigeno","Mangá","Mangá para descobrir"],["Magi: The Labyrinth of Magic","Shinobu Ohtaka","Mangá","Mangá para descobrir"],["Frieren: Beyond Journey's End","Madhouse","Anime","Anime para descobrir"],["Fullmetal Alchemist: Brotherhood","Bones","Anime","Anime para descobrir"],["Hunter x Hunter (2011)","Madhouse","Anime","Anime para descobrir"],["Mob Psycho 100","Bones","Anime","Anime para descobrir"],["Steins;Gate","White Fox","Anime","Anime para descobrir"],["Vinland Saga","Wit Studio / MAPPA","Anime","Anime para descobrir"],["Cowboy Bebop","Sunrise","Anime","Anime para descobrir"],["Monster","Madhouse","Anime","Anime para descobrir"],["Haikyuu!!","Production I.G","Anime","Anime para descobrir"],["Attack on Titan","Wit Studio / MAPPA","Anime","Anime para descobrir"],["Violet Evergarden","Kyoto Animation","Anime","Anime para descobrir"],["A Place Further than the Universe","Madhouse","Anime","Anime para descobrir"],["The Apothecary Diaries","TOHO animation","Anime","Anime para descobrir"],["Bocchi the Rock!","CloverWorks","Anime","Anime para descobrir"],["Odd Taxi","OLM","Anime","Anime para descobrir"],["Made in Abyss","Kinema Citrus","Anime","Anime para descobrir"],["Psycho-Pass","Production I.G","Anime","Anime para descobrir"],["Samurai Champloo","Manglobe","Anime","Anime para descobrir"],["Mushishi","Artland","Anime","Anime para descobrir"],["Kaguya-sama: Love Is War","A-1 Pictures","Anime","Anime para descobrir"],["Mo Dao Zu Shi (Grandmaster of Demonic Cultivation)","Mo Xiang Tong Xiu","Novel chinesa","Xianxia, fantasia e mistério","Novels chinesas"],["Heaven Official’s Blessing (Tian Guan Ci Fu)","Mo Xiang Tong Xiu","Novel chinesa","Fantasia histórica e aventura","Novels chinesas"],["The Scum Villain’s Self-Saving System","Mo Xiang Tong Xiu","Novel chinesa","Fantasia, comédia e transmigração","Novels chinesas"],["Thousand Autumns","Meng Xi Shi","Novel chinesa","Artes marciais e drama histórico","Novels chinesas"],["Guardian: Zhen Hun","Priest","Novel chinesa","Fantasia urbana e mistério","Novels chinesas"],["Little Mushroom","Yi Shi Si Zhou","Novel chinesa","Ficção científica e pós-apocalipse","Novels chinesas"],["Stars of Chaos (Sha Po Lang)","Priest","Novel chinesa","Fantasia histórica e steampunk","Novels chinesas"],["Golden Terrace","Cang Wu Bin Bai","Novel chinesa","Drama histórico e política","Novels chinesas"],["The Earth Is Online","Mo Chen Huan","Novel chinesa","Fantasia e sobrevivência","Novels chinesas"],["The Disabled Tyrant’s Beloved Pet Fish","Xue Shan Fei Hu","Novel chinesa","Fantasia histórica e comédia","Novels chinesas"]].map((entry,i)=>({id:"curated-"+i,title:entry[0],author:entry[1],type:entry[2],year:"",cover:"",url:entry[2]==="Anime"?"https://myanimelist.net/search/all?q="+encodeURIComponent(entry[0]):"https://www.google.com/search?q="+encodeURIComponent(entry[0]),description:entry[3],shelf:entry[4]||(entry[2]==="Anime"?"Animes para descobrir":entry[2]==="Mangá"?"Mangás para descobrir":entry[2]==="Novel chinesa"?"Novels chinesas":"HQs e graphic novels")}));
  const officialChineseCovers={
    "Heaven Official’s Blessing (Tian Guan Ci Fu)":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2021/08/hobDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/heaven-officials-blessing-tian-guan-ci-fu-novel/"},
    "The Scum Villain’s Self-Saving System":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2021/08/scumVillainDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/the-scum-villains-self-saving-system-ren-zha-fanpai-zijiu-xitong-novel/"},
    "Thousand Autumns":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2022/09/ThousandAutumnsDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/thousand-autumns-qian-qiu-novel/"},
    "Guardian: Zhen Hun":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2022/09/guardianDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/guardian-zhen-hun-novel/"},
    "Little Mushroom":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2025/05/little_mushroom_DN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/little-mushroom-deluxe-hardcover-novel/"},
    "Stars of Chaos (Sha Po Lang)":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2022/09/starsOfChaosDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/stars-of-chaos-sha-po-lang-novel/"},
    "Golden Terrace":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2025/05/golden_terrace_DN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/golden-terrace-novel/"},
    "The Earth Is Online":{cover:"https://intl-image.yzcdn.cn/images/2026/07/31/ff76576b60f08b1316582f944cb86cd7.jpg",url:"https://rosmeihey.top/products/in-stock-danmei-books--en"},
    "The Disabled Tyrant’s Beloved Pet Fish":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2023/07/disabledTyrantDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/the-disabled-tyrants-beloved-pet-fish-canji-baojun-de-zhangxin-yu-chong-novel/"},
    "Mo Dao Zu Shi (Grandmaster of Demonic Cultivation)":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2021/08/grandmasterN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/grandmaster-of-demonic-cultivation-mo-dao-zu-shi-novel/"}
};
  curated.forEach(item=>{const official=officialChineseCovers[item.title];if(official){item.cover=official.cover;item.url=official.url}});

  // Capas conferidas em bases públicas (AniList, MyAnimeList, Open Library e editoras).
  // Quando não havia edição exata disponível, usa-se uma capa alternativa.
  const verifiedCovers={
    "A Place Further than the Universe":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx99426-ti5BL69Ip3kZ.png",
    "A Sign of Affection":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx111189-tvPJRVj5nGic.png",
    "Ajin: Demi-Human":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/b79865-rwKmISrhJJyP.jpg",
    "Akira":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30664-JJq9tosQvlpW.jpg",
    "Ameiro Paradox":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx49266-0fZMiHqLSAMZ.jpg",
    "Ao Haru Ride":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx54294-Nabu5Ag0L2ay.jpg",
    "Ascendance of a Bookworm":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx110800-buaDMQpwzfds.jpg",
    "Attack on Titan":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-buvcRTBx4NSm.jpg",
    "Barakamon":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx47051-2Qdu2XyoAv1z.jpg",
    "Berserk":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30002-Cul4OeN7bYtn.jpg",
    "Black Clover":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx114652-b4VxxYpvU8id.png",
    "Blue Lock":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx106130-yPNeuSu75ey1.jpg",
    "Blue Period":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/2310.jpg",
    "Blue Sky Complex":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85609-Ml2TSPdFTa46.jpg",
    "Bocchi the Rock!":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx130003-HTDmeL4RGeJ4.png",
    "Chainsaw Man":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105778-euxXZEIfDY2u.png",
    "Cherry Magic!":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx108946-k6lCipn5y6Kp.jpg",
    "Classroom of the Elite":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx94970-q77X5sfRIKvU.jpg",
    "Cowboy Bebop":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1-GCsPm7waJ4kS.png",
    "Coyote":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx98154-H0xpT0ZoXvRl.jpg",
    "Dakaichi":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx90765-KtJuReccMJTz.jpg",
    "Dandadan":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx132029-prGF4gePdSKv.jpg",
    "Death Note":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30021-FE6kmrfpuKyb.jpg",
    "Delicious in Dungeon":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86082-MXizJxzbijdd.jpg",
    "Dorohedoro":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx31133-Jx6map3Oidz1.png",
    "Doukyusei (Classmates)":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx48200-oQjohHAOGAr6.jpg",
    "Dr. Stone":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/b98416-L44f4idEGMAX.jpg",
    "Escape Journey":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/57093-lBHCC7Aloaaj.jpg",
    "Eyeshield 21":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30043-b2SqUjwSzfIH.png",
    "Fangs":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx112335-cIuwJPOMzesg.jpg",
    "Fire Punch":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx87170-nyuwcN7rU4pc.jpg",
    "Frieren e a Jornada para o Além":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx220518-qL0sb0LwUjJz.jpg",
    "Frieren: Beyond Journey's End":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189513-1R9Sryve0K53.png",
    "Fullmetal Alchemist":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30025-mpPVpCKFTowt.png",
    "Fullmetal Alchemist: Brotherhood":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx5114-nSWCgQlmOMtj.jpg",
    "Fumando Atrás do Supermercado com Você":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx147149-9DQ4upJAV2kQ.jpg",
    "Given":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx87347-GOCU76cl37dK.png",
    "Go for It, Nakamura-kun!!":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx180228-MuZ7adbGiYVj.jpg",
    "Golden Kamuy":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86559-Y4xDmoz4ud43.jpg",
    "Haikyuu!!":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx181735-xIoXaQmtjkuC.png",
    "Hana no Miyako de":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74677-ybpshs3jIA2G.png",
    "Haru wo Daiteita":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/b30775-UTWJRtWbts59.png",
    "Hidamari ga Kikoeru":"https://cdn.myanimelist.net/images/manga/1/186753.jpg",
    "Hitorijime My Hero":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74111-0J0zBVCiJQOe.png",
    "Horimiya":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx72451-vVXtRwyttjGG.png",
    "Hunter x Hunter (2011)":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx11061-y5gsT1hoHuHw.png",
    "I Cannot Reach You":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105688-I0IysgbFM1ha.png",
    "Initial D":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx30375-YFIIOwp5kSqW.jpg",
    "Jujutsu Kaisen":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101517-H3TdM3g5ZUe9.jpg",
    "Junjou Romantica":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/765-TAPxKFkDrekO.jpg",
    "Kaguya-sama: Love Is War":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101921-ufrjLzhSz7L1.jpg",
    "Kaiju No. 8":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx177806-FJZ4FLhWjRzX.jpg",
    "Kieta Hatsukoi (My Love Mix-Up!)":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx109921-ZWaFGbK85hFQ.jpg",
    "Kingdom":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx46765-KPXir4sRqJBW.png",
    "Kiss Me, Liar":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx125657-qA8FbPJh0eFX.png",
    "Land of the Lustrous":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74489-5HtDCFfut8Be.jpg",
    "Love Stage!!":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx55081-K1TjsLMdkyca.png",
    "Made in Abyss":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86551-0EzmsMZiPSu9.jpg",
    "Magi: The Labyrinth of Magic":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx44790-4Rzup5aNVcVC.png",
    "Megumi to Tsugumi":"https://cdn.myanimelist.net/images/manga/1/221512.jpg",
    "Mob Psycho 100":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx85189-06aXUBq5jwce.jpg",
    "Monster":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30001-Knby7l1jevE7.jpg",
    "Mushishi":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx96036-ZdS5djDezOrv.jpg",
    "Mushoku Tensei":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx165131-R4pedWdbZiAW.jpg",
    "My Dress-Up Darling":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101583-VI1PT2QGGT8W.jpg",
    "Nana":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx877-6BUYEWp8By8j.png",
    "Naruto":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx30011-9yUF1dXWgDOx.jpg",
    "No Game No Life":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx78397-e5JAq8YfNc3I.jpg",
    "No. 6":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx54308-TFkomc9h3mcL.png",
    "Odd Taxi":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx128547-nNekWTKqmvEi.jpg",
    "One Piece":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30013-BeslEMqiPhlk.jpg",
    "One-Punch Man":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74347-sZpmNJ5xLwRK.jpg",
    "Oshi no Ko":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx117195-r3kf8eF0xkDJ.png",
    "Our Dining Table":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx103270-vTQTNVtcl1G6.jpg",
    "Our Not-So-Lonely Planet Travel Guide":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx115348-naonfcU0Q4hR.jpg",
    "Overlord":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85934-QbxLx34J8D4o.png",
    "Pink Heart Jam":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx124639-iD14zSg952oG.jpg",
    "Psycho-Pass":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74933-CCBZrsqS8fPb.jpg",
    "Re:Zero":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85737-WkWOr5EgwPyo.jpg",
    "Real":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx93524-b0B6drzaIpPR.png",
    "Restart After Coming Back Home":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx119664-fEgoERvna95A.png",
    "Sakamoto Days":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx125828-p78Z8SflkfmO.jpg",
    "Samurai Champloo":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx205-7tHVFu6dPBm9.png",
    "Sasaki e Miyano":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx98370-kbWNfSGsNYzH.jpg",
    "Sekaiichi Hatsukoi":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx132758-VEGA1RXLr4Og.jpg",
    "Seven Days":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx39296-Onb3c5k2Q5OG.png",
    "Skip and Loafer":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx109285-HmBZpzsO2zxd.jpg",
    "Slam Dunk":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30051-5KJyPlO7z5F4.png",
    "Spice and Wolf":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx33299-nUzvmDAp3fvA.jpg",
    "Spy x Family":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx108556-NHjkz0BNJhLx.jpg",
    "Steins;Gate":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx9253-tIUXF2gfU8Sg.jpg",
    "Ten Count":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85555-b7hCT4nEh93W.png",
    "The Ancient Magus' Bride":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx85435-GEy771ZSyuO0.jpg",
    "The Apothecary Diaries":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx99022-Hh2WdyNgR8HM.jpg",
    "The Case Study of Vanitas":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86568-IibEQI2zjYFl.jpg",
    "The Climber":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx37375-wkgev4kXhamw.png",
    "The Cornered Mouse Dreams of Cheese":"https://cdn.myanimelist.net/images/manga/1/262245.jpg",
    "The Girl from the Other Side":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86770-vjBM79Z1GVbs.jpg",
    "The Night Beyond the Tricornered Window":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx90766-LcW3YMf1ZVTI.png",
    "The Other World's Books Depend on the Bean Counter":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx183661-3muPFi4LtHmK.jpg",
    "The Promised Neverland":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx87423-gPNtu8QbGped.jpg",
    "The Rising of the Shield Hero":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85442-pIcvm2OjfTjR.jpg",
    "The Stranger by the Shore":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx112788-yzq8eEwO6wan.jpg",
    "The Summer Hikaru Died":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx190970-k3dpZS7OSQD7.jpg",
    "The Two Lions":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx109791-WfAKCKFrXrMT.png",
    "The Yakuza’s Bias":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx141986-J7rJbI5lRg51.jpg",
    "Therapy Game":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101328-bQyQ3jTVnpyW.png",
    "Tokyo Ghoul":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx63327-glC9cDxYBja9.png",
    "Twilight Out of Focus":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx111711-4jtgf4KtFxCT.jpg",
    "Twittering Birds Never Fly":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx58449-scwEXOfqi9jT.jpg",
    "Vagabond":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30656-9mW113O7rDnA.png",
    "Vinland Saga":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101348-2fhDFPCuMNiz.jpg",
    "Violet Evergarden":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21827-ubzq619ZA2E9.png",
    "Witch Hat Atelier":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx98263-kIeaTXrAbGkj.jpg",
    "World Trigger":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx78151-o2g4GiqaiPyO.jpg",
    "Wotakoi: Love Is Hard for Otaku":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86717-S7z7uizfTfEu.png",
    "Yona of the Dawn":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx87035-vV2eYMfCiUEG.png",
    "Yotsuba&!":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30104-sUVzNlTWZ5cu.jpg",
    "Yuri!!! on Ice":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21709-aqPBDxJPruYR.png",
    "The End of the World, With You":"https://images.unsplash.com/photo-1512820790803-83ca734da794?w=400&h=600&fit=crop&auto=format&q=70",
  };
  curated.forEach(item=>{if(!item.cover&&verifiedCovers[item.title])item.cover=verifiedCovers[item.title]});


  const previousTitles=[
    ["Given","Natsuki Kizu","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Sasaki e Miyano","Shou Harusono","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Doukyusei (Classmates)","Asumiko Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Cherry Magic!","Yuu Toyota","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Twilight Out of Focus","Jyanome","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["I Cannot Reach You","Mika","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Go for It, Nakamura-kun!!","Syundei","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Our Dining Table","Mita Ori","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Two Lions","Nagisa Furuya","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Seven Days","Venio Tachibana e Rihito Takarai","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Stranger by the Shore","Kanna Kii","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Restart After Coming Back Home","Cocomi","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Blue Sky Complex","Kei Ichikawa","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Night Beyond the Tricornered Window","Tomoko Yamashita","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["No. 6","Atsuko Asano e Hinoki Kino","Mangá","Ficção científica e drama","Mangás para descobrir"],
    ["The Summer Hikaru Died","Mokumokuren","Mangá","Terror, sobrenatural e drama","Mangás para descobrir"],
    ["The Promised Neverland","Kaiu Shirai","Mangá","Suspense"],
    ["Haikyuu!!","Haruichi Furudate","Mangá","Esportes"],
    ["Slam Dunk","Takehiko Inoue","Mangá","Esportes"],
    ["Kaguya-sama: Love Is War","Aka Akasaka","Mangá","Romance e comédia"],
    ["Horimiya","HERO e Daisuke Hagiwara","Mangá","Romance"],
    ["Ao Haru Ride","Io Sakisaka","Mangá","Romance"],
    ["A Sign of Affection","suu Morishita","Mangá","Romance"],
    ["My Dress-Up Darling","Shinichi Fukuda","Mangá","Romance"],
    ["Wotakoi: Love Is Hard for Otaku","Fujita","Mangá","Romance e comédia"],
    ["Yona of the Dawn","Mizuho Kusanagi","Mangá","Fantasia e romance"],
    ["Nana","Ai Yazawa","Mangá","Drama e romance"],
    ["Skip and Loafer","Misaki Takamatsu","Mangá","Slice of life"],
    ["The Apothecary Diaries","Natsu Hyuuga","Mangá","Mistério"],
    ["Oshi no Ko","Aka Akasaka e Mengo Yokoyari","Mangá","Drama"],
    ["Mob Psycho 100","ONE","Mangá","Ação e comédia"],
    ["One-Punch Man","ONE e Yusuke Murata","Mangá","Ação e comédia"],
    ["Dr. Stone","Riichiro Inagaki e Boichi","Mangá","Aventura e ciência"],
    ["Made in Abyss","Akihito Tsukushi","Mangá","Aventura"],
    ["Vagabond","Takehiko Inoue","Mangá","Drama histórico"],
    ["Kingdom","Yasuhisa Hara","Mangá","Histórico e ação"],
    ["Re:Zero","Tappei Nagatsuki","Novel","Fantasia"],
    ["Mushoku Tensei","Rifujin na Magonote","Novel","Fantasia"],
    ["Overlord","Kugane Maruyama","Novel","Fantasia sombria"],
    ["Classroom of the Elite","Shogo Kinugasa","Novel","Drama e suspense"],
    ["Spice and Wolf","Isuna Hasekura","Novel","Fantasia e aventura"],
    ["No Game No Life","Yuu Kamiya","Novel","Fantasia"],
    ["The Rising of the Shield Hero","Aneko Yusagi","Novel","Fantasia"],
    ["Ascendance of a Bookworm","Miya Kazuki","Novel","Fantasia"]
  ].map((entry,i)=>({id:"previous-"+i,title:entry[0],author:entry[1],type:entry[2],year:"",cover:"",url:"https://www.google.com/search?q="+encodeURIComponent(entry[0]),description:entry[3],shelf:entry[4]||(entry[2]==="Novel"?"Light novels e romances":"Mangás para descobrir")}));
  const present=new Set(curated.map(item=>item.title.toLowerCase()));
  previousTitles.forEach(item=>{if(!present.has(item.title.toLowerCase()))curated.push(item)});
  // Reaplica o mapa depois de inserir os títulos BL que ficam na lista complementar.
  curated.forEach(item=>{if(!item.cover&&verifiedCovers[item.title])item.cover=verifiedCovers[item.title]});
  const list=[...featuredFallback.filter(x=>x.type==="HQ"),...curated];
  allCatalogItems=list;
  const mangaCount=curated.filter(x=>x.type==="Mangá"&&x.shelf!=="BL — Boys' Love").length;
  const animeCount=curated.filter(x=>x.type==="Anime").length;
  const blCount=curated.filter(x=>x.shelf==="BL — Boys' Love").length;
  const chineseCount=curated.filter(x=>x.type==="Novel chinesa").length;
  const localCache=(()=>{try{return JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{return {}}})();
  const norm=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  list.forEach(item=>{if(!item.cover&&localCache[norm(item.title)])item.cover=localCache[norm(item.title)]});
  renderCatalogResults(list);
  $("catalog-status").textContent="Pronto para explorar: "+mangaCount+" mangás, "+animeCount+" animes, "+blCount+" BLs e "+chineseCount+" novels chinesas. Preparando capas no servidor…";
  const warmItems=list.filter(item=>item.type==="Mangá"||item.type==="Anime").map(item=>({title:item.title,type:item.type}));
  const finishCoverLoad=async()=>{
    await loadCatalogCoverCache(list);
    if(activeView==="discover")updateCatalogCoverImages(catalogItems);
    const enriched=await ensureRealCovers(list,()=>{if(activeView==="discover")updateCatalogCoverImages(catalogItems)});
    if(activeView!=="discover")return;
    updateCatalogCoverImages(catalogItems);
    const showingAll=catalogItems.length===list.length&&catalogItems.every((item,index)=>item.id===list[index]?.id);
    if(showingAll)$("catalog-status").textContent="Catálogo pronto: "+mangaCount+" mangás, "+animeCount+" animes, "+blCount+" BLs e "+chineseCount+" novels chinesas. "+enriched.filter(x=>x.cover).length+" capas encontradas.";
  };
  catalogCacheRequest({action:"warm",items:warmItems}).then(finishCoverLoad).catch(error=>{
    console.warn("Pré-carregamento de capas:",error);
    finishCoverLoad();
  });
}
async function loadCatalogCoverCache(list){
  const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  let cache={};try{cache=JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{}
  list.forEach(item=>{if(!item.cover&&cache[normalize(item.title)])item.cover=cache[normalize(item.title)]});
  try{
    const keys=list.map(item=>normalize(item.title)).filter(Boolean);
    const batches=await Promise.all(Array.from({length:Math.ceil(keys.length/60)},(_,i)=>catalogCacheRequest({action:"get",keys:keys.slice(i*60,(i+1)*60)})));
    batches.forEach(data=>(data.covers||[]).forEach(row=>{cache[row.title_key]=row.cover_url}));
  }catch(error){console.warn("Cache Supabase:",error)}
  list.forEach(item=>{if(!item.cover&&cache[normalize(item.title)])item.cover=cache[normalize(item.title)]});
  try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(cache))}catch{}
  return list;
}
async function ensureRealCovers(list,onUpdate){
  const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  let coverCache={};try{coverCache=JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{}
  try{
    const keys=list.map(item=>normalize(item.title)).filter(Boolean);
    if(keys.length){const data=await catalogCacheRequest({action:"get",keys});(data.covers||[]).forEach(row=>{coverCache[row.title_key]=row.cover_url})}
  }catch(error){console.warn("Cache remoto de capas indisponível:",error)}
  const missingManga=list.filter(item=>!item.cover&&item.type==="Mangá");
  if(missingManga.length){
    const [popular,bl]=await Promise.allSettled([
      catalogFetch("https://api.jikan.moe/v4/top/manga?limit=100"),
      catalogFetch("https://api.jikan.moe/v4/manga?genres=28&limit=50&order_by=popularity&sort=asc")
    ]);
    const candidates=[];
    if(popular.status==="fulfilled")candidates.push(...(popular.value.data||[]));
    if(bl.status==="fulfilled")candidates.push(...(bl.value.data||[]));
    for(const item of missingManga){
      const key=normalize(item.title);
      const match=candidates.find(entry=>[entry.title,entry.title_english,entry.title_japanese].some(name=>normalize(name)===key));
      const image=match?.images?.jpg?.large_image_url||match?.images?.jpg?.image_url;
      if(image){item.cover=image;coverCache[key]=image}
    }
    try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(coverCache))}catch{}
  }
  list.forEach(item=>{if(!item.cover&&coverCache[normalize(item.title)])item.cover=coverCache[normalize(item.title)]});
  onUpdate?.();
  const workers=[...list].sort((a,b)=>Number(b.shelf==="BL — Boys' Love")-Number(a.shelf==="BL — Boys' Love"));let cursor=0;
  async function enrich(item){
    if(item.cover)return item;
    const target=normalize(item.title),author=item.author?.split(",")[0]||"";
    const similar=title=>{const t=normalize(title);return t===target||(t.length>4&&(t.includes(target)||target.includes(t)))};
    const tasks=[];
    if(["Mangá","Anime","Novel chinesa","Novel"].includes(item.type)){
      tasks.push((async()=>{
        const mediaType=item.type==="Anime"?"ANIME":"MANGA";
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
        try{
          const response=await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({query:"query ($search: String, $type: MediaType) { Media(search: $search, type: $type) { title { romaji english native } coverImage { extraLarge large } } }",variables:{search:item.title,type:mediaType}}),signal:controller.signal});
          if(!response.ok)throw new Error("AniList unavailable");
          const entry=(await response.json()).data?.Media;
          if(entry&&[entry.title?.english,entry.title?.romaji,entry.title?.native].some(similar))return entry.coverImage?.extraLarge||entry.coverImage?.large||"";
          return "";
        }finally{clearTimeout(timer)}
      })());
    }
    if(["Mangá","Anime","BL"].includes(item.type)){
      tasks.push((async()=>{
        const endpoint=item.type==="Anime"?"anime":"manga";
        const data=await catalogFetch("https://api.jikan.moe/v4/"+endpoint+"?q="+encodeURIComponent(item.title)+"&limit=8");
        const entry=(data.data||[]).find(x=>[x.title,x.title_english,x.title_japanese].some(similar));
        return entry?.images?.jpg?.large_image_url||entry?.images?.jpg?.image_url||"";
      })());
    }
    if(["Novel","Novel chinesa","Mangá","BL"].includes(item.type)){
      tasks.push((async()=>{
        let data=await catalogFetch("https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent("intitle:"+item.title+(author?" inauthor:"+author:""))+"&maxResults=8&printType=books");
        let entry=(data.items||[]).map(x=>x.volumeInfo||{}).find(info=>similar(info.title)&&(info.imageLinks?.thumbnail||info.imageLinks?.smallThumbnail));
        if(!entry&&item.type==="Novel chinesa"){
          data=await catalogFetch("https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent('"'+item.title+'"')+"&maxResults=12&printType=books");
          entry=(data.items||[]).map(x=>x.volumeInfo||{}).find(info=>similar(info.title)&&(info.imageLinks?.thumbnail||info.imageLinks?.smallThumbnail));
        }
        return (entry?.imageLinks?.thumbnail||entry?.imageLinks?.smallThumbnail||"").replace(/^http:/,"https:");
      })());
    }
    let image="";
    try{image=await Promise.any(tasks.map(task=>task.then(url=>url||Promise.reject(new Error("No cover match")))));}catch{image="";}
    if(image)item.cover=image;
    return item;
  }
  async function worker(){while(cursor<workers.length){const item=workers[cursor++];try{await enrich(item)}catch(error){console.warn("Falha ao buscar capa; continuando para a próxima obra:",item.title,error)}if(item.cover){const key=normalize(item.title);coverCache[key]=item.cover;try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(coverCache))}catch{};catalogCacheRequest({action:"put",items:[{title:item.title,cover_url:item.cover,source:"catalog"}]}).catch(error=>console.warn("Cache remoto de capas:",error))}onUpdate?.()}}
  await Promise.all(Array.from({length:2},()=>worker()));
  return list;
}
async function catalogCacheRequest(payload){
  const response=await fetch(SUPABASE_URL+"/functions/v1/catalog-cover-cache",{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+SUPABASE_KEY},body:JSON.stringify(payload)});
  if(!response.ok)throw new Error("Cache de capas indisponível ("+response.status+").");
  return await response.json();
}
function cacheCatalogCovers(list){
  const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  let cache={};try{cache=JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{}
  const rows=[];list.forEach(item=>{if(!item.cover)return;const key=normalize(item.title);cache[key]=item.cover;rows.push({title_key:key,title:item.title,cover_url:item.cover,source:item.id?.startsWith("jikan-")?"jikan":item.id?.startsWith("google-")?"google-books":"catalog"})});
  try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(cache))}catch{}
  if(rows.length)catalogCacheRequest({action:"put",items:rows.map(row=>({title:row.title,cover_url:row.cover_url,source:row.source}))}).catch(error=>console.warn("Cache Supabase:",error));
}
function renderCatalogResults(list){
  catalogItems=list;
  let lastShelf="";
  const cards=list.map((x,i)=>{
    const heading=x.shelf&&x.shelf!==lastShelf?'<h3 class="catalog-shelf-title">'+escapeHTML(x.shelf)+'</h3>':"";
    lastShelf=x.shelf||lastShelf;
    return heading+`<article class="catalog-card" data-catalog-card-index="${i}">
    <div class="catalog-cover">${x.cover?'<img src="'+escapeHTML(x.cover)+'" alt="Capa de '+escapeHTML(x.title)+'" loading="lazy" referrerpolicy="no-referrer">':'<div class="cover-placeholder"><b>'+escapeHTML(x.title.slice(0,2).toUpperCase())+'</b><small>capa indisponível</small></div>'}</div>
    <div class="catalog-card-body"><span class="catalog-type">${escapeHTML(x.type)} · ${escapeHTML(x.year||"Ano não informado")}</span>
    <h3>${escapeHTML(x.title)}</h3><p>${escapeHTML(x.author||"Autor não informado")}</p>
    ${x.volumes?.length?'<details class="volume-details"><summary>'+x.volumes.length+' volumes/edições encontrados</summary><ol>'+x.volumes.map(v=>'<li>'+escapeHTML(v.title)+'</li>').join("")+'</ol></details>':""}
    <div class="catalog-card-actions"><button class="detail-button" data-catalog-detail="${i}">Ver página ↗</button><button class="add-button" data-catalog-add="${i}">＋ ${x.volumes?.length?"Adicionar coleção":"Adicionar à biblioteca"}</button></div>
    ${safeHttpUrl(x.url)?'<a href="'+escapeHTML(safeHttpUrl(x.url))+'" target="_blank" rel="noopener noreferrer">Ver registro ↗</a>':""}</div></article>`;
  }).join("");
  $("catalog-results").innerHTML=cards||'<div class="catalog-empty">Não encontramos uma capa real para estes títulos nesta fonte. Tente outra busca.</div>';
}

let catalogDetailOpen=false;
function openCatalogWork(item){
 if(!item)return;
 if(activeView!=="discover"){
   activeView="discover";
   document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));
   $("library-section").hidden=true; $("catalog-section").hidden=false; $("orders-section").hidden=true;
   document.querySelector(".welcome").hidden=true; document.querySelector(".stats-grid").hidden=true;
   $("breadcrumb-current").textContent="Explorar catálogo";
 }
 catalogDetailOpen=true;
 history.pushState({view:"discover",work:item.id},"","#obra/"+encodeURIComponent(item.id));
 const cover=item.cover?'<img src="'+escapeHTML(item.cover)+'" alt="Capa de '+escapeHTML(item.title)+'" referrerpolicy="no-referrer">':'<div class="work-cover-placeholder">'+escapeHTML(item.title)+'</div>';
 const meta=[item.type,item.year||"Ano não informado",item.author||"Autor não informado"];
 const external=safeHttpUrl(item.url)?'<a class="work-source-link" href="'+escapeHTML(safeHttpUrl(item.url))+'" target="_blank" rel="noopener noreferrer">Ver fonte oficial ↗</a>':"";
 const volumeBlock=item.volumes?.length?'<section class="work-info-block"><h3>Volumes e edições</h3><ol class="work-volume-list">'+item.volumes.map(v=>'<li>'+escapeHTML(v.title)+'</li>').join("")+'</ol></section>':"";
 $("catalog-results").innerHTML='<article class="work-page" data-work-page="'+escapeHTML(item.id)+'"><button class="work-back" data-work-back>← Voltar ao catálogo</button><header class="work-hero"><div class="work-cover">'+cover+'</div><div class="work-heading"><span class="work-kicker">'+escapeHTML(item.shelf||item.type)+'</span><h2>'+escapeHTML(item.title)+'</h2><p class="work-byline">'+escapeHTML(item.author||"Criador não informado")+'</p><div class="work-meta">'+meta.map(v=>'<span>'+escapeHTML(v)+'</span>').join("")+'</div><div class="work-actions"><button class="add-button" data-work-add="'+escapeHTML(item.id)+'">＋ Adicionar à biblioteca</button>'+external+'</div></div></header><section class="work-info-block"><h3>Sinopse</h3><p data-work-synopsis>Buscando informações da obra…</p></section><section class="work-facts"><div class="work-fact"><span>Gêneros</span><b data-work-genres>A carregar…</b></div><div class="work-fact"><span>Situação</span><b data-work-status>A carregar…</b></div><div class="work-fact"><span>Publicação / estreia</span><b data-work-date>A carregar…</b></div><div class="work-fact"><span>Formato / extensão</span><b data-work-length>A carregar…</b></div></section><section class="work-info-block" data-work-extra><h3>Detalhes</h3><p>Consultando a base de dados para trazer mais informações…</p></section>'+volumeBlock+'<p class="work-note">Informações reunidas de catálogos externos. Disponibilidade, edições e traduções podem variar por região. O OrdemVerso não hospeda capítulos ou episódios.</p></article>';
 $("catalog-results").scrollIntoView({behavior:"smooth",block:"start"});
 loadWorkExtraInfo(item);
}
async function loadWorkExtraInfo(item){
 const page=$("catalog-results").querySelector("[data-work-page]");
 if(!page)return;
 const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 const sameTitle=(entry)=>[entry.title,entry.title_english,entry.title_japanese].some(t=>norm(t)===norm(item.title)||norm(t).includes(norm(item.title))||norm(item.title).includes(norm(t)));
 const put=(selector,value)=>{const node=page.querySelector(selector);if(node)node.textContent=value||"Não informado"};
 try{
  if(["Mangá","BL","Anime"].includes(item.type)){
   const anime=item.type==="Anime",endpoint=anime?"anime":"manga";
   const response=await catalogFetch("https://api.jikan.moe/v4/"+endpoint+"?q="+encodeURIComponent(item.title)+"&limit=10");
   const entry=(response.data||[]).find(sameTitle)||(response.data||[])[0];
   if(!entry)throw new Error("Sem correspondência");
   const genres=[...(entry.genres||[]),...(entry.themes||[])].map(g=>g.name);
   put("[data-work-synopsis]",entry.synopsis?.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim()||item.description);
   put("[data-work-genres]",genres.join(" · "));
   put("[data-work-status]",entry.status);
   put("[data-work-date]",anime?(entry.aired?.string||"Não informado"):(entry.published?.string||"Não informado"));
   put("[data-work-length]",anime?(entry.episodes?entry.episodes+" episódios":"Episódios não informados"):(entry.volumes?entry.volumes+" volumes":entry.chapters?entry.chapters+" capítulos":"Extensão não informada"));
   const extra=page.querySelector("[data-work-extra]");
   if(extra){
    const details=[anime?["Estúdio",(entry.studios||[]).map(v=>v.name).join(", ")]:["Demografia",(entry.demographics||[]).map(v=>v.name).join(", ")],["Classificação",entry.rating],["Popularidade",entry.popularity?"#"+entry.popularity:""],["Nota média",entry.score?entry.score+"/10":""]].filter(v=>v[1]);
    extra.innerHTML="<h3>Detalhes adicionais</h3><div class='work-extra-list'>"+details.map(v=>"<div><span>"+escapeHTML(v[0])+"</span><b>"+escapeHTML(v[1])+"</b></div>").join("")+"</div>";
   }
  }else{
   const response=await catalogFetch("https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent('intitle:"'+item.title+'"')+"&maxResults=8&printType=books");
   const entry=(response.items||[]).map(v=>v.volumeInfo||{}).find(v=>norm(v.title)===norm(item.title)||norm(v.title).includes(norm(item.title)))||(response.items||[])[0]?.volumeInfo;
   if(!entry)throw new Error("Sem correspondência");
   put("[data-work-synopsis]",entry.description||item.description);
   put("[data-work-genres]",(entry.categories||[]).join(" · "));
   put("[data-work-status]",entry.publisher||"Dados editoriais não informados");
   put("[data-work-date]",entry.publishedDate||"Não informado");
   put("[data-work-length]",entry.pageCount?entry.pageCount+" páginas":"Extensão não informada");
   const extra=page.querySelector("[data-work-extra]");
   if(extra)extra.innerHTML="<h3>Detalhes editoriais</h3><div class='work-extra-list'>"+[["Editora",entry.publisher],["Idioma",entry.language],["ISBN",entry.industryIdentifiers?.map(v=>v.identifier).join(" · ")],["Avaliações",entry.averageRating?entry.averageRating+"/5":"" ]].filter(v=>v[1]).map(v=>"<div><span>"+escapeHTML(v[0])+"</span><b>"+escapeHTML(v[1])+"</b></div>").join("")+"</div>";
  }
 }catch(error){
  put("[data-work-synopsis]",item.description||"Não foi possível carregar uma sinopse agora. Tente novamente mais tarde.");
  put("[data-work-genres]","Consulte a fonte da obra");
  put("[data-work-status]","Informação indisponível");
  put("[data-work-date]",item.year||"Não informado");
  put("[data-work-length]","Não informado");
  const extra=page.querySelector("[data-work-extra]");if(extra)extra.innerHTML="<h3>Mais informações</h3><p>Não encontramos dados adicionais nesta consulta. A página continua disponível com os dados básicos do catálogo.</p>";
 }
}
function closeCatalogWork(){
 if(!catalogDetailOpen)return;
 catalogDetailOpen=false;
 if((location.hash||"").startsWith("#obra/")){
   history.back();
   return;
 }
 renderCatalogResults(catalogItems);
}


function updateCatalogCoverImages(list){
  const cards=$("catalog-results").querySelectorAll("[data-catalog-card-index]");
  cards.forEach(card=>{
    const item=list[Number(card.dataset.catalogCardIndex)];
    if(!item||!item.cover)return;
    const cover=card.querySelector(".catalog-cover");
    if(!cover)return;
    const current=cover.querySelector("img");
    if(current){if(current.getAttribute("src")!==item.cover)current.src=item.cover;return}
    const img=document.createElement("img");
    img.src=item.cover;img.alt="Capa de "+item.title;img.loading="lazy";img.referrerPolicy="no-referrer";
    cover.replaceChildren(img);
  });
}
function groupVolumes(results){
  const groups=new Map();
  results.forEach(book=>{
    const raw=book.title||"";
    const match=raw.match(/^(.*?)(?:[,;:]?\s*(?:vol(?:ume)?\.?|v\.?|#)\s*\d+|\s+\d+\s*\(.*\))$/i);
    const base=(match?match[1]:raw).replace(/[,:;–-]+$/,"").trim();
    const key=base.toLocaleLowerCase("pt-BR");
    if(!groups.has(key))groups.set(key,{...book,title:base||raw,volumes:[]});
    const group=groups.get(key);
    if(match||book.volumeNumber){
      group.volumes.push({title:raw,url:book.url});
      if(!group.cover&&book.cover)group.cover=book.cover;
      if(!group.author&&book.author)group.author=book.author;
      if(!group.year||Number(book.year)<Number(group.year))group.year=book.year;
    }else if(!group.cover&&book.cover)group.cover=book.cover;
  });
  return [...groups.values()].map(group=>{
    if(group.volumes.length===1)group.volumes=[];
    if(group.volumes.length>1)group.volumes.sort((a,b)=>a.title.localeCompare(b.title,"pt-BR",{numeric:true}));
    return group;
  });
}
function loadInterestChoices(){
  try{return JSON.parse(localStorage.getItem("ordemverso-interests")||"[]")}catch{return []}
}
function renderInterestChoices(){
  const saved=loadInterestChoices();
  document.querySelectorAll('input[name="interest"]').forEach(input=>input.checked=saved.includes(input.value));
  if(saved.length)$("interest-status").textContent="Seus gostos estão salvos. Você pode alterá-los a qualquer momento.";
}
$("save-interests").addEventListener("click",()=>{
  const selected=[...document.querySelectorAll('input[name="interest"]:checked')].map(input=>input.value);
  localStorage.setItem("ordemverso-interests",JSON.stringify(selected));
  $("interest-status").textContent=selected.length?"Preferências salvas!":"Preferências limpas. Você pode explorar livremente.";
});
document.querySelectorAll("[data-example]").forEach(button=>button.addEventListener("click",()=>{
  $("catalog-query").value=button.dataset.example;
  $("catalog-type").value=button.dataset.kind;
  $("catalog-by-author").checked=button.dataset.author==="true";
  searchCatalog();
}));
renderInterestChoices();
const catalogResponseCache=new Map();
async function catalogFetch(url){
  if(catalogResponseCache.has(url))return catalogResponseCache.get(url);
  const pending=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
    try{const response=await fetch(url,{headers:{"Accept":"application/json"},signal:controller.signal});if(!response.ok)throw new Error("A fonte de catálogo respondeu com erro ("+response.status+").");return await response.json()}
    finally{clearTimeout(timer)}
  })();
  catalogResponseCache.set(url,pending);
  try{return await pending}catch(error){catalogResponseCache.delete(url);throw error}
}
let catalogSearchSequence=0;
async function searchCatalog(){
  const query=$("catalog-query").value.trim();
  const sequence=++catalogSearchSequence,type=$("catalog-type").value,byAuthor=$("catalog-by-author").checked;
  if(!query){
    const found=allCatalogItems.filter(item=>type==="BL"?item.shelf==="BL — Boys' Love":type==="Novel chinesa"?item.type==="Novel chinesa":type==="Novel"?item.type==="Novel":item.type===type);
    const localCache=(()=>{try{return JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{return {}}})();
    const norm=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    found.forEach(item=>{if(!item.cover&&localCache[norm(item.title)])item.cover=localCache[norm(item.title)]});
    renderCatalogResults(found);
    await loadCatalogCoverCache(found);
    updateCatalogCoverImages(found);
    const label=type==="BL"?"BLs":type==="Novel chinesa"?"novels chinesas":type==="Anime"?"animes":type==="HQ"?"HQs":type==="Mangá"?"mangás":"light novels e romances";
    $("catalog-status").textContent=found.length+" "+label+" disponíveis. Escolha uma obra para ver mais.";
    return;
  }
  $("catalog-search").disabled=true;$("catalog-status").textContent="Buscando: "+query+"…";
  $("catalog-results").innerHTML='<div class="catalog-loading">Procurando títulos e capas…</div>';
  try{
    let results=[];
    if(type==="Novel"||type==="Novel chinesa"){
      const googleUrl="https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent((byAuthor?"inauthor:":"intitle:")+query)+"&maxResults=20&printType=books";
      const data=await catalogFetch(googleUrl);
      if(sequence!==catalogSearchSequence)return;
      results=(data.items||[]).map(entry=>{
        const info=entry.volumeInfo||{};
        return {id:"google-"+entry.id,title:info.title||"",author:(info.authors||[]).join(", "),type:type==="Novel chinesa"?"Novel chinesa":"Novel",year:info.publishedDate?.slice(0,4)||"",cover:info.imageLinks?.thumbnail||info.imageLinks?.smallThumbnail||"",url:info.infoLink||"https://books.google.com/books?q="+encodeURIComponent(query),description:info.description||""};
      }).filter(item=>item.title);
    }else if(type==="Anime"){
      const data=await catalogFetch("https://api.jikan.moe/v4/anime?q="+encodeURIComponent(query)+"&limit=20&order_by=popularity&sort=asc");
      if(sequence!==catalogSearchSequence)return;
      results=(data.data||[]).map(m=>({id:"jikan-anime-"+m.mal_id,title:m.title,author:(m.studios||[]).map(a=>a.name).join(", "),type:"Anime",year:m.year||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||"",shelf:"Animes"})).filter(x=>x.title);
    }else if(type==="BL"){
      const norm=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
      const normalizedQuery=norm(query);
      const words=normalizedQuery.split(" ").filter(w=>w.length>1);
      const matchesQuery=(...titles)=>{
        const hay=titles.map(norm).filter(Boolean);
        return hay.some(t=>t===normalizedQuery || t.includes(normalizedQuery) || normalizedQuery.includes(t) || (words.length && words.every(w=>t.includes(w))));
      };
      const localBL=(allCatalogItems.length?allCatalogItems:catalogItems).filter(item=>item.shelf==="BL — Boys' Love"&&matchesQuery(item.title,item.author,item.description));
      let remoteBL=[];
      try{
        const data=await catalogFetch("https://api.jikan.moe/v4/manga?genres=28&q="+encodeURIComponent(query)+"&limit=25&order_by=popularity&sort=asc");
        if(sequence!==catalogSearchSequence)return;
        remoteBL=(data.data||[]).map(m=>({id:"jikan-bl-"+m.mal_id,title:m.title,titleEnglish:m.title_english||"",titleJapanese:m.title_japanese||"",author:(m.authors||[]).map(a=>a.name).join(", "),type:"Mangá",year:m.published?.from?.slice(0,4)||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||"",shelf:"BL — Boys' Love"}))
          .filter(x=>x.title&&matchesQuery(x.title,x.titleEnglish,x.titleJapanese,x.author));
      }catch(error){console.warn("BL remoto:",error)}
      const merged=[...localBL.map(item=>({...item,shelf:"BL — Boys' Love"})),...remoteBL];
      const seen=new Set();
      results=merged.filter(item=>{const k=norm(item.title); if(!k||seen.has(k)) return false; seen.add(k); return true;});
    }else if(type==="Mangá"){
      if(byAuthor){
        const people=await catalogFetch("https://api.jikan.moe/v4/people?q="+encodeURIComponent(query)+"&limit=3");
        if(sequence!==catalogSearchSequence)return;
        const matches=(people.data||[]).slice(0,3);
        const batches=await Promise.all(matches.map(person=>catalogFetch("https://api.jikan.moe/v4/people/"+person.mal_id+"/manga").catch(()=>({data:[]}))));
        batches.forEach((batch,index)=>(batch.data||[]).forEach(entry=>{const m=entry.manga||entry;if(m.mal_id)results.push({id:"jikan-"+m.mal_id,title:m.title||"Sem título",author:matches[index].name,type:"Mangá",year:m.published?.from?.slice(0,4)||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||""})}));
      }else{
        const normalizeTitle=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
        const jikanSearch=catalogFetch("https://api.jikan.moe/v4/manga?q="+encodeURIComponent(query)+"&limit=15&order_by=popularity&sort=asc").then(data=>(data.data||[]).map(m=>({id:"jikan-"+m.mal_id,title:m.title,author:(m.authors||[]).map(a=>a.name).join(", "),type:"Mangá",year:m.published?.from?.slice(0,4)||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||""})).filter(x=>x.title));
        const openLibrarySearch=catalogFetch("https://openlibrary.org/search.json?title="+encodeURIComponent(query)+"&subject=manga&limit=15&fields=key,title,author_name,first_publish_year,cover_i").then(data=>(data.docs||[]).filter(b=>b.title).map(b=>({id:"openlibrary-manga-"+b.key,title:b.title,author:(b.author_name||[]).join(", "),type:"Mangá",year:b.first_publish_year||"",cover:b.cover_i?"https://covers.openlibrary.org/b/id/"+b.cover_i+"-L.jpg":"",url:"https://openlibrary.org"+b.key,description:"Registro bibliográfico do Open Library."})));
        const settled=await Promise.allSettled([jikanSearch,openLibrarySearch]);
        if(sequence!==catalogSearchSequence)return;
        const candidates=settled.flatMap(r=>r.status==="fulfilled"&&Array.isArray(r.value)?r.value:[]);
        const normalizedQuery=normalizeTitle(query);
        results=candidates.filter(x=>{
          const title=normalizeTitle(x.title);
          return title.includes(normalizedQuery)||normalizedQuery.includes(title)||normalizedQuery.split(" ").filter(Boolean).some(word=>word.length>2&&title.includes(word));
        });
        if(!results.length)results=candidates;
      }
    }else{
      const field=byAuthor?"author":"title";
      const subject="comics";
      const url="https://openlibrary.org/search.json?"+field+"="+encodeURIComponent(query)+"&subject="+subject+"&limit=20&fields=key,title,author_name,first_publish_year,cover_i,subject";
      const data=await catalogFetch(url);if(sequence!==catalogSearchSequence)return;
      results=(data.docs||[]).filter(b=>b.title).map(b=>({id:"openlibrary-"+b.key,title:b.title,author:(b.author_name||[]).join(", "),type:"HQ",year:b.first_publish_year||"",cover:b.cover_i?"https://covers.openlibrary.org/b/id/"+b.cover_i+"-L.jpg":"",url:"https://openlibrary.org"+b.key,description:"Registro bibliográfico do Open Library."}));
    }
    const normKey=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const seen=new Set();results=results.filter(x=>{const k=normKey(x.title)||x.id; if(!k||seen.has(k))return false;seen.add(k);return true}).slice(0,30);
    if(type==="Mangá"&&!byAuthor)results=groupVolumes(results);
    if(sequence!==catalogSearchSequence)return;
    const withCovers=results.filter(x=>!!x.cover);
    await loadCatalogCoverCache(results);
    if(sequence!==catalogSearchSequence)return;
    renderCatalogResults(results.map(x=>({...x,shelf:x.shelf|| (type==="BL"?"BL — Boys' Love":type==="Anime"?"Animes":type==="Novel chinesa"?"Novels chinesas":"")})));
    if(withCovers.length)cacheCatalogCovers(withCovers);
    $("catalog-status").textContent=results.length+" título(s) encontrado(s). Verificando capas ausentes…";
    const missing=results.filter(x=>!x.cover);
    const enriched=await ensureRealCovers(missing);
    if(sequence!==catalogSearchSequence)return;
    const enrichedWithCovers=enriched.filter(x=>!!x.cover);
    const enrichedIds=new Set(enrichedWithCovers.map(x=>x.id));
    const finalResults=[...withCovers,...enrichedWithCovers,...results.filter(x=>!x.cover&&!enrichedIds.has(x.id))];
    renderCatalogResults(finalResults.map(x=>({...x,shelf:x.shelf||(type==="BL"?"BL — Boys' Love":type==="Anime"?"Animes":type==="Novel chinesa"?"Novels chinesas":"")})));
    $("catalog-status").textContent=finalResults.length+" título(s) encontrado(s); "+(finalResults.filter(x=>x.cover).length)+" com capa disponível.";
    if(!finalResults.length)$("catalog-status").textContent="Nenhum título encontrado. Tente outro termo ou confira a grafia.";
  }catch(error){
    if(sequence!==catalogSearchSequence)return;
    $("catalog-status").textContent=error.name==="AbortError"?"A busca demorou demais. Tente novamente.":"Não foi possível consultar o catálogo agora. "+error.message;
    $("catalog-results").innerHTML='<div class="catalog-empty">Tente novamente em instantes.</div>';
  }finally{if(sequence===catalogSearchSequence)$("catalog-search").disabled=false}
}
$("catalog-search").addEventListener("click",searchCatalog);
$("catalog-type").addEventListener("change",()=>{$("catalog-query").value="";$("catalog-status").textContent="Categoria selecionada. Toque em Explorar para ver as obras."});
$("catalog-query").addEventListener("keydown",e=>{if(e.key==="Enter")searchCatalog()});
$("catalog-results").addEventListener("click",e=>{
  const back=e.target.closest("[data-work-back]");if(back){closeCatalogWork();return}
  const detail=e.target.closest("[data-catalog-detail]");if(detail){openCatalogWork(catalogItems[Number(detail.dataset.catalogDetail)]);return}
  const workAdd=e.target.closest("[data-work-add]");
  if(workAdd){
    const found=catalogItems.find(x=>String(x.id)===workAdd.dataset.workAdd);if(!found)return;
    if(items.some(item=>item.title.toLowerCase()===found.title.toLowerCase()&&item.type===found.type)){$("catalog-status").textContent="Esse título já está na sua biblioteca.";return}
    items.unshift({id:"catalog-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),title:found.title,type:found.type,universe:"",author:found.author,status:"Quero começar",progress:0,total:found.volumes?.length||0,description:found.description||"",link:found.url||"",cover_url:found.cover||"",favorite:false,created:Date.now()});
    save();$("catalog-status").textContent="Adicionado à sua biblioteca.";workAdd.textContent="✓ Adicionado à biblioteca";workAdd.disabled=true;return;
  }
  const button=e.target.closest("[data-catalog-add]");if(!button)return;
  const found=catalogItems[Number(button.dataset.catalogAdd)];if(!found)return;
  if(items.some(item=>item.title.toLowerCase()===found.title.toLowerCase()&&item.type===found.type)){
    $("catalog-status").textContent="Esse título já está na sua biblioteca.";return;
  }
  items.unshift({id:"catalog-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),title:found.title,type:found.type,universe:"",author:found.author,status:"Quero começar",progress:0,total:found.volumes?.length||0,description:(found.description||"")+(found.volumes?.length?" Coleção agrupada com "+found.volumes.length+" volumes: "+found.volumes.map(v=>v.title).join("; "):""),link:found.url||"",cover_url:found.cover||"",favorite:false,created:Date.now()});
  save();$("catalog-status").textContent="Adicionado à sua biblioteca.";
});

async function performSignedInUserSync(user){
  currentUser=user;cloudReady=false;
  $("auth-label").textContent=user?user.email:"Entrar / Criar conta";
  $("auth-logout").hidden=!user;
  if(!user){render();return}
  const [{data:remoteItems,error:itemError},{data:remoteChecks,error:checkError}]=await Promise.all([
    supabase.from("library_items").select("*").eq("user_id",user.id),
    supabase.from("guide_progress").select("*").eq("user_id",user.id)
  ]);
  if(itemError||checkError){$("auth-message").textContent="Não foi possível carregar seus dados. Tente novamente.";console.error(itemError||checkError);return}
  await supabase.from("library_items").delete().eq("user_id",user.id).like("client_id","seed-%");
  const cleanRemoteItems=(remoteItems||[]).filter(row=>!String(row.client_id||"").startsWith("seed-"));
  const remoteMapped=cleanRemoteItems.map(row=>({id:row.client_id||row.id,title:row.title,type:row.type,universe:row.universe,author:row.author,status:row.status,progress:Number(row.progress)||0,total:Number(row.total)||0,description:row.description||"",link:row.link||"",favorite:!!row.favorite,cover_url:row.cover_url||"",created:Number(row.created)||Date.now()}));
  const local=loadItems();
  // Mescla segura: mantém itens locais que não existem no remoto e preserva progresso maior.
  const byId=new Map();
  remoteMapped.forEach(item=>byId.set(String(item.id),item));
  local.forEach(localItem=>{
    const key=String(localItem.id);
    const remote=byId.get(key);
    if(!remote){byId.set(key,localItem);return}
    // Conflito simples: preserva o maior progresso/status mais avançado e campos preenchidos.
    const statusRank={"Quero começar":0,"Em andamento":1,"Pausado":1,"Concluído":2};
    const merged={...remote};
    merged.progress=Math.max(Number(remote.progress)||0,Number(localItem.progress)||0);
    merged.total=Math.max(Number(remote.total)||0,Number(localItem.total)||0);
    merged.favorite=!!remote.favorite||!!localItem.favorite;
    merged.cover_url=remote.cover_url||localItem.cover_url||"";
    merged.description=(remote.description||"").length>=(localItem.description||"").length?remote.description:localItem.description;
    merged.link=remote.link||localItem.link||"";
    merged.universe=remote.universe||localItem.universe||"";
    merged.author=remote.author||localItem.author||"";
    if((statusRank[localItem.status]||0)>(statusRank[remote.status]||0))merged.status=localItem.status;
    if(merged.total>0&&merged.progress>=merged.total)merged.status="Concluído";
    merged.created=Math.min(Number(remote.created)||Date.now(),Number(localItem.created)||Date.now());
    byId.set(key,merged);
  });
  items=Array.from(byId.values()).filter(item=>item&&item.id!=null&&!String(item.id).startsWith("seed-"));
  // Envia ao remoto o que veio do local/mescla (upsert).
  if(items.length){
    const rows=items.map(item=>({user_id:user.id,client_id:String(item.id),title:item.title,type:item.type,universe:item.universe||"",author:item.author||"",status:item.status,progress:Math.max(0,Number(item.progress)||0),total:Math.max(0,Number(item.total)||0),description:item.description||"",link:item.link||"",favorite:!!item.favorite,cover_url:item.cover_url||"",created:Number(item.created)||Date.now()}));
    const {error}=await supabase.from("library_items").upsert(rows,{onConflict:"user_id,client_id"});
    if(error)console.error("Sync merge library:",error);
  }
  const mergedChecks=loadOrderChecks();
  (remoteChecks||[]).forEach(row=>{mergedChecks[row.guide_id+"-"+row.entry_index]=!!row.completed||!!mergedChecks[row.guide_id+"-"+row.entry_index]});
  orderChecks=mergedChecks;
  // Sobe checks locais que ainda não estavam no remoto.
  const checkRows=Object.entries(orderChecks).map(([key,completed])=>{const sep=key.lastIndexOf("-");const guideId=key.slice(0,sep);const entryIndex=Number(key.slice(sep+1));return guideId&&Number.isInteger(entryIndex)&&entryIndex>=0?{user_id:user.id,guide_id:guideId,entry_index:entryIndex,completed:!!completed}:null}).filter(Boolean);
  if(checkRows.length){const {error}=await supabase.from("guide_progress").upsert(checkRows,{onConflict:"user_id,guide_id,entry_index"});if(error)console.error("Sync merge checks:",error)}
  safeStorageSet(STORAGE_KEY,JSON.stringify(items));
  safeStorageSet("ordemverso-order-checks",JSON.stringify(orderChecks));
  cloudReady=true;render();
}
let syncingUserId=null;
let syncingUserPromise=null;
async function syncSignedInUser(user){
  if(!user)return;
  if(syncingUserId===user.id&&syncingUserPromise)return syncingUserPromise;
  syncingUserId=user.id;
  syncingUserPromise=performSignedInUserSync(user);
  try{return await syncingUserPromise}
  finally{if(syncingUserId===user.id){syncingUserId=null;syncingUserPromise=null}}
}
async function authAction(mode){
  const email=$("auth-email").value.trim(),password=$("auth-password").value;
  $("auth-message").textContent="Conectando ao serviço de conta...";
  try{await ensureSupabase()}catch(error){$("auth-message").textContent="A sincronização está indisponível agora. Sua biblioteca local continua funcionando.";console.error(error);return}
  $("auth-message").textContent=mode==="signup"?"Criando sua conta...":"Entrando...";
  let result;
  try{result=mode==="signup"?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password})}
  catch(error){$("auth-message").textContent="Não foi possível conectar agora. Verifique sua internet e tente novamente.";console.error("Auth request:",error);return}
  if(result.error){$("auth-message").textContent=result.error.message;return}
  if(mode==="signup"&&!result.data.session){$("auth-message").textContent="Conta criada! Verifique seu e-mail para confirmar o cadastro e depois entre.";return}
  $("auth-message").textContent="Conectado!";
  await syncSignedInUser(result.data.user);
  setTimeout(()=>$("auth-dialog").close(),350);
}
$("auth-open").addEventListener("click",()=>{$("auth-message").textContent=currentUser?"Conta conectada: "+currentUser.email:""});
$("auth-close").addEventListener("click",()=>$("auth-dialog").close());
$("auth-signup").addEventListener("click",()=>authAction("signup"));
$("auth-form").addEventListener("submit",e=>{e.preventDefault();authAction("login")});
$("auth-logout").addEventListener("click",async()=>{
  try{if(supabase)await supabase.auth.signOut()}catch(error){console.warn("Logout:",error)}
  currentUser=null;cloudReady=false;
  // Preserva a biblioteca local ao sair (não apaga dados do visitante/dispositivo).
  items=loadItems();
  orderChecks=loadOrderChecks();
  $("auth-label").textContent="Entrar / Criar conta";
  $("auth-logout").hidden=true;
  $("auth-message").textContent="Você saiu da conta. Sua biblioteca local continua neste dispositivo.";
  $("auth-dialog").close();
  render();
});
// O SDK do Supabase é carregado em segundo plano para nunca bloquear a navegação.
ensureSupabase().then(()=>{
  supabase.auth.getSession().then(({data})=>{if(data.session)syncSignedInUser(data.session.user)}).catch(error=>console.error("Auth session:",error));
  supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user&&!currentUser)syncSignedInUser(session.user);if(!session){currentUser=null;cloudReady=false}});
}).catch(error=>console.warn("Sincronização em segundo plano indisponível:",error));

const rawHash=(location.hash||"");
const initialView=rawHash.replace("#/","");
if(rawHash.startsWith("#obra/")){
  activeView="discover";document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));
}else if(["library","discover","orders","favorites"].includes(initialView)){
  activeView=initialView;document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));
}
render();
