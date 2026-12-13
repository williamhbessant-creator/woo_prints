import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const config=window.WOO_PRINTS_SUPABASE;
const supabase=config?createClient(config.url,config.publishableKey):null;
let csrfToken="";
const defaults=[
  {id:1,name:"Hex Desk Organiser",cat:"Desk",price:12,imageUrl:"",bg:"#d9e5c9",tag:"BESTSELLER",desc:"Tidy up your setup"},
  {id:2,name:"Cable Tidy Clips (4 pack)",cat:"Desk",price:5,imageUrl:"",bg:"#e5d8c8",tag:"",desc:"Keep cables under control"},
  {id:3,name:"Mini Plant Pot",cat:"Home",price:8,imageUrl:"",bg:"#d7e3d5",tag:"",desc:"A home for tiny plants"},
  {id:4,name:"Articulated Flexi Lizard",cat:"Gifts",price:9,imageUrl:"",bg:"#dce3b9",tag:"POPULAR",desc:"A fun flexible desk buddy"},
  {id:5,name:"Headphone Stand",cat:"Desk",price:16,imageUrl:"",bg:"#d8d9e8",tag:"NEW",desc:"Give your headphones a home"},
  {id:6,name:"Phone Stand",cat:"Gadgets",price:7,imageUrl:"",bg:"#e8d9c9",tag:"",desc:"A handy viewing angle"},
  {id:7,name:"Geometric Tea Light Holder",cat:"Home",price:11,imageUrl:"",bg:"#e9d6c7",tag:"",desc:"A little shape and glow"},
  {id:8,name:"Custom Name Keyring",cat:"Gifts",price:6,imageUrl:"",bg:"#d4e2e5",tag:"CUSTOM",desc:"Add a name or short word"}
];
const defaultFaq=[
  {question:"What are your products made from?",answer:"Products can be printed in materials such as PLA or PETG. The material used will be listed on each product once you configure your catalogue."},
  {question:"Can I request a different colour?",answer:"Often, yes. Colour options depend on the design and available filament. Send a custom enquiry before ordering."},
  {question:"Can you print my own design?",answer:"Yes, custom projects can be discussed. Send a description and, if available, an STL or 3MF file."},
  {question:"How long will my order take?",answer:"Production time varies by item. Contact us before ordering if you need a delivery estimate."}
];
const defaultSite={
  heroTitle:"Ideas made<br> <em>real.</em>",
  heroIntro:"Discover clever little creations, desk upgrades, organisers and unique 3D printed gifts. Made one layer at a time.",
  customTitle:"Dream it.<br><em>We'll print it.</em>",
  customIntro:"Need a special size, a name added, a replacement part or something completely original? Tell us what you have in mind and we'll see what we can make.",
  storeName:"Woo Prints",
  storeEmail:"hello@woo-prints.example",
  faq:defaultFaq
};
let products=[],site={};
const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
let localPreviewUrl="";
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
  products=productRows.map(row=>({id:row.id,name:row.name,cat:row.category,price:Number(row.price),imageUrl:row.image_url,bg:row.background,tag:row.badge,desc:row.description}));
  site={...contentRow.content,faq:Array.isArray(contentRow.content.faq)?contentRow.content.faq:defaultFaq};
  renderProducts();loadSite();$("preview-frame").src="/?preview="+Date.now();
}
function renderProducts(){
  $("product-list").innerHTML=products.length?products.map(p=>`<div class="product-row"><div><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.cat)}</small></div><b>£${Number(p.price).toFixed(2)}</b><div class="product-row-actions"><button data-edit="${p.id}">Edit</button><button data-delete="${p.id}">Delete</button></div></div>`).join(""):'<p class="empty">No products yet.</p>';
}
function clearForm(){
  $("product-form").reset();$("product-id").value="";$("product-image-url").value="";$("product-bg").value="#d9e5c9";$("product-tag").value="";
  setImagePreview("");
}
function setImagePreview(url){
  if(localPreviewUrl){URL.revokeObjectURL(localPreviewUrl);localPreviewUrl=""}
  const preview=$("product-image-preview"),image=$("product-image-preview-img");
  if(!url){image.removeAttribute("src");preview.hidden=true;return}
  image.src=url;preview.hidden=false;
  if(url.startsWith("blob:"))localPreviewUrl=url;
}
function loadSite(){
  $("hero-title").value=site.heroTitle;$("hero-intro").value=site.heroIntro;
  $("custom-title").value=site.customTitle;$("custom-intro").value=site.customIntro;
  $("store-name").value=site.storeName;$("store-email").value=site.storeEmail;
  renderFaqEditor(site.faq);
}
function collectFaqEditor(){
  return Array.from($("faq-editor-list").querySelectorAll(".faq-editor-row"),row=>({
    question:row.querySelector("[data-faq-question]").value.trim(),
    answer:row.querySelector("[data-faq-answer]").value.trim()
  }));
}
function renderFaqEditor(faq){
  $("faq-editor-list").innerHTML=faq.map((item,index)=>`<div class="faq-editor-row">
    <div class="faq-editor-row-head"><strong>QUESTION ${index+1}</strong><button type="button" data-remove-faq="${index}">Remove</button></div>
    <label>Question<input data-faq-question maxlength="140" required value="${escapeHtml(item.question)}"></label>
    <label>Answer<textarea data-faq-answer rows="3" maxlength="800" required>${escapeHtml(item.answer)}</textarea></label>
  </div>`).join("");
}
function collectSite(){
  const faq=collectFaqEditor();
  if(faq.some(item=>!item.question||!item.answer))throw new Error("Every FAQ needs both a question and an answer.");
  return {heroTitle:$("hero-title").value,heroIntro:$("hero-intro").value,
    customTitle:$("custom-title").value,customIntro:$("custom-intro").value,
    storeName:$("store-name").value,storeEmail:$("store-email").value,faq};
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
$("add-faq").onclick=()=>{
  const faq=collectFaqEditor();
  if(faq.length>=20){setToast("You can add up to 20 FAQs.",true);return}
  faq.push({question:"",answer:""});renderFaqEditor(faq);
  $("faq-editor-list").lastElementChild.querySelector("[data-faq-question]").focus();
};
$("faq-editor-list").addEventListener("click",event=>{
  const button=event.target.closest("[data-remove-faq]");
  if(!button)return;
  const faq=collectFaqEditor();
  faq.splice(Number(button.dataset.removeFaq),1);
  renderFaqEditor(faq);
});
$("product-image").addEventListener("change",()=>{
  const file=$("product-image").files[0];
  if(file)setImagePreview(URL.createObjectURL(file));
});
$("remove-product-image").onclick=()=>{
  $("product-image").value="";$("product-image-url").value="";setImagePreview("");
};
$("product-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const submitButton=event.currentTarget.querySelector('button[type="submit"]');
  submitButton.disabled=true;
  const id=$("product-id").value;
  const previousProducts=products;
  try{
    let imageUrl=$("product-image-url").value;
    const file=$("product-image").files[0];
    if(file){
      if(file.size>5*1024*1024)throw new Error("Photos must be 5 MB or smaller.");
      const formData=new FormData();formData.append("image",file);
      const result=await adminRequest("/api/admin/upload-image",{
        method:"POST",headers:{"X-CSRF-Token":csrfToken},body:formData
      });
      imageUrl=result.url;
    }
    const product={id:id?Number(id):Date.now(),name:$("product-name").value.trim(),cat:$("product-cat").value,
      price:Number($("product-price").value),emoji:"",imageUrl,bg:$("product-bg").value,
      tag:$("product-tag").value.trim().toUpperCase(),desc:$("product-desc").value.trim()};
    products=products.map(item=>({...item}));
    if(id){
      const index=products.findIndex(item=>item.id===Number(id));
      if(index<0)throw new Error("That product no longer exists. Reload the shop and try again.");
      products[index]=product;
    }else products.unshift(product);
    await publish();clearForm();renderProducts();
  }catch(error){products=previousProducts;renderProducts();setToast(error.message,true)}
  finally{submitButton.disabled=false}
});
$("product-list").addEventListener("click",async event=>{
  const edit=event.target.dataset.edit,remove=event.target.dataset.delete;
  if(edit){
    const product=products.find(item=>item.id===Number(edit));if(!product)return;
    $("product-id").value=product.id;$("product-name").value=product.name;$("product-cat").value=product.cat;
    $("product-price").value=product.price;$("product-desc").value=product.desc;
    $("product-image").value="";$("product-image-url").value=product.imageUrl||"";
    $("product-tag").value=product.tag;$("product-bg").value=product.bg;setImagePreview(product.imageUrl||"");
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
