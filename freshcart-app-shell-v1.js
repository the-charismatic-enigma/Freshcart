(function(){
"use strict";
if(document.body.classList.contains("fc-app-shell-ready"))return;
document.body.classList.add("fc-app-shell","fc-app-shell-ready");
const $=(s,r=document)=>r.querySelector(s);
const makeAccountPanel=()=>{
 if($(".fc-app-account"))return;
 const panel=document.createElement("section");
 panel.className="fc-app-account";
 panel.id="fc-app-account";
 panel.setAttribute("aria-labelledby","fc-app-account-title");
 panel.innerHTML='<div class="fc-app-account__head"><div><span class="eyebrow">YOUR FRESHCART SPACE</span><h2 id="fc-app-account-title">Everything in one place.</h2><p>Orders, account details and your FreshCart tools.</p></div></div><div class="fc-app-account__actions"><button class="fc-app-action" type="button" data-action="orders"><span>▣</span><span>My Orders<small>Order history & updates</small></span></button><button class="fc-app-action" type="button" data-action="profile"><span>♙</span><span>Profile & addresses<small>Manage your details</small></span></button><button class="fc-app-action" type="button" data-action="orbit"><span>✦</span><span>ORBIT assistant<small>Your shopping companion</small></span></button><button class="fc-app-action" type="button" data-action="plan"><span>♧</span><span>Fresh Plan<small>Plan your fresh picks</small></span></button></div>';
 const orders=$("#fc-customer-orders-v8");
 const footer=$("footer.footer");
 if(orders)orders.parentNode.insertBefore(panel,orders);
 else if(footer)footer.parentNode.insertBefore(panel,footer);
 else document.body.appendChild(panel);
 panel.addEventListener("click",e=>{
  const b=e.target.closest("[data-action]");if(!b)return;
  const action=b.dataset.action;
  if(action==="orders"){const t=$("#fc-customer-orders-v8");if(t)t.scrollIntoView({behavior:"smooth",block:"start"});else window.location.hash="fc-customer-orders-v8";}
  if(action==="profile"){const t=$("#fc-auth-signed")||$("#fc-auth-guest")||$("#fc-auth");if(t)t.scrollIntoView({behavior:"smooth",block:"center"});else{const a=$("#fc-account-v8-open");if(a)a.click();else window.location.hash="fc-customer-orders-v8";}}
  if(action==="orbit"){const t=$("#fc-orbit-fab");if(t)t.click();else window.dispatchEvent(new CustomEvent("freshcart:open-orbit"));}
  if(action==="plan"){const t=$(".fc-p3-fab");if(t)t.click();else window.dispatchEvent(new CustomEvent("freshcart:open-plan"));}
 });
};
const addNav=()=>{
 if($(".fc-app-bottom-nav"))return;
 const nav=document.createElement("nav");nav.className="fc-app-bottom-nav";nav.setAttribute("aria-label","FreshCart app navigation");
 nav.innerHTML='<button type="button" class="fc-app-nav-item" data-dest="home" aria-current="page"><b>⌂</b>Home</button><button type="button" class="fc-app-nav-item" data-dest="shop"><b>▦</b>Shop</button><button type="button" class="fc-app-nav-item" data-dest="bag"><b>▱</b>Bag</button><button type="button" class="fc-app-nav-item" data-dest="account"><b>♙</b>Account</button>';
 document.body.appendChild(nav);
 nav.addEventListener("click",e=>{
  const b=e.target.closest("[data-dest]");if(!b)return;
  const dest=b.dataset.dest;
  if(dest==="bag"){const cart=$(".cart-button");if(cart)cart.click();return;}
  const target=dest==="home"?$("#home"):dest==="shop"?$("#products"):$("#fc-app-account");
  if(target){target.scrollIntoView({behavior:"smooth",block:dest==="home"?"start":"start"});}
  nav.querySelectorAll(".fc-app-nav-item").forEach(x=>x.setAttribute("aria-current",x===b?"page":"false"));
 });
};
const bindCategoryCards=()=>{
 document.querySelectorAll("[data-category-collection]").forEach(card=>{
  if(card.dataset.fcAppBound)return;card.dataset.fcAppBound="1";
  card.addEventListener("click",()=>{
   const group=card.dataset.categoryCollection;
   const categoryButtons=[...document.querySelectorAll("#fc-categories [data-category]")];
   const match=categoryButtons.find(x=>x.dataset.category===group)||categoryButtons.find(x=>x.dataset.category==="All");
   if(match)match.click();
  });
 });
};
const searchButton=$(".search-button");
if(searchButton)searchButton.addEventListener("click",()=>{
 const input=$("#fc-search");if(input){input.focus();input.scrollIntoView({behavior:"smooth",block:"center"});}
});
const observeCart=()=>{
 const overlay=$("#cart-overlay");if(!overlay)return;
 const sync=()=>{const open=overlay.classList.contains("active");document.body.classList.toggle("fc-cart-open",open);};
 new MutationObserver(sync).observe(overlay,{attributes:true,attributeFilter:["class"]});sync();
};
const observeScroll=()=>{
 const nav=$(".fc-app-bottom-nav");if(!nav)return;
 const map=[["home",$("#home")],["shop",$("#products")],["account",$("#fc-app-account")]].filter(x=>x[1]);
 const io=new IntersectionObserver(entries=>{
  const visible=entries.filter(x=>x.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];
  if(!visible)return;const item=map.find(x=>x[1]===visible.target);if(!item)return;
  nav.querySelectorAll(".fc-app-nav-item").forEach(b=>b.setAttribute("aria-current",b.dataset.dest===item[0]?"page":"false"));
 },{rootMargin:"-20% 0px -65% 0px",threshold:[0,.1,.3]});
 map.forEach(x=>io.observe(x[1]));
};
function init(){makeAccountPanel();addNav();bindCategoryCards();observeCart();observeScroll();}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();