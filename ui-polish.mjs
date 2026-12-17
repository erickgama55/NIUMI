const root=document.documentElement;
const sidebar=document.getElementById("sidebar");
const menuToggle=document.getElementById("menuToggle");
const mobileMenu=document.getElementById("mobileMenu");
const topActions=document.querySelector(".top-actions");
const themeKey="niumi-ui-theme";
const backdrop=document.createElement("div");
backdrop.className="drawer-backdrop";
backdrop.setAttribute("aria-hidden","true");
document.body.append(backdrop);
function drawerOpen(){return window.matchMedia("(max-width: 700px)").matches&&sidebar?.classList.contains("open")}
let drawerWasOpen=false;
function syncDrawer(){
 const open=drawerOpen();
 backdrop.classList.toggle("is-visible",open);
 document.body.classList.toggle("drawer-open",open);
 if(menuToggle)menuToggle.setAttribute("aria-expanded",String(open));
 if(mobileMenu)mobileMenu.setAttribute("aria-expanded",String(open));
 if(open&&!drawerWasOpen)sidebar?.querySelector("[data-page]:not([hidden])")?.focus({preventScroll:true});
 if(!open&&drawerWasOpen)menuToggle?.focus({preventScroll:true});
 drawerWasOpen=open;
}
function closeDrawer(){sidebar?.classList.remove("open");syncDrawer()}
backdrop.addEventListener("click",closeDrawer);
document.addEventListener("keydown",event=>{
 if(!drawerOpen())return;
 if(event.key==="Escape"){event.preventDefault();closeDrawer();return}
 if(event.key==="Tab"){
  const focusable=[...sidebar.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length>0);
  if(!focusable.length){event.preventDefault();return}
  const first=focusable[0],last=focusable[focusable.length-1];
  if(!sidebar.contains(document.activeElement)){event.preventDefault();(event.shiftKey?last:first).focus()}
  else if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
 }
});
sidebar?.addEventListener("click",event=>{if(event.target.closest("[data-page],[data-open]"))requestAnimationFrame(syncDrawer)});
menuToggle?.addEventListener("click",()=>requestAnimationFrame(syncDrawer));
mobileMenu?.addEventListener("click",()=>requestAnimationFrame(syncDrawer));
new MutationObserver(syncDrawer).observe(sidebar,{attributes:true,attributeFilter:["class"]});
window.addEventListener("resize",syncDrawer,{passive:true});
const dynamicPage=document.getElementById("dynamicPage");
if(dynamicPage)new MutationObserver(()=>{if(dynamicPage.classList.contains("hidden"))return;dynamicPage.classList.remove("page-enter");void dynamicPage.offsetWidth;dynamicPage.classList.add("page-enter")}).observe(dynamicPage,{childList:true});
function applyTheme(theme){const dark=theme==="dark";root.dataset.theme=dark?"dark":"light";const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=dark?"#10191b":"#f3f8f5";const btn=document.getElementById("themeToggle");if(btn){btn.textContent=dark?"☀":"☾";btn.setAttribute("aria-label",dark?"Activar modo claro":"Activar modo oscuro");btn.setAttribute("title",dark?"Modo claro":"Modo oscuro");btn.setAttribute("aria-pressed",String(dark))}}
let savedTheme="light";try{savedTheme=localStorage.getItem(themeKey)==="dark"?"dark":"light"}catch{}
const themeButton=document.createElement("button");themeButton.type="button";themeButton.id="themeToggle";themeButton.className="theme-toggle";themeButton.addEventListener("click",()=>{const next=root.dataset.theme==="dark"?"light":"dark";applyTheme(next);try{localStorage.setItem(themeKey,next)}catch{}});
if(topActions)topActions.insertBefore(themeButton,topActions.firstChild);
applyTheme(savedTheme);
syncDrawer();
