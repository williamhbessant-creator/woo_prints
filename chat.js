const toggle=document.getElementById("ai-chat-toggle");
const panel=document.getElementById("ai-chat-panel");
const closeButton=document.getElementById("ai-chat-close");
const form=document.getElementById("ai-chat-form");
const input=document.getElementById("ai-chat-input");
const sendButton=document.getElementById("ai-chat-send");
const transcript=document.getElementById("ai-chat-messages");
const conversation=[];

function setChatOpen(isOpen){
  panel.hidden=!isOpen;
  toggle.setAttribute("aria-expanded",String(isOpen));
  if(isOpen)input.focus();
}

function appendMessage(text,kind){
  const message=document.createElement("div");
  message.className=`ai-chat-message ai-chat-${kind}`;
  message.textContent=text;
  transcript.append(message);
  transcript.scrollTop=transcript.scrollHeight;
  return message;
}

toggle.addEventListener("click",()=>setChatOpen(panel.hidden));
closeButton.addEventListener("click",()=>setChatOpen(false));
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&!panel.hidden)setChatOpen(false);
});

form.addEventListener("submit",async event=>{
  event.preventDefault();
  const text=input.value.trim();
  if(!text)return;

  input.value="";
  conversation.push({role:"user",content:text});
  appendMessage(text,"user");
  input.disabled=true;
  sendButton.disabled=true;
  const pending=appendMessage("Thinking…","assistant");

  try{
    const response=await fetch("/api/ai/chat",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({messages:conversation.slice(-10)})
    });
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||"The assistant couldn’t reply just now.");
    if(typeof result.reply!=="string"||!result.reply.trim())throw new Error("The assistant returned an empty reply.");
    pending.textContent=result.reply;
    conversation.push({role:"assistant",content:result.reply});
    if(conversation.length>10)conversation.splice(0,conversation.length-10);
  }catch(error){
    pending.remove();
    appendMessage(error.message||"The assistant couldn’t reply just now. Please try again.","assistant");
  }finally{
    input.disabled=false;
    sendButton.disabled=false;
    input.focus();
  }
});
