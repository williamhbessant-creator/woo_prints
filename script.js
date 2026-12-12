const defaultProducts=[
{id:1,name:"Hex Desk Organiser",cat:"Desk",price:12,emoji:"🗂️",bg:"#d9e5c9",tag:"BESTSELLER",desc:"Tidy up your setup"},
{id:2,name:"Cable Tidy Clips (4 pack)",cat:"Desk",price:5,emoji:"🔗",bg:"#e5d8c8",tag:"",desc:"Keep cables under control"},
{id:3,name:"Mini Plant Pot",cat:"Home",price:8,emoji:"🪴",bg:"#d7e3d5",tag:"",desc:"A home for tiny plants"},
{id:4,name:"Articulated Flexi Lizard",cat:"Gifts",price:9,emoji:"🦎",bg:"#dce3b9",tag:"POPULAR",desc:"A fun flexible desk buddy"},
{id:5,name:"Headphone Stand",cat:"Desk",price:16,emoji:"🎧",bg:"#d8d9e8",tag:"NEW",desc:"Give your headphones a home"},
{id:6,name:"Phone Stand",cat:"Gadgets",price:7,emoji:"📱",bg:"#e8d9c9",tag:"",desc:"A handy viewing angle"},
{id:7,name:"Geometric Tea Light Holder",cat:"Home",price:11,emoji:"🏮",bg:"#e9d6c7",tag:"",desc:"A little shape and glow"},
{id:8,name:"Custom Name Keyring",cat:"Gifts",price:6,emoji:"🔑",bg:"#d4e2e5",tag:"CUSTOM",desc:"Add a name or short word"}
];
const products=JSON.parse(localStorage.getItem("woo-prints-products")||"null")||defaultProducts;
let cart=JSON.parse(localStorage.getItem("woo-prints-cart")||"[]").filter(x=>products.some(p=>p.id===x.id)),cat="All";
const site=JSON.parse(localStorage.getItem("woo-prints-site")||"null");
if(site){
  if(site.heroTitle)document.getElementById("hero-title").innerHTML=site.heroTitle;
  if(site.heroIntro)document.getElementById("hero-intro").textContent=site.heroIntro;
  if(site.customTitle)document.getElementById("custom-title").innerHTML=site.customTitle;
  if(site.customIntro)document.getElementById("custom-intro").textContent=site.customIntro;
  if(site.storeName){document.getElementById("store-name").innerHTML=site.storeName.toUpperCase()+"<small>3D PRINTED GOODS</small>";document.getElementById("footer-store-name").innerHTML=site.storeName.toUpperCase()+"<small>3D PRINTED GOODS</small>";document.getElementById("footer-store-copy").textContent=site.storeName;document.title=site.storeName+" - Printed for real life"}
  if(site.storeEmail)document.getElementById("custom-email").href="mailto:"+site.storeEmail+"?subject=Custom%203D%20print%20enquiry";
}
const $=id=>document.getElementById(id),money=n=>"£"+n.toFixed(2);
function renderProducts(){let q=$("search").value.toLowerCase().trim();let list=products.filter(p=>(cat==="All"||p.cat===cat)&&(p.name.toLowerCase().includes(q)||p.desc.toLowerCase().includes(q)));$("products").innerHTML=list.length?list.map(p=>`<article class="product-card"><div class="product-art" style="background:${p.bg}"><span class="sku">${p.tag||p.cat.toUpperCase()}</span><span class="emoji">${p.emoji}</span><button class="add" onclick="add(${p.id})">ADD TO BAG — ${money(p.price)}</button></div><div class="product-meta"><div><h3>${p.name}</h3><p>${p.desc}</p></div><span class="price">${money(p.price)}</span></div></article>`).join(""):'<p class="empty">No matching prints. Try another search.</p>'}
function save(){localStorage.setItem("woo-prints-cart",JSON.stringify(cart));renderCart()}
function add(id){let x=cart.find(a=>a.id===id);x?x.qty++:cart.push({id,qty:1});save();toast("Added to your bag")}
function qty(id,d){let x=cart.find(a=>a.id===id);if(!x)return;x.qty+=d;if(x.qty<1)cart=cart.filter(a=>a.id!==id);save()}
function removeItem(id){cart=cart.filter(a=>a.id!==id);save()}
function renderCart(){let n=cart.reduce((s,x)=>s+x.qty,0);$("bag-count").textContent=n;$("drawer-count").textContent=n+" item"+(n===1?"":"s");$("cart-lines").innerHTML=cart.length?cart.map(x=>{let p=products.find(y=>y.id===x.id);return `<div class="cart-item"><div class="cart-thumb" style="background:${p.bg}">${p.emoji}</div><div><h3>${p.name}</h3><p>${money(p.price)}</p><div class="qty"><button onclick="qty(${p.id},-1)">−</button>${x.qty}<button onclick="qty(${p.id},1)">+</button></div></div><div><b>${money(p.price*x.qty)}</b><br><button class="remove" onclick="removeItem(${p.id})">Remove</button></div></div>`}).join(""):'<p class="empty">Your bag is empty.<br>Go find something to print.</p>';$("total").textContent=money(cart.reduce((s,x)=>s+products.find(p=>p.id===x.id).price*x.qty,0))}
function openCart(){$("drawer").classList.add("open");$("shade").classList.add("open")}
function closeCart(){$("drawer").classList.remove("open");$("shade").classList.remove("open")}
let timer;function toast(s){$("toast").textContent=s;$("toast").classList.add("show");clearTimeout(timer);timer=setTimeout(()=>$("toast").classList.remove("show"),2000)}
$("filters").addEventListener("click",e=>{let b=e.target.closest("[data-cat]");if(!b)return;cat=b.dataset.cat;document.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));renderProducts()});
$("search").addEventListener("input",renderProducts);$("open-cart").onclick=openCart;$("close-cart").onclick=closeCart;$("shade").onclick=closeCart;document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCart()});
$("checkout").onclick=()=>toast(cart.length?"Demo checkout only — payment setup needed.":"Your bag is empty");
$("year").textContent=new Date().getFullYear();renderProducts();renderCart();
