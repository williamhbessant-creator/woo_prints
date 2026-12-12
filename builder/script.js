const defaults=[
{id:1,name:"Hex Desk Organiser",cat:"Desk",price:12,emoji:"🗂️",bg:"#d9e5c9",tag:"BESTSELLER",desc:"Tidy up your setup"},
{id:2,name:"Cable Tidy Clips (4 pack)",cat:"Desk",price:5,emoji:"🔗",bg:"#e5d8c8",tag:"",desc:"Keep cables under control"},
{id:3,name:"Mini Plant Pot",cat:"Home",price:8,emoji:"🪴",bg:"#d7e3d5",tag:"",desc:"A home for tiny plants"},
{id:4,name:"Articulated Flexi Lizard",cat:"Gifts",price:9,emoji:"🦎",bg:"#dce3b9",tag:"POPULAR",desc:"A fun flexible desk buddy"},
{id:5,name:"Headphone Stand",cat:"Desk",price:16,emoji:"🎧",bg:"#d8d9e8",tag:"NEW",desc:"Give your headphones a home"},
{id:6,name:"Phone Stand",cat:"Gadgets",price:7,emoji:"📱",bg:"#e8d9c9",tag:"",desc:"A handy viewing angle"},
{id:7,name:"Geometric Tea Light Holder",cat:"Home",price:11,emoji:"🏮",bg:"#e9d6c7",tag:"",desc:"A little shape and glow"},
{id:8,name:"Custom Name Keyring",cat:"Gifts",price:6,emoji:"🔑",bg:"#d4e2e5",tag:"CUSTOM",desc:"Add a name or short word"}
];
const defaultSite={heroTitle:'Ideas made<br> <em>real.</em>',heroIntro:"Discover clever little creations, desk upgrades, organisers and unique 3D printed gifts. Made one layer at a time.",customTitle:"Dream it.<br><em>We'll print it.</em>",customIntro:"Need a special size, a name added, a replacement part or something completely original? Tell us what you have in mind and we'll see what we can make.",storeName:"Woo Prints",storeEmail:"hello@woo-prints.example"};
let products=JSON.parse(localStorage.getItem("woo-prints-products")||"null")||structuredClone(defaults);
let site=JSON.parse(localStorage.getItem("woo-prints-site")||"null")||structuredClone(defaultSite);
const $=id=>document.getElementById(id);

function renderProducts(){
  $("product-list").innerHTML=products.length?products.map(p=>`<div class="product-row"><div><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.cat)}</small></div><b>£${Number(p.price).toFixed(2)}</b><div class="product-row-actions"><button data-edit="${p.id}">Edit</button><button data-delete="${p.id}">Delete</button></div></div>`).join(""):'<p class="empty">No products yet.</p>';
}
function escapeHtml(value){const div=document.createElement("div");div.textContent=String(value);return div.innerHTML}
function clearForm(){ $("product-form").reset();$("product-id").value="";$("product-bg").value="#d9e5c9";$("product-emoji").value="";$("product-tag").value="" }
function loadSite(){
  $("hero-title").value=site.heroTitle||defaultSite.heroTitle;$("hero-intro").value=site.heroIntro||defaultSite.heroIntro;$("custom-title").value=site.customTitle||defaultSite.customTitle;$("custom-intro").value=site.customIntro||defaultSite.customIntro;$("store-name").value=site.storeName||defaultSite.storeName;$("store-email").value=site.storeEmail||defaultSite.storeEmail;
}
function collectSite(){
  site={heroTitle:$("hero-title").value,heroIntro:$("hero-intro").value,customTitle:$("custom-title").value,customIntro:$("custom-intro").value,storeName:$("store-name").value,storeEmail:$("store-email").value};
}
function publish(showToast=true){
  collectSite();localStorage.setItem("woo-prints-products",JSON.stringify(products));localStorage.setItem("woo-prints-site",JSON.stringify(site));
  $("preview-frame").src="../index.html?preview="+Date.now();
  if(showToast){$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2000)}
}

document.querySelectorAll(".nav").forEach(button=>button.addEventListener("click",()=>{
  document.querySelectorAll(".nav").forEach(x=>x.classList.remove("active"));button.classList.add("active");
  document.querySelectorAll(".panel").forEach(x=>x.classList.remove("active"));$(button.dataset.panel+"-panel").classList.add("active");$("page-heading").textContent=button.textContent;
}));
$("new-product").onclick=clearForm;$("cancel-edit").onclick=clearForm;
$("product-form").addEventListener("submit",event=>{
  event.preventDefault();const id=$("product-id").value;
  const product={id:id?Number(id):Date.now(),name:$("product-name").value.trim(),cat:$("product-cat").value,price:Number($("product-price").value),emoji:$("product-emoji").value.trim()||"✨",bg:$("product-bg").value,tag:$("product-tag").value.trim().toUpperCase(),desc:$("product-desc").value.trim()};
  if(id){const index=products.findIndex(p=>p.id===Number(id));if(index>-1)products[index]=product}else products.unshift(product);
  clearForm();renderProducts();publish();
});
$("product-list").addEventListener("click",event=>{
  const edit=event.target.dataset.edit,remove=event.target.dataset.delete;
  if(edit){const p=products.find(x=>x.id===Number(edit));if(!p)return;$("product-id").value=p.id;$("product-name").value=p.name;$("product-cat").value=p.cat;$("product-price").value=p.price;$("product-desc").value=p.desc;$("product-emoji").value=p.emoji;$("product-tag").value=p.tag;$("product-bg").value=p.bg}
  if(remove){products=products.filter(p=>p.id!==Number(remove));renderProducts();publish()}
});
$("save").onclick=()=>publish(true);
$("reset").onclick=()=>{
  if(!confirm("Reset products and page content to the demo defaults?"))return;
  products=structuredClone(defaults);site=structuredClone(defaultSite);localStorage.removeItem("woo-prints-cart");localStorage.setItem("woo-prints-products",JSON.stringify(products));localStorage.setItem("woo-prints-site",JSON.stringify(site));clearForm();renderProducts();loadSite();publish();
};
loadSite();renderProducts();
