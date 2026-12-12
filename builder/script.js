import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const config=window.WOO_PRINTS_SUPABASE;
const supabase=config?createClient(config.url,config.publishableKey):null;
let csrfToken="";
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
const defaultSite={
  heroTitle:"Ideas made<br> <em>real.</em>",
  heroIntro:"Discover clever little creations, desk upgrades, organisers and unique 3D printed gifts. Made one layer at a time.",
  customTitle:"Dream it.<br><em>We'll print it.</em>",
  customIntro:"Need a special size, a name added, a replacement part or something completely original? Tell us what you have in mind and we'll see what we can make.",
  storeName:"Woo Prints",
  storeEmail:"hello@woo-prints.example"
};
let products=[],site={};
const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
async function adminRequest(url,options={}){
  const response=await fetch(url,{...options,credentials:"same-origin"});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||`Request failed (${response.status}).`);
  return result;
}
function setToast(message,isError=false){
  const toast=$("toast");toast.textContent=message;toast.classList.toggle("error",isError);toast.classList.add("show");
  clearTimeout(setToast.timer);setToast.timer=setTimeout(()=>toast.classList.remove("show"),3500);
}
function showLogin(message=""){
  $("login-screen").hidden=false;$("app-shell").hidden=true;$("login-error").textContent=message;
  $("password").value="";
}
async function showAdmin(){
  $("login-screen").hidden=true;$("app-shell").hidden=false;
  await loadStore();
}
async function loadStore(){
  const {data:productRows,error:productsError}=await supabase.from("store_products").select("*").order("sort_order");
  if(productsError)throw productsError;
  const {data:contentRow,error:contentError}=await supabase.from("store_content").select("content").eq("id",1).single();
  if(contentError)throw contentError;
  products=productRows.map(row=>({id:row.id,name:row.name,cat:row.category,price:Number(row.price),emoji:row.emoji,bg:row.background,tag:row.badge,desc:row.description}));
  site=contentRow.content;renderProducts();loadSite();$("preview-frame").src="/?preview="+Date.now();
}
function renderProducts(){
  $("product-list").innerHTML=products.length?products.map(p=>`<div class="product-row"><div><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.cat)}</small></div><b>£${Number(p.price).toFixed(2)}</b><div class="product-row-actions"><button data-edit="${p.id}">Edit</button><button data-delete="${p.id}">Delete</button></div></div>`).join(""):'<p class="empty">No products yet.</p>';
}
function clearForm(){
  $("product-form").reset();$("product-id").value="";$("product-bg").value="#d9e5c9";$("product-emoji").value="";$("product-tag").value="";
}
function loadSite(){
  $("hero-title").value=site.heroTitle;$("hero-intro").value=site.heroIntro;
  $("custom-title").value=site.customTitle;$("custom-intro").value=site.customIntro;
  $("store-name").value=site.storeName;$("store-email").value=site.storeEmail;
}
function collectSite(){
  return {heroTitle:$("hero-title").value,heroIntro:$("hero-intro").value,
    customTitle:$("custom-title").value,customIntro:$("custom-intro").value,
    storeName:$("store-name").value,storeEmail:$("store-email").value};
}
async function publish(showSuccess=true){
  if(!supabase)throw new Error("Supabase isn’t configured. Check the Render environment variables.");
  const publishedSite=collectSite();
  await adminRequest("/api/admin/publish",{
    method:"POST",
    headers:{"Content-Type":"application/json","X-CSRF-Token":csrfToken},
    body:JSON.stringify({products,content:publishedSite})
  });
  site=publishedSite;$("preview-frame").src="/?preview="+Date.now();
  if(showSuccess)setToast("Changes published for all visitors.");
}
document.querySelectorAll(".nav[data-panel]").forEach(button=>button.addEventListener("click",()=>{
  document.querySelectorAll(".nav[data-panel]").forEach(item=>item.classList.remove("active"));button.classList.add("active");
  document.querySelectorAll(".panel").forEach(item=>item.classList.remove("active"));
  $(button.dataset.panel+"-panel").classList.add("active");$("page-heading").textContent=button.textContent;
}));
$("login-form").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!supabase){showLogin("Supabase URL or publishable key is missing.");return}
  const button=event.currentTarget.querySelector("button[type=submit]");button.disabled=true;
  try{
    const result=await adminRequest("/api/admin/login",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({password:$("password").value})
    });
    csrfToken=result.csrfToken;
    $("password").value="";
    try{await showAdmin()}catch(error){setToast("Signed in, but couldn’t load the shop: "+error.message,true)}
  }catch(error){showLogin(error.message)}
  finally{button.disabled=false}
});
$("logout").addEventListener("click",async()=>{
  try{
    await adminRequest("/api/admin/logout",{method:"POST",headers:{"X-CSRF-Token":csrfToken}});
    csrfToken="";showLogin();
  }catch(error){setToast(error.message,true)}
});
$("new-product").onclick=clearForm;$("cancel-edit").onclick=clearForm;
$("product-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const id=$("product-id").value;
  const product={id:id?Number(id):Date.now(),name:$("product-name").value.trim(),cat:$("product-cat").value,
    price:Number($("product-price").value),emoji:$("product-emoji").value.trim()||"✨",bg:$("product-bg").value,
    tag:$("product-tag").value.trim().toUpperCase(),desc:$("product-desc").value.trim()};
  if(id){const index=products.findIndex(item=>item.id===Number(id));if(index<0){setToast("That product no longer exists. Reload the shop and try again.",true);return}products[index]=product}else products.unshift(product);
  try{await publish();clearForm();renderProducts()}catch(error){setToast(error.message,true)}
});
$("product-list").addEventListener("click",async event=>{
  const edit=event.target.dataset.edit,remove=event.target.dataset.delete;
  if(edit){
    const product=products.find(item=>item.id===Number(edit));if(!product)return;
    $("product-id").value=product.id;$("product-name").value=product.name;$("product-cat").value=product.cat;
    $("product-price").value=product.price;$("product-desc").value=product.desc;$("product-emoji").value=product.emoji;
    $("product-tag").value=product.tag;$("product-bg").value=product.bg;
  }
  if(remove){
    const previous=products;products=products.filter(product=>product.id!==Number(remove));
    try{await publish();renderProducts()}catch(error){products=previous;renderProducts();setToast(error.message,true)}
  }
});
$("save").onclick=async()=>{try{await publish()}catch(error){setToast(error.message,true)}};
$("reset").onclick=async()=>{
  if(!confirm("Replace all products and page content with the demo defaults?"))return;
  const previousProducts=products,previousSite=site;
  products=defaults.map(product=>({...product}));site={...defaultSite};
  loadSite();renderProducts();
  try{await publish()}catch(error){products=previousProducts;site=previousSite;loadSite();renderProducts();setToast(error.message,true)}
};
async function initialize(){
  if(!supabase){showLogin("Supabase URL or publishable key is missing.");return}
  try{
    const result=await adminRequest("/api/admin/session");
    if(result.authenticated){
      csrfToken=result.csrfToken;
      try{await showAdmin()}catch(loadError){setToast(loadError.message,true)}
    }
    else showLogin();
  }catch(error){showLogin(error.message)}
}
initialize();
