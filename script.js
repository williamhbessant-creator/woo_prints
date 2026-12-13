import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const config=window.WOO_PRINTS_SUPABASE;
const supabase=config?createClient(config.url,config.publishableKey):null;
const defaultFaq=[
  {question:"What are your products made from?",answer:"Products can be printed in materials such as PLA or PETG. The material used will be listed on each product once you configure your catalogue."},
  {question:"Can I request a different colour?",answer:"Often, yes. Colour options depend on the design and available filament. Send a custom enquiry before ordering."},
  {question:"Can you print my own design?",answer:"Yes, custom projects can be discussed. Send a description and, if available, an STL or 3MF file."},
  {question:"How long will my order take?",answer:"Production time varies by item. Contact us before ordering if you need a delivery estimate."}
];
let products=[],site={},cart=JSON.parse(localStorage.getItem("woo-prints-cart")||"[]"),cat="All";
const $=id=>document.getElementById(id),money=n=>"£"+Number(n).toFixed(2);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
let currentUser=null;
function showAccountForm(name){
  ["signin","signup","reset","update-password"].forEach(form=>$(`${form}-form`).hidden=form!==name);
  $("account-signout").hidden=name!=="signedin";
  $("account-email").hidden=name!=="signedin";
  $("orders-panel").hidden=name!=="signedin";
  $("account-title").textContent=name==="signup"?"Create an account":name==="reset"?"Reset your password":name==="update-password"?"Choose a new password":"Your account";
  $("account-email").textContent=currentUser?.email||"";
  $("account-message").textContent="";
  if(!$("account-dialog").open)$("account-dialog").showModal();
  if(name==="signedin")loadOrders();
}
function setAccountMessage(message){$("account-message").textContent=message}
async function loadOrders(){
  const list=$("orders-list");
  if(!supabase||!currentUser)return;
  const userId=currentUser.id;
  list.textContent="Loading your orders…";
  const {data:orders,error}=await supabase.from("store_orders")
    .select("checkout_session_id,payment_status,amount_total,currency,items,created_at")
    .eq("user_id",userId)
    .order("created_at",{ascending:false});
  if(currentUser?.id!==userId)return;
  if(error){
    console.error(error);
    list.textContent="Your order history couldn’t be loaded. Please try again.";
    return;
  }
  list.replaceChildren();
  if(!Array.isArray(orders)){
    console.error("Supabase returned an invalid order history response.");
    list.textContent="Your order history couldn’t be loaded. Please try again.";
    return;
  }
  if(!orders.length){
    list.textContent="No orders yet. Orders placed while signed in appear here after payment is confirmed.";
    return;
  }
  orders.forEach(order=>{
    const card=document.createElement("article");
    card.className="order-card";
    const heading=document.createElement("div");
    heading.className="order-card-heading";
    const reference=document.createElement("strong");
    reference.textContent="Order "+String(order.checkout_session_id).slice(-8).toUpperCase();
    const total=document.createElement("strong");
    total.textContent=money(Number(order.amount_total)/100);
    heading.append(reference,total);
    const details=document.createElement("p");
    const date=new Date(order.created_at);
    details.textContent=`${order.payment_status==="paid"?"Paid":"Payment pending"} · ${Number.isNaN(date.getTime())?"":date.toLocaleDateString()}`;
    const items=document.createElement("ul");
    (Array.isArray(order.items)?order.items:[]).forEach(item=>{
      if(!item||typeof item.name!=="string"||!Number.isInteger(item.quantity))return;
      const line=document.createElement("li");
      line.textContent=`${item.name} × ${item.quantity}`;
      items.append(line);
    });
    card.append(heading,details,items);
    list.append(card);
  });
}
function handleAuthSubmit(formName,action){
  $(`${formName}-form`).addEventListener("submit",async event=>{
    event.preventDefault();
    if(!supabase){setAccountMessage("Accounts aren’t configured yet. Please try again later.");return}
    const form=event.currentTarget,button=form.querySelector('button[type="submit"]');
    button.disabled=true;
    try{await action(form)}
    catch(error){console.error(error);setAccountMessage(error.message||"Something went wrong. Please try again.")}
    finally{button.disabled=false}
  });
}
if(supabase){
  supabase.auth.onAuthStateChange((event,session)=>{
    currentUser=session?.user||null;
    $("account-button").textContent=currentUser?"ACCOUNT":"SIGN IN";
    $("account-button").setAttribute("aria-label",currentUser?`Account for ${currentUser.email}`:"Sign in or create an account");
    if(event==="PASSWORD_RECOVERY")showAccountForm("update-password");
  });
}
$("account-button").addEventListener("click",()=>showAccountForm(currentUser?"signedin":"signin"));
$("account-close").addEventListener("click",()=>$("account-dialog").close());
$("account-dialog").addEventListener("click",event=>{if(event.target===$("account-dialog"))$("account-dialog").close()});
$("account-dialog").addEventListener("click",event=>{
  const link=event.target.closest("[data-account-form]");
  if(link)showAccountForm(link.dataset.accountForm);
});
$("orders-refresh").addEventListener("click",loadOrders);
handleAuthSubmit("signin",async form=>{
  const {error}=await supabase.auth.signInWithPassword({email:form.elements["signin-email"].value,password:form.elements["signin-password"].value});
  if(error)throw error;
  $("account-dialog").close();toast("You’re signed in");
});
handleAuthSubmit("signup",async form=>{
  const {data,error}=await supabase.auth.signUp({
    email:form.elements["signup-email"].value,
    password:form.elements["signup-password"].value,
    options:{emailRedirectTo:window.location.origin+"/"}
  });
  if(error)throw error;
  if(data.session){$("account-dialog").close();toast("Your account is ready")}
  else setAccountMessage("Check your email for a confirmation link to finish creating your account.");
});
handleAuthSubmit("reset",async form=>{
  const {error}=await supabase.auth.resetPasswordForEmail(form.elements["reset-email"].value,{redirectTo:window.location.origin+"/"});
  if(error)throw error;
  setAccountMessage("If an account exists for that email, a password reset link is on its way.");
});
handleAuthSubmit("update-password",async form=>{
  const {error}=await supabase.auth.updateUser({password:form.elements["new-password"].value});
  if(error)throw error;
  showAccountForm("signedin");setAccountMessage("Your password has been updated.");
});
$("account-signout").addEventListener("click",async()=>{
  try{
    const {error}=await supabase.auth.signOut();
    if(error)throw error;
    $("account-dialog").close();toast("You’re signed out");
  }catch(error){console.error(error);setAccountMessage(error.message||"Could not sign out. Please try again.")}
});
async function loadStore(){
  if(!supabase)throw new Error("Supabase isn’t configured. Ask the shop owner to check the Render environment variables.");
  const {data:productRows,error:productsError}=await supabase.from("store_products").select("*").order("sort_order");
  if(productsError)throw productsError;
  const {data:contentRow,error:contentError}=await supabase.from("store_content").select("content").eq("id",1).single();
  if(contentError)throw contentError;
  products=productRows.map(row=>({id:row.id,name:row.name,cat:row.category,price:Number(row.price),imageUrl:row.image_url,bg:row.background,tag:row.badge,desc:row.description}));
  site=contentRow.content;
  renderFaq(Array.isArray(site.faq)?site.faq:defaultFaq);
  $("hero-title").innerHTML=site.heroTitle;$("hero-intro").textContent=site.heroIntro;
  $("custom-title").innerHTML=site.customTitle;$("custom-intro").textContent=site.customIntro;
  const [emailName,emailDomain]=site.storeEmail.split("@");
  $("custom-email").href="mailto:"+encodeURIComponent(emailName)+"@"+emailDomain+"?subject=Custom%203D%20print%20enquiry";
  $("store-name").innerHTML=escapeHtml(site.storeName.toUpperCase())+"<small>3D PRINTED GOODS</small>";
  $("footer-store-name").innerHTML=escapeHtml(site.storeName.toUpperCase())+"<small>3D PRINTED GOODS</small>";
  $("footer-store-copy").textContent=site.storeName;document.title=site.storeName+" — Printed for real life";
  cart=cart.filter(item=>products.some(product=>product.id===item.id));saveCart();renderProducts();renderCart();
}
function renderFaq(items){
  const container=$("faq-items");
  container.replaceChildren();
  items.forEach(item=>{
    if(!item||typeof item.question!=="string"||typeof item.answer!=="string")return;
    const details=document.createElement("details");
    const summary=document.createElement("summary");
    const answer=document.createElement("p");
    summary.textContent=item.question;
    answer.textContent=item.answer;
    details.append(summary,answer);
    container.append(details);
  });
}
function renderProducts(){
  const query=$("search").value.toLowerCase().trim();
  const list=products.filter(p=>(cat==="All"||p.cat===cat)&&(p.name.toLowerCase().includes(query)||p.desc.toLowerCase().includes(query)));
  $("products").innerHTML=list.length?list.map(p=>`<article class="product-card"><div class="product-art" style="background:${escapeHtml(p.bg)}"><span class="sku">${escapeHtml(p.tag||p.cat.toUpperCase())}</span>${p.imageUrl?`<img class="product-photo" src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" loading="lazy">`:'<div class="product-photo-placeholder"><span>ADD A PHOTO</span></div>'}<button class="add" data-add="${p.id}">ADD TO BAG — ${money(p.price)}</button></div><div class="product-meta"><div><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.desc)}</p></div><span class="price">${money(p.price)}</span></div></article>`).join(""):'<p class="empty">No matching prints. Try another search.</p>';
}
function saveCart(){localStorage.setItem("woo-prints-cart",JSON.stringify(cart))}
function add(id){const item=cart.find(x=>x.id===id);item?item.qty++:cart.push({id,qty:1});saveCart();renderCart();toast("Added to your bag")}
function qty(id,delta){const item=cart.find(x=>x.id===id);if(!item)return;item.qty+=delta;if(item.qty<1)cart=cart.filter(x=>x.id!==id);saveCart();renderCart()}
function removeItem(id){cart=cart.filter(x=>x.id!==id);saveCart();renderCart()}
function renderCart(){
  const count=cart.reduce((sum,item)=>sum+item.qty,0);
  $("bag-count").textContent=count;$("drawer-count").textContent=count+" item"+(count===1?"":"s");
  $("cart-lines").innerHTML=cart.length?cart.map(item=>{const p=products.find(product=>product.id===item.id);return `<div class="cart-item"><div class="cart-thumb" style="background:${escapeHtml(p.bg)}">${p.imageUrl?`<img src="${escapeHtml(p.imageUrl)}" alt="" loading="lazy">`:'<span class="cart-photo-placeholder">PHOTO</span>'}</div><div><h3>${escapeHtml(p.name)}</h3><p>${money(p.price)}</p><div class="qty"><button data-qty="${p.id}" data-delta="-1">−</button>${item.qty}<button data-qty="${p.id}" data-delta="1">+</button></div></div><div><b>${money(p.price*item.qty)}</b><br><button class="remove" data-remove="${p.id}">Remove</button></div></div>`}).join(""):'<p class="empty">Your bag is empty.<br>Go find something to print.</p>';
  $("total").textContent=money(cart.reduce((sum,item)=>sum+products.find(p=>p.id===item.id).price*item.qty,0));
}
function openCart(){$("drawer").classList.add("open");$("shade").classList.add("open")}
function closeCart(){$("drawer").classList.remove("open");$("shade").classList.remove("open")}
let timer;function toast(message){$("toast").textContent=message;$("toast").classList.add("show");clearTimeout(timer);timer=setTimeout(()=>$("toast").classList.remove("show"),2500)}
async function startCheckout(){
  if(!cart.length){toast("Your bag is empty");return}
  const button=$("checkout");button.disabled=true;
  try{
    const headers={"Content-Type":"application/json"};
    const {data:authData,error:authError}=await supabase.auth.getSession();
    if(authError)throw authError;
    if(authData.session)headers.Authorization=`Bearer ${authData.session.access_token}`;
    const response=await fetch("/api/checkout/session",{
      method:"POST",headers,
      body:JSON.stringify({cart:cart.map(item=>({id:item.id,quantity:item.qty}))})
    });
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||`Checkout failed (${response.status}).`);
    if(typeof result.url!=="string")throw new Error("Stripe did not return a checkout link.");
    window.location.assign(result.url);
  }catch(error){console.error(error);toast(error.message||"Could not start checkout. Please try again.")}
  finally{button.disabled=false}
}
async function handleCheckoutReturn(){
  const params=new URLSearchParams(window.location.search);
  const state=params.get("checkout");
  if(state==="cancelled"){toast("Checkout cancelled. Your bag is still saved.");history.replaceState(null,"",location.pathname+location.hash);return}
  if(state!=="success")return;
  const sessionId=params.get("session_id");
  if(!sessionId){toast("Could not verify the payment. Your bag is still saved.");return}
  try{
    const response=await fetch("/api/checkout/session/"+encodeURIComponent(sessionId));
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||"Could not verify the payment.");
    if(result.paid){
      cart=[];saveCart();renderCart();toast("Payment received — thank you!");
      history.replaceState(null,"",location.pathname+location.hash);
    }else toast("Payment is not confirmed yet. Your bag is still saved.");
  }catch(error){console.error(error);toast("Could not verify payment. Your bag is still saved.")}
}
$("filters").addEventListener("click",event=>{const button=event.target.closest("[data-cat]");if(!button)return;cat=button.dataset.cat;document.querySelectorAll(".filter").forEach(item=>item.classList.toggle("active",item===button));renderProducts()});
$("products").addEventListener("click",event=>{const button=event.target.closest("[data-add]");if(button)add(Number(button.dataset.add))});
$("cart-lines").addEventListener("click",event=>{const quantity=event.target.closest("[data-qty]"),remove=event.target.closest("[data-remove]");if(quantity)qty(Number(quantity.dataset.qty),Number(quantity.dataset.delta));if(remove)removeItem(Number(remove.dataset.remove))});
$("search").addEventListener("input",renderProducts);$("open-cart").onclick=openCart;$("close-cart").onclick=closeCart;$("shade").onclick=closeCart;document.addEventListener("keydown",event=>{if(event.key==="Escape")closeCart()});
$("checkout").onclick=startCheckout;
$("year").textContent=new Date().getFullYear();
loadStore().then(handleCheckoutReturn).catch(error=>{console.error(error);$("products").innerHTML='<p class="empty">Shop is temporarily unavailable. Please refresh to try again.</p>'});
