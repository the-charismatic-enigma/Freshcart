(()=>{'use strict';
const $=id=>document.getElementById(id),tokenKey='freshcartAuthToken';
const steps=[['placed','Order placed'],['confirmed','Order confirmed'],['preparing','Preparing order'],['dispatched','Dispatched (demo)'],['delivered','Marked delivered (demo)']];
let orders=[],filter='all';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(v)||0);
const date=v=>{const d=new Date(v);return Number.isNaN(d.getTime())?'Date unavailable':d.toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});};
const id=o=>o.order_number??o.orderNumber??o.id??'Order';
const items=o=>Array.isArray(o.items)?o.items:Array.isArray(o.order_items)?o.order_items:[];
const name=i=>i.product_name??i.productName??i.name??'Product';
const qty=i=>Number(i.quantity??i.qty??1);
const price=i=>Number(i.unit_price??i.price??0);
const statusKey=s=>String(s??'placed').toLowerCase().replace(/[_\s-]/g,'');
const group=s=>{const k=statusKey(s);if(k==='delivered')return'delivered';if(k==='cancelled'||k==='canceled')return'cancelled';return'active';};
const label=s=>String(s??'placed').replace(/[_-]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
function msg(t){$('message').textContent=t;$('message').classList.remove('hidden');}
function notify(t){$('toast').textContent=t;$('toast').classList.add('show');window.setTimeout(()=>$('toast').classList.remove('show'),2200);}
async function load(silent=false){
 const token=localStorage.getItem(tokenKey);
 if(!token){orders=[];render();msg('Please sign in on the FreshCart store first, then return here to view your demo orders.');$('emptyTitle').textContent='Please sign in to view your orders';$('emptyText').textContent='Your demo order history is available to the signed-in test account.';return;}
 if(!silent)msg('Loading your orders…');
 try{
  const r=await fetch('/api/orders',{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'});
  if(r.status===401||r.status===403){localStorage.removeItem(tokenKey);orders=[];render();msg('Your sign-in session expired. Please sign in again on the store.');$('emptyTitle').textContent='Please sign in again';$('emptyText').textContent='Your secure demo session has expired.';return;}
  if(!r.ok)throw Error('Order service returned HTTP '+r.status);
  const data=await r.json();orders=Array.isArray(data.orders)?data.orders:[];
  render();$('message').classList.add('hidden');
  $('updated').textContent='Updated '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
 }catch(e){if(!silent)msg(e.message||'Could not load orders. Please retry.');}
}
function render(){
 $('allCount').textContent=orders.length;
 $('activeCount').textContent=orders.filter(o=>group(o.status)==='active').length;
 $('deliveredCount').textContent=orders.filter(o=>group(o.status)==='delivered').length;
 const q=$('search').value.trim().toLowerCase();
 const shown=orders.filter(o=>(filter==='all'||group(o.status)===filter)&&[id(o),o.status,...items(o).map(name)].join(' ').toLowerCase().includes(q));
 $('list').innerHTML=shown.map(o=>{
  const its=items(o),preview=its.length?its.slice(0,2).map(i=>esc(name(i))+' × '+qty(i)).join(' · ')+(its.length>2?' + '+(its.length-2)+' more':''):'Order placed';
  return '<article class="card"><div><div class="kicker">ORDER REFERENCE</div><div class="number">'+esc(id(o))+'</div><div class="date">'+esc(date(o.created_at??o.createdAt??o.date))+'</div></div><div class="meta"><div class="total">'+money(o.total??o.grand_total??o.amount)+'</div><div class="preview">'+preview+'</div></div><div class="end"><span class="status '+group(o.status)+'">'+esc(label(o.status))+'</span><button class="view" type="button" data-id="'+esc(id(o))+'">View tracking &amp; details →</button></div></article>';
 }).join('');
 $('empty').classList.toggle('hidden',shown.length>0);
 if(!shown.length){$('emptyTitle').textContent=orders.length?'No matching orders':'Your next favourite thing is waiting.';$('emptyText').textContent=orders.length?'Try another search term or filter.':'When you place a demo order, it will appear here.';}
}
function trackingMarkup(status){
 const key=statusKey(status);
 if(key==='cancelled'||key==='canceled')return '<section class="tracking"><h3>Order progress</h3><div class="tracking-cancelled"><strong>Order cancelled</strong><span>This is the current saved demo status. No delivery will take place.</span></div></section>';
 const index=Math.max(0,steps.findIndex(s=>s[0]===key));
 return '<section class="tracking"><div class="tracking-heading"><h3>Order progress</h3><span>SIMULATED STATUS</span></div><ol class="timeline">'+steps.map((s,i)=>'<li class="step '+(i<index?'complete':i===index?'current':'upcoming')+'" '+(i===index?'aria-current="step"':'')+'><span class="step-dot" aria-hidden="true">'+(i<index?'✓':String(i+1))+'</span><div><strong>'+s[1]+'</strong><small>'+(i===index?'Current saved status':i<index?'Previous stage':'Awaiting status update')+'</small></div></li>').join('')+'</ol><p class="tracking-footnote">This timeline reflects the order status saved in the demo database. It is not live GPS or proof of real dispatch or delivery.</p></section>';
}
function open(o){
 const a=o.delivery_address??o.deliveryAddress??o.address??{};
 const address=typeof a==='string'?a:[a.name,a.phone,a.line1??a.address,a.line2,a.city,a.state,a.postalCode??a.pincode].filter(Boolean).join(', ');
 const its=items(o);
 const rows=its.length?its.map(i=>'<div class="line"><span>'+esc(name(i))+' × '+qty(i)+'</span><b>'+money(price(i)*qty(i))+'</b></div>').join(''):'<p class="preview">Item-level details are not included in this order record.</p>';
 $('detailTitle').textContent=id(o);
 $('detailContent').innerHTML='<div class="detailGrid"><div class="block"><small>ORDER STATUS</small><strong>'+esc(label(o.status))+'</strong></div><div class="block"><small>ORDER TOTAL</small><strong>'+money(o.total??o.grand_total??o.amount)+'</strong></div><div class="block"><small>PLACED ON</small><p>'+esc(date(o.created_at??o.createdAt??o.date))+'</p></div><div class="block"><small>DEMO DELIVERY ADDRESS</small><p>'+esc(address||'Address details are not supplied by this order record.')+'</p></div></div>'+trackingMarkup(o.status)+'<div class="items"><h3>Items in this order</h3>'+rows+'</div>';
 $('details').showModal();
}
$('list').addEventListener('click',e=>{const b=e.target.closest('[data-id]');if(!b)return;const o=orders.find(x=>String(id(x))===b.dataset.id);if(o)open(o);});
$('search').addEventListener('input',render);
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>{const active=x===b;x.classList.toggle('selected',active);x.setAttribute('aria-pressed',String(active));});render();}));
$('refresh').addEventListener('click',()=>load());
$('close').addEventListener('click',()=>$('details').close());
$('done').addEventListener('click',()=>$('details').close());
$('print').addEventListener('click',()=>window.print());
load();
window.setInterval(()=>load(true),20000);
})();