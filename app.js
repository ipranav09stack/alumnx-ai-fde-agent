const STORE_KEY = 'alumnx-participant-preview-v1';
const emptyState = { conversations: [], activeId: null };
let state = loadState();
const messagesEl = document.querySelector('#messages');
const chatListEl = document.querySelector('#chat-list');
let whatsappStats={conversations:0,processedMessages:0,inputTokens:0,outputTokens:0,estimatedCostUsd:0,sentimentCounts:{positive:0,neutral:0,negative:0},topicCounts:{},conversationUsage:[],configured:false};

function loadState(){try{return {...emptyState,...JSON.parse(localStorage.getItem(STORE_KEY)||'{}')}}catch{return {...emptyState}}}
function saveState(){localStorage.setItem(STORE_KEY,JSON.stringify(state));renderChatList();renderDashboard()}
function currentConversation(){return state.conversations.find(c=>c.id===state.activeId)}
function newConversation(){const c={id:crypto.randomUUID(),title:'New conversation',messages:[],createdAt:Date.now()};state.conversations.unshift(c);state.activeId=c.id;saveState();renderMessages();return c}
function ensureConversation(){return currentConversation()||newConversation()}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function money(value){return `$${Number(value||0).toFixed(6)}`}
function renderChatList(){
  chatListEl.innerHTML=state.conversations.map(c=>`<div class="chat-row-wrap ${c.id===state.activeId?'active':''}" data-row="${c.id}"><button class="chat-row" data-chat="${c.id}" title="Open conversation">${escapeHtml(c.title)}</button><div class="chat-actions" aria-label="Conversation actions"><button data-chat-action="edit" data-id="${c.id}">Rename</button><button data-chat-action="copy" data-id="${c.id}">Copy</button><button data-chat-action="delete" data-id="${c.id}">Delete</button></div></div>`).join('');
  chatListEl.onclick=async e=>{
    const action=e.target.closest('[data-chat-action]');
    if(action){e.stopPropagation();const c=state.conversations.find(x=>x.id===action.dataset.id);if(!c)return;
      if(action.dataset.chatAction==='edit'){const title=window.prompt('Edit conversation name',c.title);if(title?.trim()){c.title=title.trim().slice(0,80);saveState()}}
      if(action.dataset.chatAction==='delete'){if(!window.confirm(`Delete “${c.title}” from saved chat history?`))return;state.conversations=state.conversations.filter(x=>x.id!==c.id);if(state.activeId===c.id)state.activeId=state.conversations[0]?.id||null;saveState();renderMessages()}
      if(action.dataset.chatAction==='copy'){const transcript=c.messages.map(m=>`${m.role==='user'?'You':'Alumnx'}: ${m.text}`).join('\n\n');try{await navigator.clipboard.writeText(transcript||c.title)}catch{const helper=document.createElement('textarea');helper.value=transcript||c.title;document.body.appendChild(helper);helper.select();document.execCommand('copy');helper.remove()}action.textContent='Copied';setTimeout(()=>{if(action.isConnected)action.textContent='Copy'},1200)}
      return;
    }
    const row=e.target.closest('[data-chat]');if(row){state.activeId=row.dataset.chat;saveState();renderMessages()}
  };
  chatListEl.oncontextmenu=e=>{const wrap=e.target.closest('.chat-row-wrap');if(!wrap)return;e.preventDefault();chatListEl.querySelectorAll('.menu-open').forEach(x=>x.classList.remove('menu-open'));wrap.classList.add('menu-open')};
  chatListEl.querySelectorAll('.chat-row-wrap').forEach(wrap=>{let timer;let suppressClick=false;wrap.onpointerdown=e=>{if(e.target.closest('.chat-actions'))return;timer=setTimeout(()=>{wrap.classList.add('menu-open');suppressClick=true},550)};wrap.onpointerup=wrap.onpointercancel=wrap.onpointerleave=()=>clearTimeout(timer);wrap.querySelector('.chat-row').onclick=e=>{if(suppressClick){e.preventDefault();e.stopPropagation();suppressClick=false}}});
}
document.addEventListener('click',e=>{if(!e.target.closest('.chat-row-wrap'))document.querySelectorAll('.chat-row-wrap.menu-open').forEach(x=>x.classList.remove('menu-open'))});
function addMessage(role,text,extra={}){const c=ensureConversation();const m={id:crypto.randomUUID(),role,text,feedback:null,at:Date.now(),...extra};c.messages.push(m);if(c.title==='New conversation'&&role==='user')c.title=text.slice(0,30)+(text.length>30?'…':'');saveState();renderMessages();return m}
function usageSummary(usage){if(!usage)return '';const allInput=Number(usage.promptTokens||0),answer=Number(usage.answerTokens||0),thinking=Number(usage.thinkingTokens||0);return `<div class="usage-line">${escapeHtml(usage.model||'Gemini')} · ${allInput.toLocaleString()} input · ${(answer+thinking).toLocaleString()} output · est. ${money(usage.estimatedCostUsd)}${thinking?` (${thinking} thinking)`:''}</div>`}
function normalizeDisplayedJobs(jobs){const items=Array.isArray(jobs)?jobs:[];if(items.length!==1||typeof items[0]?.text!=='string'||!(/\b1\.\s+\*\*/.test(items[0].text)))return items;const text=items[0].text,first=text.search(/\b1\.\s+\*\*/);return text.slice(first).split(/(?=\s+\d+\.\s+\*\*)/g).map(entry=>{const match=entry.trim().match(/^\d+\.\s+\*\*(.*?)\*\*\s+at\s+([\s\S]*)$/);if(!match)return null;const title=match[1].trim(),rest=match[2];const company=(rest.match(/^(.+?)(?=\s+(?:Experience:|Location:|Skills:|Apply:)|$)/i)||[])[1]?.trim()||'';const field=(name,next)=>(rest.match(new RegExp(`${name}:\\s*([\\s\\S]*?)(?=\\s*(?:\\|\\s*)?(?:${next})|$)`,'i'))||[])[1]?.trim().replace(/\s*\|\s*$/,'')||'';const skillText=field('Skills','Apply:'),url=(rest.match(/Apply:\s*(https?:\/\/\S+)/i)||[])[1]?.replace(/[),.;]+$/,'')||'';return {title,company,experience:field('Experience','Location:|Skills:|Apply:'),location:field('Location','Skills:|Apply:'),skills:skillText?skillText.split(/,\s*/):[],url}}).filter(Boolean)}
function resumeDetails(profile,jobs,note,jobsConfigured){if(!profile)return '';const list=(items)=>Array.isArray(items)&&items.length?`<ul>${items.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul>`:'<p>Not found in the resume.</p>';const jobItems=normalizeDisplayedJobs(jobs);const emptyJobs=jobsConfigured===false?'Job matching is waiting for the Alumnx Jobs connection.':'No job matches were returned.';return `<div class="resume-result"><h3>Resume summary</h3><p>${escapeHtml(profile.summary||'')}</p><strong>Skills</strong>${list(profile.skills)}<strong>Experience</strong>${list(profile.experience)}<strong>Education</strong>${list(profile.education)}<h3>Matching jobs</h3>${jobItems.length?jobItems.map(j=>{const item=typeof j==='string'?{text:j}:(j||{});const href=item.url||item.link||item.job_url;const skills=Array.isArray(item.skills)?item.skills.join(', '):item.skills;const facts=[item.experience?`Experience: ${item.experience}`:'',item.location?`Location: ${item.location}`:'',skills?`Skills: ${skills}`:''].filter(Boolean);return `<div class="job-result"><strong>${escapeHtml(item.title||item.name||'Job match')}</strong>${item.company||item.text||item.description?`<p>${escapeHtml(item.company||item.text||item.description)}</p>`:''}${facts.length?`<div class="job-result-facts">${facts.map(f=>`<span>${escapeHtml(f)}</span>`).join('')}</div>`:''}${href&&/^https?:\/\//i.test(href)?`<a href="${escapeHtml(href)}" target="_blank" rel="noopener">View job</a>`:''}</div>`}).join(''):`<p>${emptyJobs}</p>`}${note?`<p class="resume-note">${escapeHtml(note)}</p>`:''}</div>`}
function timeLabel(at){return new Date(at||Date.now()).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
function renderMessages(){const c=currentConversation();if(!c||!c.messages.length){messagesEl.innerHTML=`<div class="message"><div class="message-avatar">✳</div><div><div class="bubble">Hi! I’m the Alumnx AI assistant. The Knowledge Base describes Alumnx AI Labs as a Hyderabad-based AI training and applied-AI company founded by Vijender Pochampally. Ask me about its programs, projects, career advice, or FDE Talent Hunt. If I can’t find an answer in the Knowledge Base, I’ll say so.<span class="message-time">${timeLabel(Date.now())}</span></div><div class="message-meta">Alumnx assistant · Knowledge Base</div></div></div>`;return}messagesEl.innerHTML=c.messages.map(m=>`<div class="message ${m.role}"><div class="message-avatar">${m.role==='user'?'P':'✳'}</div><div><div class="bubble">${escapeHtml(m.text)}<span class="message-time">${timeLabel(m.at)}</span></div>${m.role==='assistant'?`${resumeDetails(m.profile,m.jobs,m.note,m.jobsConfigured)}${usageSummary(m.usage)}${m.sources?.length?`<div class="source-line">Source: ${escapeHtml(m.sources.join(' · '))}</div>`:''}${m.sentiment&&!m.feedback?`<div class="sentiment-line">AI-evaluated conversation sentiment: ${escapeHtml(m.sentiment)}</div>`:''}<div class="feedback">Was this helpful? ${['Happy','Neutral','Not happy'].map(x=>`<button data-feedback="${m.id}" data-value="${x}" ${m.feedback===x?'disabled':''}>${x}</button>`).join('')}</div>`:''}</div></div>`).join('');messagesEl.querySelectorAll('[data-feedback]').forEach(b=>b.onclick=()=>setFeedback(b.dataset.feedback,b.dataset.value));messagesEl.scrollTop=messagesEl.scrollHeight}
function setFeedback(id,value){for(const c of state.conversations){const m=c.messages.find(x=>x.id===id);if(m){m.feedback=value;break}}saveState();renderMessages()}

async function sendQuestion(question){
  const c=ensureConversation();
  const history=c.messages.filter(m=>['user','assistant'].includes(m.role)).slice(-12).map(m=>({role:m.role==='assistant'?'model':'user',text:m.text}));
  addMessage('user',question);
  const pending=addMessage('assistant','Thinking…',{pending:true});
  try{
    const response=await fetch('/api/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question,history})});
    const result=await response.json();
    const target=currentConversation()?.messages.find(m=>m.id===pending.id);
    if(!target)return;
    if(!response.ok)target.text=result.error||'The assistant could not answer right now.';
    else{target.text=result.answer;target.usage=result.usage;target.sources=result.sources||[];target.sentiment=result.sentiment||'neutral'}
    delete target.pending;saveState();renderMessages();
  }catch{
    const target=currentConversation()?.messages.find(m=>m.id===pending.id);
    if(target){target.text='I could not reach the app server. Start the app with npm start, then reload this page.';delete target.pending;saveState();renderMessages()}
  }
}

document.querySelector('#chat-form').addEventListener('submit',e=>{e.preventDefault();const input=document.querySelector('#message-input');const text=input.value.trim();if(!text)return;input.value='';sendQuestion(text)});
document.querySelector('#new-chat').onclick=()=>newConversation();
document.querySelector('#resume-file').addEventListener('change',async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;const box=document.querySelector('#upload-preview');box.hidden=false;if(file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf')){box.textContent='Please attach a PDF resume.';return}if(file.size>10*1024*1024){box.textContent='This PDF is over 10 MB. Please choose a smaller file.';return}if(!window.confirm('The PDF is read locally. Extracted text is sent to Alumnx Gemini, then a short profile is sent to Alumnx Jobs for matching. Organizers log requests and replies. Continue only with a sample or non-confidential resume. Continue?')){box.textContent='Resume review cancelled.';return}ensureConversation();addMessage('user',`Review my resume and find matching jobs: ${file.name}`);const pending=addMessage('assistant',`Reading ${file.name}…`,{pending:true});box.textContent='Extracting resume text locally, then preparing a profile and job matches…';try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Could not read the selected file.'));reader.readAsDataURL(file)});const response=await fetch('/api/resume',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:file.name,data})});const result=await response.json();const target=currentConversation()?.messages.find(m=>m.id===pending.id);if(!target)return;if(!response.ok)target.text=result.error||'Resume review could not be completed.';else{target.text='Here is what I found in your resume.';target.profile=result.profile;target.jobs=result.jobs||[];target.jobsConfigured=result.jobsConfigured;target.note=result.note;target.usage=result.usage}delete target.pending;saveState();renderMessages();box.textContent=response.ok?'Resume review complete.':(result.error||'Resume review failed.')}catch(error){const target=currentConversation()?.messages.find(m=>m.id===pending.id);if(target){target.text=error.message||'Could not upload the resume.';delete target.pending;saveState();renderMessages()}box.textContent='Resume review failed. Please try again.'}});
document.querySelectorAll('.nav-item').forEach(b=>b.onclick=()=>{document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('active',x===b));const dashboard=b.dataset.view==='dashboard';document.querySelector('#chat-view').hidden=dashboard;document.querySelector('#dashboard-view').hidden=!dashboard});

