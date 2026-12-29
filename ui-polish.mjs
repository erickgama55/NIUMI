import { initNiumiLanguage } from "./i18n.mjs";
const root=document.documentElement;
const topActions=document.querySelector(".top-actions");
const themeKey="niumi-ui-theme";
const dynamicPage=document.getElementById("dynamicPage");
if(dynamicPage)new MutationObserver(()=>{if(dynamicPage.classList.contains("hidden"))return;dynamicPage.classList.remove("page-enter");void dynamicPage.offsetWidth;dynamicPage.classList.add("page-enter")}).observe(dynamicPage,{childList:true});
function applyTheme(theme){const dark=theme==="dark",english=root.lang==="en-US";root.dataset.theme=dark?"dark":"light";const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=dark?"#07110f":"#f3f8f5";const btn=document.getElementById("themeToggle");if(btn){btn.textContent=dark?"☀":"☾";btn.setAttribute("aria-label",dark?(english?"Enable light mode":"Activar modo claro"):(english?"Enable dark mode":"Activar modo oscuro"));btn.setAttribute("title",dark?(english?"Light mode":"Modo claro"):(english?"Dark mode":"Modo oscuro"));btn.setAttribute("aria-pressed",String(dark))}}
let savedTheme="dark";try{savedTheme=localStorage.getItem(themeKey)==="light"?"light":"dark"}catch{}
const themeButton=document.createElement("button");themeButton.type="button";themeButton.id="themeToggle";themeButton.className="theme-toggle";themeButton.addEventListener("click",()=>{const next=root.dataset.theme==="dark"?"light":"dark";applyTheme(next);try{localStorage.setItem(themeKey,next)}catch{}});
if(topActions)topActions.insertBefore(themeButton,topActions.firstChild);
applyTheme(savedTheme);
initNiumiLanguage();


// Preview-only bisect marker: i18n bootstrap intentionally disabled for touch isolation.
