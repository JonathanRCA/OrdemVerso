const STORAGE_KEY = "ordemverso-library-v1";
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
function loadOrderChecks(){try{return JSON.parse(localStorage.getItem("ordemverso-order-checks")||"{}")}catch{return {}}}
function saveOrderChecks(){localStorage.setItem("ordemverso-order-checks",JSON.stringify(orderChecks))}
const $ = (id) => document.getElementById(id);
function loadItems(){try{const saved=localStorage.getItem(STORAGE_KEY);const parsed=saved?JSON.parse(saved):[];return parsed.filter(item=>!String(item.id).startsWith("seed-"))}catch{return []}}
function save(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify(items));
  render();
  if(currentUser&&cloudReady&&supabase){
    cloudSaving=cloudSaving.then(async()=>{
      const rows=items.map(item=>({user_id:currentUser.id,client_id:String(item.id),title:item.title,type:item.type,universe:item.universe||"",author:item.author||"",status:item.status,progress:item.progress||0,total:item.total||0,description:item.description||"",link:item.link||"",favorite:!!item.favorite,cover_url:item.cover_url||"",created:item.created||Date.now()}));
      if(rows.length){const {error}=await supabase.from("library_items").upsert(rows,{onConflict:"user_id,client_id"});if(error)console.error("Cloud save:",error)}
    }).catch(error=>console.error("Cloud save:",error));
  }
}
function escapeHTML(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function progressPercent(item){if(item.total>0)return Math.min(100,Math.round(item.progress/item.total*100));return item.status==="Concluído"?100:0}
function renderStats(){
  $("stat-total").textContent=items.length;
  $("stat-done").textContent=items.filter(x=>x.status==="Concluído").length;
  $("stat-progress").textContent=items.filter(x=>x.status==="Em andamento").length;
  $("stat-planned").textContent=items.filter(x=>x.status==="Quero começar").length;
  $("count-hq").textContent=items.filter(x=>x.type==="HQ").length;
  $("count-manga").textContent=items.filter(x=>x.type==="Mangá").length;
  $("count-anime").textContent=items.filter(x=>x.type==="Anime").length;
  $("count-novel").textContent=items.filter(x=>x.type==="Novel").length;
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
    return `<article class="title-card"><div class="cover ${kind}">${item.cover_url?`<img src="${escapeHTML(item.cover_url)}" alt="Capa de ${escapeHTML(item.title)}" loading="lazy" referrerpolicy="no-referrer">`:`<div class="cover-word">${escapeHTML(item.title)}</div>`}<span class="cover-tag">${escapeHTML(item.type.toUpperCase())}</span></div><div class="card-content"><div class="card-top"><h3 class="card-title">${escapeHTML(item.title)}</h3><button class="favorite-btn ${item.favorite?"active":""}" data-favorite="${item.id}" title="Favoritar">${item.favorite?"♥":"♡"}</button></div><div class="card-meta">${escapeHTML(item.universe||"Sem universo")} · ${escapeHTML(item.author||"Autor não informado")}</div><div class="status-line"><span class="status-pill ${statusClass}">${escapeHTML(item.status)}</span><span>${progressText}</span></div><div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div><div class="card-actions"><button data-edit="${item.id}">Editar</button><button data-next="${item.id}">Atualizar progresso</button>${item.link?'<button data-link="'+escapeHTML(item.id)+'">Link oficial ↗</button>':""}</div></div></article>`;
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
  const item={id:id||"item-"+Date.now(),title:$("field-title").value.trim(),type:$("field-type").value,status:$("field-status").value,universe:$("field-universe").value.trim(),author:$("field-author").value.trim(),progress:Math.max(0,Number($("field-progress").value)||0),total:Math.max(0,Number($("field-total").value)||0),link:$("field-link").value.trim(),description:$("field-description").value.trim(),cover_url:"",favorite:false,created:Date.now()};
  if(item.total>0)item.progress=Math.min(item.progress,item.total);
  const old=items.find(x=>x.id===id);if(old){item.favorite=old.favorite;item.cover_url=old.cover_url||"";}
  if(id)items=items.map(x=>x.id===id?item:x);else items.unshift(item);
  save();$("title-dialog").close();
});
$("title-grid").addEventListener("click",e=>{
  const fav=e.target.closest("[data-favorite]");if(fav){const item=items.find(x=>x.id===fav.dataset.favorite);item.favorite=!item.favorite;save();return}
  const edit=e.target.closest("[data-edit]");if(edit){openDialog(items.find(x=>x.id===edit.dataset.edit));return}
  const next=e.target.closest("[data-next]");if(next){const item=items.find(x=>x.id===next.dataset.next);if(item.total>0)item.progress=Math.min(item.total,item.progress+1);else item.progress++;if(item.total>0&&item.progress>=item.total)item.status="Concluído";else item.status="Em andamento";save();return}
  const link=e.target.closest("[data-link]");if(link){const item=items.find(x=>x.id===link.dataset.link);if(item?.link)window.open(item.link,"_blank","noopener,noreferrer")}
});
$("search-input").addEventListener("input",renderCards);
["type-filter","status-filter","sort-filter"].forEach(id=>$(id).addEventListener("change",renderCards));
document.querySelectorAll(".chip").forEach(chip=>chip.addEventListener("click",()=>{quickStatus=chip.dataset.status;document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c===chip));$("status-filter").value="Todos";renderCards()}));
document.querySelectorAll(".nav-item,[data-view]").forEach(btn=>btn.addEventListener("click",()=>{activeView=btn.dataset.view;quickStatus="Todos";document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c.dataset.status==="Todos"));$("status-filter").value="Todos";render()}));
document.querySelector(".brand")?.addEventListener("click",e=>{e.preventDefault();activeView="library";quickStatus="Todos";document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view==="library"));$("status-filter").value="Todos";render();window.scrollTo({top:0,behavior:"smooth"})});
document.querySelectorAll("[data-filter-type]").forEach(btn=>btn.addEventListener("click",()=>{$("type-filter").value=btn.dataset.filterType;activeView="library";render()}));
$("clear-filters").addEventListener("click",()=>{$("search-input").value="";$("type-filter").value="Todos";$("status-filter").value="Todos";$("sort-filter").value="recent";quickStatus="Todos";document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c.dataset.status==="Todos"));render()});
$("theme-toggle").addEventListener("click",()=>document.body.classList.toggle("light-mode"));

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
async function loadFeaturedCatalog(){
  featuredLoaded=true;
  renderCatalogResults(featuredFallback);
  $("catalog-status").textContent="Seleção inicial pronta. Buscando capas e registros atualizados…";
  const timeoutFetch=url=>Promise.race([
    catalogFetch(url),
    new Promise((_,reject)=>setTimeout(()=>reject(new Error("Tempo esgotado")),6500))
  ]);
  const [mangaResult,comicsResult]=await Promise.allSettled([
    timeoutFetch("https://api.jikan.moe/v4/top/manga?limit=12"),
    timeoutFetch("https://openlibrary.org/search.json?subject=graphic+novels&limit=12&fields=key,title,author_name,first_publish_year,cover_i")
  ]);
  let manga=[],comics=[];
  if(mangaResult.status==="fulfilled"){
    manga=(mangaResult.value.data||[]).map(m=>({id:"jikan-"+m.mal_id,title:m.title,author:(m.authors||[]).map(a=>a.name).join(", "),type:"Mangá",year:m.published?.from?.slice(0,4)||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||"",shelf:"Mangás populares"}));
  }else{
    try{
      const fallback=await timeoutFetch("https://openlibrary.org/search.json?subject=manga&limit=12&fields=key,title,author_name,first_publish_year,cover_i");
      manga=(fallback.docs||[]).map(b=>({id:"openlibrary-manga-"+b.key,title:b.title,author:(b.author_name||[]).join(", "),type:"Mangá",year:b.first_publish_year||"",cover:b.cover_i?"https://covers.openlibrary.org/b/id/"+b.cover_i+"-L.jpg":"",url:"https://openlibrary.org"+b.key,description:"Registro bibliográfico do Open Library.",shelf:"Mangás populares"}));
    }catch{}
  }
  if(comicsResult.status==="fulfilled"){
    comics=(comicsResult.value.docs||[]).map(b=>({id:"openlibrary-"+b.key,title:b.title,author:(b.author_name||[]).join(", "),type:"HQ",year:b.first_publish_year||"",cover:b.cover_i?"https://covers.openlibrary.org/b/id/"+b.cover_i+"-L.jpg":"",url:"https://openlibrary.org"+b.key,description:"Registro bibliográfico do Open Library.",shelf:"HQs e graphic novels"}));
  }
  const curated=[
    ["Frieren e a Jornada para o Além","Kanehito Yamada","Mangá","Fantasia"],
    ["Dandadan","Yukinobu Tatsu","Mangá","Ação e comédia"],
    ["Sakamoto Days","Yuto Suzuki","Mangá","Ação e comédia"],
    ["Blue Lock","Muneyuki Kaneshiro","Mangá","Esportes"],
    ["Spy x Family","Tatsuya Endo","Mangá","Comédia"],
    ["Kaiju No. 8","Naoya Matsumoto","Mangá","Ação"],
    ["Chainsaw Man","Tatsuki Fujimoto","Mangá","Ação"],
    ["Jujutsu Kaisen","Gege Akutami","Mangá","Ação"],
    ["Tokyo Ghoul","Sui Ishida","Mangá","Terror e fantasia"],
    ["Monster","Naoki Urasawa","Mangá","Suspense"],
    ["20th Century Boys","Naoki Urasawa","Mangá","Mistério"],
    ["Pluto","Naoki Urasawa","Mangá","Ficção científica"],
    ["The Promised Neverland","Kaiu Shirai","Mangá","Suspense"],
    ["Haikyuu!!","Haruichi Furudate","Mangá","Esportes"],
    ["Slam Dunk","Takehiko Inoue","Mangá","Esportes"],
    ["Kaguya-sama: Love Is War","Aka Akasaka","Mangá","Romance e comédia"],
    ["Horimiya","HERO e Daisuke Hagiwara","Mangá","Romance"],
    ["Ao Haru Ride","Io Sakisaka","Mangá","Romance"],
    ["A Sign of Affection","suu Morishita","Mangá","Romance"],
    ["My Dress-Up Darling","Shinichi Fukuda","Mangá","Romance"],
    ["Wotakoi: Love Is Hard for Otaku","Fujita","Mangá","Romance e comédia"],
    ["The Fragrant Flower Blooms with Dignity","Saka Mikami","Mangá","Romance"],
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
    ["Fumando Atrás do Supermercado com Você","Jinushi","Mangá","Slice of life e romance"],
    ["Given","Natsuki Kizu","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Sasaki e Miyano","Shou Harusono","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Doukyusei (Classmates)","Asumiko Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Cherry Magic!","Yuu Toyota","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["My Love Mix-Up!","Wataru Hinekure e Aruko","Mangá","BL — Boys' Love","BL — Boys' Love"],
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
    ["No. 6","Atsuko Asano e Hinoki Kino","Mangá","BL — Boys' Love e ficção científica","BL — Boys' Love"],
    ["The Summer Hikaru Died","Mokumokuren","Mangá","BL — Boys' Love e terror","BL — Boys' Love"],
    ["Ten Count","Rihito Takarai","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Hitorijime My Hero","Memeco Arii","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Sekaiichi Hatsukoi","Shungiku Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Junjou Romantica","Shungiku Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Love Stage!!","Eiki Eiki e Taishi Zaou","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Yuri on Ice","Mitsurou Kubo","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Haru wo Daiteita","Youka Nitta","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Hana no Miyako de","Rihito Takarai","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Escape Journey","Ogeretsu Tanaka","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Pink Heart Jam","Shikke","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Therapy Game","Meguru Hinohara","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Yakuza’s Bias","Teki Yatsuda","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The (Pet) Detective Agency","Maki Masaki","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Fangs","Billy Balibally","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Coyote","Ranmaru Zariya","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["MADK","Ryo Suzuri","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Pizza Delivery Man and the Gold Palace","U-pi","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Semantic Error","J. Soori","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Payback","Fujoking","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Dangerous Convenience Store","945","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Love Tractor","Angrymonster","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The New Recruit","Zec","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["On or Off","A1","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Unintentional Love Story","PIBI","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Cherry Blossoms After Winter","Bamwoo","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Re:Zero - Starting Life in Another World","Tappei Nagatsuki","Novel","Fantasia"],
    ["Classroom of the Elite","Shogo Kinugasa","Novel","Drama e suspense"],
    ["That Time I Got Reincarnated as a Slime","Fuse","Novel","Fantasia"],
    ["Mushoku Tensei: Jobless Reincarnation","Rifujin na Magonote","Novel","Fantasia"],
    ["86—Eighty-Six","Asato Asato","Novel","Ficção científica"],
    ["The Rising of the Shield Hero","Aneko Yusagi","Novel","Fantasia"],
    ["Spice and Wolf","Isuna Hasekura","Novel","Fantasia e romance"],
    ["The Angel Next Door Spoils Me Rotten","Saekisan","Novel","Romance"],
    ["Alya Sometimes Hides Her Feelings in Russian","SunSunSun","Novel","Romance e comédia"],
    ["The Beginning After the End","TurtleMe","Novel","Fantasia"]
  ].map((entry,i)=>({id:"curated-"+i,title:entry[0],author:entry[1],type:entry[2],year:"",cover:"",url:"https://books.google.com/books?q="+encodeURIComponent(entry[0]),description:entry[3],shelf:entry[4]||(entry[2]==="Novel"?"Light novels e romances":"Mangás por gênero")}));
  const dynamic=[...groupVolumes(manga),...comics];
  const list=[...dynamic,...curated];
  const novelCount=curated.filter(item=>item.type==="Novel").length;
  const mangaCount=curated.filter(item=>item.type==="Mangá").length;
  const blCount=curated.filter(item=>item.shelf==="BL — Boys' Love").length;
  $("catalog-status").textContent="Catálogo carregado: "+mangaCount+" mangás, "+novelCount+" light novels/romances e "+blCount+" títulos BL. Carregando capas em segundo plano…";
  const enrichedList=await ensureRealCovers(list,()=>renderCatalogResults(list));
  renderCatalogResults(enrichedList);
  const coverCount=enrichedList.filter(item=>!!item.cover).length;
  $("catalog-status").textContent="Catálogo ampliado: "+mangaCount+" mangás, "+novelCount+" light novels/romances e "+blCount+" títulos BL. "+coverCount+" capas disponíveis.";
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
    try{
      const q="intitle:"+item.title+(author?" inauthor:"+author:"");
      const data=await catalogFetch("https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent(q)+"&maxResults=8&printType=books");
      const match=(data.items||[]).map(entry=>{const info=entry.volumeInfo||{};return {ok:similar(info.title),image:info.imageLinks?.thumbnail||info.imageLinks?.smallThumbnail||""}}).find(x=>x.ok&&x.image);
      if(match){item.cover=match.image.replace(/^http:/,"https:");return item}
    }catch(error){console.warn("Google Books capa:",item.title,error)}
    if(item.type==="Mangá"||item.type==="Anime"){
      try{
        const endpoint=item.type==="Anime"?"anime":"manga";
        const data=await catalogFetch("https://api.jikan.moe/v4/"+endpoint+"?q="+encodeURIComponent(item.title)+"&limit=8");
        const match=(data.data||[]).find(entry=>similar(entry.title)||similar(entry.title_english)||similar(entry.title_japanese));
        const image=match?.images?.jpg?.large_image_url||match?.images?.jpg?.image_url;
        if(image){item.cover=image;return item}
      }catch(error){console.warn("Jikan capa:",item.title,error)}
    }
    // AniList: fonte complementar para mangás e light novels.
    if(item.type==="Mangá"||item.type==="Novel"||item.type==="Anime"){
      try{
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
        let data;
        try{
          const response=await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({query:"query ($search: String, $type: MediaType) { Media(search: $search, type: $type) { title { romaji english native } coverImage { extraLarge large } } }",variables:{search:item.title,type:item.type==="Anime"?"ANIME":"MANGA"}}),signal:controller.signal});
          if(!response.ok)throw new Error("AniList indisponível");
          data=await response.json();
        }finally{clearTimeout(timer)}
        const match=(data.data?.Media?[data.data.Media]:[]).find(entry=>similar(entry.title?.english)||similar(entry.title?.romaji)||similar(entry.title?.native));
        const image=match?.coverImage?.extraLarge||match?.coverImage?.large;
        if(image){item.cover=image;return item}
      }catch(error){console.warn("AniList capa:",item.title,error)}
    }
    try{
      const data=await catalogFetch("https://openlibrary.org/search.json?title="+encodeURIComponent(item.title)+"&limit=8&fields=title,cover_i");
      const match=(data.docs||[]).find(entry=>similar(entry.title)&&entry.cover_i);
      if(match){item.cover="https://covers.openlibrary.org/b/id/"+match.cover_i+"-L.jpg";return item}
    }catch(error){console.warn("Open Library capa:",item.title,error)}
    return item;
  }
  async function worker(){while(cursor<workers.length){const item=workers[cursor++];await enrich(item);if(item.cover){const key=normalize(item.title);coverCache[key]=item.cover;try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(coverCache))}catch{};catalogCacheRequest({action:"put",items:[{title:item.title,cover_url:item.cover,source:item.id?.startsWith("jikan-")?"jikan":item.id?.startsWith("google-")?"google-books":"catalog"}]}).catch(error=>console.warn("Cache remoto de capas:",error))}onUpdate?.()}}
  await Promise.all(Array.from({length:6},()=>worker()));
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
    return heading+`<article class="catalog-card">
    <div class="catalog-cover">${x.cover?'<img src="'+escapeHTML(x.cover)+'" alt="Capa de '+escapeHTML(x.title)+'" loading="lazy" referrerpolicy="no-referrer">':'<div class="cover-placeholder"><b>'+escapeHTML(x.title.slice(0,2).toUpperCase())+'</b><small>capa indisponível</small></div>'}</div>
    <div class="catalog-card-body"><span class="catalog-type">${escapeHTML(x.type)} · ${escapeHTML(x.year||"Ano não informado")}</span>
    <h3>${escapeHTML(x.title)}</h3><p>${escapeHTML(x.author||"Autor não informado")}</p>
    ${x.volumes?.length?'<details class="volume-details"><summary>'+x.volumes.length+' volumes/edições encontrados</summary><ol>'+x.volumes.map(v=>'<li>'+escapeHTML(v.title)+'</li>').join("")+'</ol></details>':""}
    <button class="add-button" data-catalog-add="${i}">＋ ${x.volumes?.length?"Adicionar coleção":"Adicionar à biblioteca"}</button>
    ${x.url?'<a href="'+escapeHTML(x.url)+'" target="_blank" rel="noopener noreferrer">Ver registro ↗</a>':""}</div></article>`;
  }).join("");
  $("catalog-results").innerHTML=cards||'<div class="catalog-empty">Não encontramos uma capa real para estes títulos nesta fonte. Tente outra busca.</div>';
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
  if(!query){$("catalog-status").textContent="Digite um título ou nome de autor.";return}
  const sequence=++catalogSearchSequence,type=$("catalog-type").value,byAuthor=$("catalog-by-author").checked;
  $("catalog-search").disabled=true;$("catalog-status").textContent="Buscando: "+query+"…";
  $("catalog-results").innerHTML='<div class="catalog-loading">Procurando títulos e capas…</div>';
  try{
    let results=[];
    if(type==="Novel"){
      const googleUrl="https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent((byAuthor?"inauthor:":"intitle:")+query)+"&maxResults=20&printType=books";
      const data=await catalogFetch(googleUrl);
      if(sequence!==catalogSearchSequence)return;
      results=(data.items||[]).map(entry=>{
        const info=entry.volumeInfo||{};
        return {id:"google-"+entry.id,title:info.title||"",author:(info.authors||[]).join(", "),type:"Novel",year:info.publishedDate?.slice(0,4)||"",cover:info.imageLinks?.thumbnail||info.imageLinks?.smallThumbnail||"",url:info.infoLink||"https://books.google.com/books?q="+encodeURIComponent(query),description:info.description||""};
      }).filter(item=>item.title);
    }else if(type==="BL"){
      const normalizedQuery=query.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
      const matchesQuery=title=>{const normalized=String(title||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();return normalized.includes(normalizedQuery)||normalizedQuery.split(" ").some(word=>word.length>2&&normalized.includes(word))};
      const localBL=catalogItems.filter(item=>item.shelf==="BL — Boys' Love"&&matchesQuery(item.title));
      if(localBL.length){
        results=localBL.map(item=>({...item}));
      }else{
        const data=await catalogFetch("https://api.jikan.moe/v4/manga?genres=28&q="+encodeURIComponent(query)+"&limit=25&order_by=popularity&sort=asc");
        if(sequence!==catalogSearchSequence)return;
        results=(data.data||[]).map(m=>({id:"jikan-bl-"+m.mal_id,title:m.title,author:(m.authors||[]).map(a=>a.name).join(", "),type:"Mangá",year:m.published?.from?.slice(0,4)||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||"",shelf:"BL — Boys' Love"})).filter(x=>x.title&&matchesQuery(x.title));
      }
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
        const candidates=await Promise.any([jikanSearch,openLibrarySearch]);
        if(sequence!==catalogSearchSequence)return;
        const normalizedQuery=normalizeTitle(query);
        results=candidates.filter(x=>{
          const title=normalizeTitle(x.title);
          return title.includes(normalizedQuery)||normalizedQuery.includes(title)||normalizedQuery.split(" ").filter(Boolean).some(word=>word.length>2&&title.includes(word));
        });
        if(!results.length)results=candidates;
      }
    }else{
      const field=byAuthor?"author":"title";
      const subject=type==="Novel"?"fiction":"comics";
      const url="https://openlibrary.org/search.json?"+field+"="+encodeURIComponent(query)+"&subject="+subject+"&limit=20&fields=key,title,author_name,first_publish_year,cover_i,subject";
      const data=await catalogFetch(url);if(sequence!==catalogSearchSequence)return;
      results=(data.docs||[]).filter(b=>b.title).map(b=>({id:"openlibrary-"+b.key,title:b.title,author:(b.author_name||[]).join(", "),type:"HQ",year:b.first_publish_year||"",cover:b.cover_i?"https://covers.openlibrary.org/b/id/"+b.cover_i+"-L.jpg":"",url:"https://openlibrary.org"+b.key,description:"Registro bibliográfico do Open Library."}));
    }
    const seen=new Set();results=results.filter(x=>{const k=x.id||x.title.toLowerCase();if(seen.has(k))return false;seen.add(k);return true}).slice(0,30);
    if(type==="Mangá"&&!byAuthor)results=groupVolumes(results);
    if(sequence!==catalogSearchSequence)return;
    const withCovers=results.filter(x=>!!x.cover);
    renderCatalogResults(results.map(x=>({...x,shelf:x.shelf|| (type==="BL"?"BL — Boys' Love":"")})));
    if(withCovers.length)cacheCatalogCovers(withCovers);
    $("catalog-status").textContent=results.length+" título(s) encontrado(s). Verificando capas ausentes…";
    const missing=results.filter(x=>!x.cover);
    const enriched=await ensureRealCovers(missing);
    if(sequence!==catalogSearchSequence)return;
    const enrichedWithCovers=enriched.filter(x=>!!x.cover);
    const enrichedIds=new Set(enrichedWithCovers.map(x=>x.id));
    const finalResults=[...withCovers,...enrichedWithCovers,...results.filter(x=>!x.cover&&!enrichedIds.has(x.id))];
    renderCatalogResults(finalResults.map(x=>({...x,shelf:type==="BL"?"BL — Boys' Love":""})));
    $("catalog-status").textContent=finalResults.length+" título(s) encontrado(s); "+(finalResults.filter(x=>x.cover).length)+" com capa disponível.";
    if(!finalResults.length)$("catalog-status").textContent="Nenhum título encontrado. Tente outro termo ou confira a grafia.";
  }catch(error){
    if(sequence!==catalogSearchSequence)return;
    $("catalog-status").textContent=error.name==="AbortError"?"A busca demorou demais. Tente novamente.":"Não foi possível consultar o catálogo agora. "+error.message;
    $("catalog-results").innerHTML='<div class="catalog-empty">Tente novamente em instantes.</div>';
  }finally{if(sequence===catalogSearchSequence)$("catalog-search").disabled=false}
}
$("catalog-search").addEventListener("click",searchCatalog);
$("catalog-query").addEventListener("keydown",e=>{if(e.key==="Enter")searchCatalog()});
$("catalog-results").addEventListener("click",e=>{
  const button=e.target.closest("[data-catalog-add]");if(!button)return;
  const found=catalogItems[Number(button.dataset.catalogAdd)];if(!found)return;
  if(items.some(item=>item.title.toLowerCase()===found.title.toLowerCase()&&item.type===found.type)){
    $("catalog-status").textContent="Esse título já está na sua biblioteca.";return;
  }
  items.unshift({id:"catalog-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),title:found.title,type:found.type,universe:"",author:found.author,status:"Quero começar",progress:0,total:found.volumes?.length||0,description:(found.description||"")+(found.volumes?.length?" Coleção agrupada com "+found.volumes.length+" volumes: "+found.volumes.map(v=>v.title).join("; "):""),link:found.url||"",cover_url:found.cover||"",favorite:false,created:Date.now()});
  save();$("catalog-status").textContent="Adicionado à sua biblioteca.";
});

async function syncSignedInUser(user){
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
  const cleanRemoteItems=remoteItems.filter(row=>!String(row.client_id||"").startsWith("seed-"));
  if(cleanRemoteItems.length){
    items=cleanRemoteItems.map(row=>({id:row.client_id||row.id,title:row.title,type:row.type,universe:row.universe,author:row.author,status:row.status,progress:row.progress,total:row.total,description:row.description,link:row.link,favorite:row.favorite,cover_url:row.cover_url||"",created:Number(row.created)}));
  }else{
    const local=localStorage.getItem(STORAGE_KEY);
    if(local){
      try{items=JSON.parse(local).filter(item=>!String(item.id).startsWith("seed-"))}catch{items=[]}
      if(items.length){
        const rows=items.map(item=>({user_id:user.id,client_id:String(item.id),title:item.title,type:item.type,universe:item.universe||"",author:item.author||"",status:item.status,progress:item.progress||0,total:item.total||0,description:item.description||"",link:item.link||"",favorite:!!item.favorite,cover_url:item.cover_url||"",created:item.created||Date.now()}));
        const {error}=await supabase.from("library_items").upsert(rows,{onConflict:"user_id,client_id"});
        if(error)console.error("Import local library:",error);
      }
    }else items=[];
  }
  orderChecks={};
  remoteChecks.forEach(row=>{orderChecks[row.guide_id+"-"+row.entry_index]=row.completed});
  localStorage.setItem(STORAGE_KEY,JSON.stringify(items));
  localStorage.setItem("ordemverso-order-checks",JSON.stringify(orderChecks));
  cloudReady=true;render();
}
async function authAction(mode){
  const email=$("auth-email").value.trim(),password=$("auth-password").value;
  $("auth-message").textContent="Conectando ao serviço de conta...";
  try{await ensureSupabase()}catch(error){$("auth-message").textContent="A sincronização está indisponível agora. Sua biblioteca local continua funcionando.";console.error(error);return}
  $("auth-message").textContent=mode==="signup"?"Criando sua conta...":"Entrando...";
  const result=mode==="signup"?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password});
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
$("auth-logout").addEventListener("click",async()=>{if(supabase)await supabase.auth.signOut();currentUser=null;cloudReady=false;localStorage.removeItem(STORAGE_KEY);localStorage.removeItem("ordemverso-order-checks");$("auth-label").textContent="Entrar / Criar conta";$("auth-logout").hidden=true;$("auth-dialog").close();items=[];orderChecks={};render()});
// O SDK do Supabase é carregado em segundo plano para nunca bloquear a navegação.
ensureSupabase().then(()=>{
  supabase.auth.getSession().then(({data})=>{if(data.session)syncSignedInUser(data.session.user)}).catch(error=>console.error("Auth session:",error));
  supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user&&!currentUser)syncSignedInUser(session.user);if(!session){currentUser=null;cloudReady=false}});
}).catch(error=>console.warn("Sincronização em segundo plano indisponível:",error));

render();