function localDayKey(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}
function renderDashboard(){
  const all=state.conversations.flatMap(c=>c.messages),users=all.filter(m=>m.role==='user'),answered=all.filter(m=>m.role==='assistant'&&m.usage),feedback=answered.filter(m=>m.feedback);
  const input=answered.reduce((sum,m)=>sum+Number(m.usage.promptTokens||0),0),output=answered.reduce((sum,m)=>sum+Number(m.usage.answerTokens||0)+Number(m.usage.thinkingTokens||0),0),cost=answered.reduce((sum,m)=>sum+Number(m.usage.estimatedCostUsd||0),0);
  const totalInput=input+Number(whatsappStats.inputTokens||0),totalOutput=output+Number(whatsappStats.outputTokens||0),totalCost=cost+Number(whatsappStats.estimatedCostUsd||0);
  document.querySelector('#metric-convos').textContent=(state.conversations.length+Number(whatsappStats.conversations||0)).toLocaleString();
  document.querySelector('#metric-queries').textContent=(users.length+Number(whatsappStats.processedMessages||0)).toLocaleString();
  document.querySelector('#metric-tokens').textContent=(totalInput+totalOutput).toLocaleString();
  document.querySelector('#metric-cost').textContent=`$${totalCost.toFixed(6)}`;

  const topics={'About Alumnx':0,Programs:0,'Jobs & careers':0,Resume:0,'FDE Talent Hunt':0,Other:0};
  users.forEach(m=>{const q=String(m.text||'').toLowerCase();const topic=/fde|talent hunt|architecture form|submission/.test(q)?'FDE Talent Hunt':/resume|\bcv\b|curriculum vitae/.test(q)?'Resume':/job|career|role|hiring|internship|position/.test(q)?'Jobs & careers':/program|course|cohort|workshop|training|accelerator|curriculum/.test(q)?'Programs':/alumnx|company|founder|mission|team|location/.test(q)?'About Alumnx':'Other';topics[topic]++});
  for(const [topic,count] of Object.entries(whatsappStats.topicCounts||{}))if(Object.hasOwn(topics,topic))topics[topic]+=Number(count||0);
  const queryTotal=Object.values(topics).reduce((sum,count)=>sum+count,0),maxTopic=Math.max(1,...Object.values(topics));
  document.querySelector('#topic-list').innerHTML=Object.entries(topics).map(([name,count])=>`<div class="topic"><span>${name}</span><div class="topic-track"><span style="width:${count?Math.max(5,count/maxTopic*100):0}%"></span></div><strong>${queryTotal?Math.round(count/queryTotal*100):0}%</strong></div>`).join('');

  const sentiment={positive:0,neutral:0,negative:0};
  answered.filter(m=>m.sentiment&&!m.feedback).forEach(m=>{if(Object.hasOwn(sentiment,m.sentiment))sentiment[m.sentiment]++});
  for(const key of Object.keys(sentiment))sentiment[key]+=Number(whatsappStats.sentimentCounts?.[key]||0);
  const sentimentTotal=Object.values(sentiment).reduce((sum,count)=>sum+count,0),positivePct=sentimentTotal?sentiment.positive/sentimentTotal*100:0,neutralPct=sentimentTotal?sentiment.neutral/sentimentTotal*100:0;
  const sentimentDonut=document.querySelector('#sentiment-donut');
  sentimentDonut.style.background=sentimentTotal?`conic-gradient(from -90deg,#25ad72 0 ${positivePct}%,#edb83f ${positivePct}% ${positivePct+neutralPct}%,#e36973 ${positivePct+neutralPct}% 100%)`:'#ebe8f1';
  document.querySelector('#sentiment-total').textContent=sentimentTotal.toLocaleString();
  document.querySelector('#sentiment-legend').innerHTML=Object.entries({positive:'Positive',neutral:'Neutral',negative:'Negative'}).map(([key,label])=>`<div class="sentiment-key"><span><i class="dot ${key==='positive'?'happy':key==='negative'?'unhappy':'neutral'}"></i>${label}</span><strong>${sentiment[key].toLocaleString()}</strong></div>`).join('');

  const humanCount=feedback.length,aiCount=sentimentTotal,sourceTotal=humanCount+aiCount,sourceHumanPct=sourceTotal?humanCount/sourceTotal*100:0,sourceAiPct=sourceTotal?aiCount/sourceTotal*100:0;
  document.querySelector('#human-source-count').textContent=`${humanCount} · ${Math.round(sourceHumanPct)}%`;
  document.querySelector('#ai-source-count').textContent=`${aiCount} · ${Math.round(sourceAiPct)}%`;
  document.querySelector('#human-source-bar').style.width=`${sourceHumanPct}%`;
  document.querySelector('#ai-source-bar').style.width=`${sourceAiPct}%`;
  const ratings={Happy:0,Neutral:0,'Not happy':0};feedback.forEach(m=>{if(Object.hasOwn(ratings,m.feedback))ratings[m.feedback]++});
  document.querySelector('#human-rating-list').innerHTML=`<strong>Human satisfaction</strong>${Object.entries(ratings).map(([label,count])=>`<div class="rating-row"><span>${label}</span><span>${count}</span></div>`).join('')}`;

  const dailyMap=new Map();
  const addDaily=(date,inputTokens,outputTokens,estimatedCostUsd)=>{const d=new Date(Number(date)||date||Date.now()),key=localDayKey(d);dailyMap.set(key,{date:key,inputTokens:(dailyMap.get(key)?.inputTokens||0)+Number(inputTokens||0),outputTokens:(dailyMap.get(key)?.outputTokens||0)+Number(outputTokens||0),estimatedCostUsd:(dailyMap.get(key)?.estimatedCostUsd||0)+Number(estimatedCostUsd||0)})};
  answered.forEach(m=>addDaily(m.at,m.usage.promptTokens,Number(m.usage.answerTokens||0)+Number(m.usage.thinkingTokens||0),m.usage.estimatedCostUsd));
  (whatsappStats.dailyUsage||[]).forEach(day=>addDaily(day.date,day.inputTokens,day.outputTokens,day.estimatedCostUsd));
  const daily=[];for(let i=13;i>=0;i--){const date=new Date();date.setHours(0,0,0,0);date.setDate(date.getDate()-i);const key=localDayKey(date);daily.push(dailyMap.get(key)||{date:key,inputTokens:0,outputTokens:0,estimatedCostUsd:0})}
  const maxTokens=Math.max(1,...daily.map(day=>day.inputTokens+day.outputTokens)),maxCost=Math.max(0.000001,...daily.map(day=>day.estimatedCostUsd));
  const chartW=650,chartH=230,left=42,right=18,top=15,bottom=38,plotW=chartW-left-right,plotH=chartH-top-bottom,step=plotW/(daily.length-1),barW=Math.max(7,step*.42);
  const points=daily.map((day,i)=>{const total=day.inputTokens+day.outputTokens;return `${(left+i*step).toFixed(1)},${(top+plotH-total/maxTokens*plotH).toFixed(1)}`}).join(' ');
  const bars=daily.map((day,i)=>{const height=day.estimatedCostUsd/maxCost*(plotH*.88),x=left+i*step-barW/2,y=top+plotH-height;return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${height.toFixed(1)}" rx="3" fill="#bfe5dc"><title>${day.date}: ${money(day.estimatedCostUsd)}</title></rect>`}).join('');
  const dots=daily.map((day,i)=>{const [x,y]=points.split(' ')[i].split(',');return `<circle cx="${x}" cy="${y}" r="3.4" fill="#128c7e"/>`}).join('');
  const dateLabels=daily.map((day,i)=>i%3===0||i===daily.length-1?`<text x="${(left+i*step).toFixed(1)}" y="${chartH-11}" text-anchor="middle">${day.date.slice(5)}</text>`:'').join('');
  document.querySelector('#token-cost-trend').innerHTML=`<svg viewBox="0 0 ${chartW} ${chartH}" role="img" aria-label="Daily token usage and estimated cost for the last 14 days"><line x1="${left}" y1="${top+plotH}" x2="${chartW-right}" y2="${top+plotH}" class="chart-axis"/><line x1="${left}" y1="${top+plotH*.5}" x2="${chartW-right}" y2="${top+plotH*.5}" class="chart-grid"/><line x1="${left}" y1="${top}" x2="${chartW-right}" y2="${top}" class="chart-grid"/>${bars}<polyline points="${points}" class="token-line"/>${dots}${dateLabels}</svg>`;

  const recent=[];
  for(const conversation of state.conversations){
    const replies=conversation.messages.filter(message=>message.role==='assistant'&&message.usage),queries=conversation.messages.filter(message=>message.role==='user');
    if(!replies.length&&!queries.length)continue;
    const lastReply=replies.at(-1),human=replies.filter(message=>message.feedback),ai=replies.filter(message=>!message.feedback&&message.sentiment);
    const feedbackSummary=human.length?`${human.length} human`:ai.length?({positive:'Positive',neutral:'Neutral',negative:'Negative'}[ai.at(-1).sentiment]||'AI evaluated'):'—';
    recent.push({at:Number(lastReply?.at||queries.at(-1)?.at||conversation.createdAt||0),question:queries.at(-1)?.text||conversation.title,queries:queries.length,feedback:feedbackSummary,source:human.length?'Human Provided':ai.length?'AI Evaluated':'—',input:replies.reduce((sum,message)=>sum+Number(message.usage.promptTokens||0),0),output:replies.reduce((sum,message)=>sum+Number(message.usage.answerTokens||0)+Number(message.usage.thinkingTokens||0),0),cost:replies.reduce((sum,message)=>sum+Number(message.usage.estimatedCostUsd||0),0)});
  }
  for(const conversation of whatsappStats.conversationUsage||[])recent.push({at:Number(conversation.at||0),question:conversation.title,queries:Number(conversation.queries||0),feedback:'AI evaluated',source:'AI Evaluated',input:Number(conversation.inputTokens||0),output:Number(conversation.outputTokens||0),cost:Number(conversation.estimatedCostUsd||0)});
  recent.sort((a,b)=>b.at-a.at);
  const recentRows=recent.slice(0,8).map((item,index)=>`<tr><td>${index+1}</td><td title="${escapeHtml(item.question)}">${escapeHtml(item.question.length>66?item.question.slice(0,63)+'…':item.question)}</td><td>${item.queries}</td><td>${escapeHtml(item.feedback)}</td><td><span class="source-chip ${item.source==='Human Provided'?'human':'ai'}">${escapeHtml(item.source)}</span></td><td>${item.input.toLocaleString()} / ${item.output.toLocaleString()}</td><td>${money(item.cost)}</td></tr>`).join('');
  document.querySelector('#recent-conversation-table').innerHTML=recentRows||'<tr><td colspan="7" class="empty-cell">No replies yet. Start a chat to create analytics.</td></tr>';

  const status=document.querySelector('#whatsapp-status'),hint=document.querySelector('#whatsapp-setup-hint');
  if(status){status.textContent=whatsappStats.configured?'WhatsApp Business credentials are set. A public HTTPS deployment is still needed for Meta to reach the webhook.':'Not connected yet. Add the WhatsApp Business details from Alumnx/Meta and deploy the app to a public HTTPS address.';hint.textContent='Incoming text messages use the same Knowledge Base assistant. WhatsApp token, cost, topic, and AI sentiment totals are included when messages arrive.'}
}

async function refreshWhatsAppStats(){try{const r=await fetch('/api/status');const s=await r.json();whatsappStats=s.whatsapp||whatsappStats;renderDashboard()}catch{}}

renderChatList();renderMessages();renderDashboard();refreshWhatsAppStats();
