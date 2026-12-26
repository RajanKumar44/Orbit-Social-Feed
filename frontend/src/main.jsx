import React,{useState as state,useRef,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {House,Heart,MessageCircle,ImagePlus,ArrowUpRight,X,LogOut,Trash2,Link2,Send,RefreshCw,Globe2,Camera,ChevronDown,UserRound,LockKeyhole,Orbit,ArrowRight} from 'lucide-react'
import '@fontsource-variable/manrope'
import './style.css'

const base=(import.meta.env.VITE_API_URL||(import.meta.env.PROD?'https://orbit-social-rk44.onrender.com':'http://localhost:4100')).replace(/\/$/,'')+'/api/'
const read=(key,fallback)=>JSON.parse(localStorage.getItem(key)||'null')??fallback
const write=(key,data)=>localStorage.setItem(key,JSON.stringify(data))
const img=p=>p.art?'/dusk.svg':base+'images/'+p._id
const time=d=>{
  const mins=Math.floor((Date.now()-new Date(d))/60000)
  return mins<1?'Just now':mins<60?mins+'m ago':mins<1440?Math.floor(mins/60)+'h ago':new Date(d).toLocaleDateString('en-IN',{month:'short',day:'numeric'})
}
function Avatar({name}){
  const idx=(name||'').split('').reduce((s,c)=>s+c.charCodeAt(0),0)%5
  return <span className={'avatar a'+idx}>{!name?<UserRound/>:name==='orbit_team'?<Orbit/>:name.slice(0,2).toUpperCase()}</span>
}
function Dialog({title,close,children}){
  const ref=useRef()
  useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close()},[])
  return <dialog ref={ref} aria-label={title} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}>
    <section><div className="row between"><h2>{title}</h2><button aria-label="Close" onClick={close}><X/></button></div>{children}</section>
  </dialog>
}
function Auth({mode,setMode,login,api}){
  const signup=mode==='signup'
  const [error,setError]=state(''),[busy,setBusy]=state(false)
  async function submit(e){
    e.preventDefault();setBusy(true);setError('')
    try{login(await api(mode,Object.fromEntries(new FormData(e.target))))}
    catch(err){setError(err.message)}finally{setBusy(false)}
  }
  return <Dialog title={signup?'Join Orbit':'Welcome back'} close={()=>setMode('')}>
    <form onSubmit={submit}>
      <p>{signup?'Choose a public username to join the conversation.':'Sign in to post, like and comment.'}</p>
      {signup&&<label>Username<input name="handle" required autoComplete="username" placeholder="e.g. skywalker" pattern="[a-zA-Z0-9_]{3,22}" title="3–22 letters, numbers or underscores"/></label>}
      <label>Email<input name="email" type="email" placeholder="you@example.com" autoComplete="email" required/></label>
      <label>Password<input name="password" type="password" minLength="8" placeholder="At least 8 characters" autoComplete={signup?'new-password':'current-password'} required/></label>
      {error&&<p role="alert">{error}</p>}
      <button className="primary full" disabled={busy}>{busy?'Please wait…':signup?'Create account':'Sign in'}<ArrowRight/></button>
    </form>
    <button className="swap" onClick={()=>{setMode(signup?'login':'signup');setError('')}}>{signup?'Already a member? Sign in':'New here? Create an account'}</button>
  </Dialog>
}
function Composer({user,sign,send,notify}){
  const [text,set]=state(''),[image,setImage]=state(''),[alt,setAlt]=state(''),[busy,wait]=state(false)
  const input=useRef()
  function attach(e){
    const file=e.target.files[0];e.target.value=''
    if(!file)return
    if(file.size>5*1024*1024||!['image/webp','image/png','image/jpeg'].includes(file.type))return notify('Choose a JPG, PNG or WebP up to 5 MB.')
    const reader=new FileReader()
    reader.onload=()=>setImage(reader.result)
    reader.onerror=()=>notify('Could not read this file.')
    reader.readAsDataURL(file)
  }
  async function submit(){
    if(!user)return sign()
    wait(true)
    try{await send({text,image,alt:image?alt:''});set('');setImage('');setAlt('')}
    catch(e){notify(e.message)}finally{wait(false)}
  }
  return <section className="card compose">
    <div className="row"><Avatar name={user}/><textarea id="draft" aria-label="Post text" readOnly={!user} onClick={()=>!user&&sign()} maxLength="1200" placeholder="What’s on your mind?" value={text} onChange={e=>set(e.target.value)} rows={text?Math.min(9,2+Math.floor(text.length/45)):1}/></div>
    {image&&<div className="preview"><img src={image} alt="Post preview"/><button aria-label="Remove photo" onClick={()=>setImage('')}><X/></button>
      <input aria-label="Image description" placeholder="Describe this photo for screen readers" maxLength={180} value={alt} onChange={e=>setAlt(e.target.value)}/></div>}
    <div className="row bar"><input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={attach}/>
    <button onClick={()=>user?input.current.click():sign()}><ImagePlus/>{image?'Replace':'Photo'}</button>
    <span className="muted row"><Globe2 size={15}/>Public</span><small>{text.length>0&&text.length+'/1200'}</small>
    <button className="primary" disabled={busy||!!user&&!(image||text.trim())} onClick={submit}>{busy?'Posting…':'Post'}<ArrowUpRight size={17}/></button></div>
  </section>
}
function Post({p,user,sign,update,api,notify,remove,zoom}){
  const [discussion,show]=state(false),[reply,setReply]=state(''),[pending,busy]=state(false),[people,list]=state(false)
  const liked=p.likes.includes(user)
  async function react(comment=false){
    if(!user)return sign()
    busy(true)
    try{
      if(!comment)update({...p,likes:liked?p.likes.filter(x=>x!==user):[...p.likes,user]})
      const result=comment?await api('posts/'+p._id+'/comments',{text:reply}):await api('posts/'+p._id+'/like',{liked:!liked},'PUT')
      update(result);if(comment)setReply('')
    }catch(e){update(p);notify(e.message)}finally{busy(false)}
  }
  return <article className="card">
    <div className="by row"><Avatar name={p.author}/><div><b>{p.art?'Orbit Team':'@'+p.author}</b>
      <small className="row">{time(p.created)} · <Globe2 size={12}/></small></div>
    {user===p.author&&<button aria-label="Delete post" onClick={()=>remove(p)}><Trash2 size={17}/></button>}</div>
    {p.text&&<p className="copy">{p.text}</p>}
    {p.photo&&<button className="image" onClick={()=>zoom(p)} aria-label="View full image"><img loading="lazy" src={img(p)} alt={p.alt||'Photo from '+p.author}/></button>}
    <div className="row actions">
      <button aria-label={liked?'Unlike':'Like'} aria-pressed={liked} className={liked?'liked':''} disabled={pending} onClick={()=>react()}><Heart fill={liked?'currentColor':'none'}/>{p.likes.length}</button>
      <button aria-label="Comments" aria-expanded={discussion} onClick={()=>show(!discussion)}><MessageCircle/>{p.comments.length}</button>
      {p.likes.length>0&&<button className="who" onClick={()=>list(true)}>View likes</button>}
      <button aria-label="Copy post link" title="Copy post link" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+'/?post='+p._id);notify('Link copied')}catch{notify('Clipboard unavailable')}}}><Link2/></button>
    </div>
    {people&&<Dialog title="Likes" close={()=>list(false)}>{p.likes.map(n=><p key={n}>@{n}</p>)}</Dialog>}
    {discussion&&<div className="comments">
      {p.comments.map(c=><div key={c._id} className="comment"><Avatar name={c.author}/><div><b>@{c.author}</b><small> · {time(c.created)}</small><p>{c.text}</p></div></div>)}
      {!p.comments.length&&<small>Start the conversation.</small>}
      {user?<form className="row" onSubmit={e=>{e.preventDefault();react(true)}}><input aria-label="Write a comment" maxLength={400} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Write a comment…"/><button disabled={!reply.trim()||pending} aria-label="Send comment"><Send/></button></form>:<button className="swap" onClick={sign}>Sign in to comment</button>}
    </div>}
  </article>
}
function App(){
  const [auth,setAuth]=state(()=>read('orbit',null)),[mode,setMode]=state('')
  const [rows,put]=state([]),[next,after]=state(null),[filter,select]=state('Feed')
  const [pending,wait]=state(false),[err,setError]=state(''),[notice,tell]=state('')
  const [single,focus]=state(new URLSearchParams(location.search).get('post'))
  const [photo,zoom]=state(null),[target,remove]=state(null)
  const seq=useRef(0),timer=useRef()
  const user=auth?.handle
  function notify(msg){tell(msg);clearTimeout(timer.current);timer.current=setTimeout(()=>tell(''),3500)}
  function sign(){setMode('login')}
  function login(data){setAuth(data);write('orbit',data);setMode('');select('Feed')}
  async function api(path,data,method=data?'POST':'GET'){
    let r
    try{r=await fetch(base+path,{method,signal:AbortSignal.timeout(75000),headers:{...(data?{'Content-Type':'application/json'}:{}),...(auth?{Authorization:'Bearer '+auth.token}:{})},body:JSON.stringify(data)})}
    catch{throw Error('Could not reach Orbit. Check your connection and try again.')}
    if(r.status===204)return
    const result=await r.json().catch(()=>({error:'Service unavailable. Please retry.'}))
    if(!r.ok){
      if(r.status===401 && auth && path!=='login'){login(null);sign()}
      throw Error(result.error||'Something went wrong.')
    }
    return result
  }
  async function load(cursor=null){
    const n=++seq.current
    wait(true);setError('')
    const q=new URLSearchParams()
    if(cursor)q.set('before',cursor)
    if(filter==='My posts')q.set('author',user)
    if(filter==='Liked')q.set('likes',user)
    if(filter==='Photos')q.set('photo','1')
    try{
      const {items,next}=single?{items:[await api('posts/'+encodeURIComponent(single))]}:await api('posts?'+q)
      if(seq.current===n){put(prev=>cursor?[...prev,...items]:items);after(next)}
    }catch(e){if(seq.current===n)setError(e.message)}finally{if(seq.current===n)wait(false)}
  }
  useEffect(()=>{put([]);after(null);load()},[filter,user,single])
  useEffect(()=>{if(auth)api('me').catch(e=>notify(e.message))},[])
  const leave=()=>{if(single){history.replaceState({},'',location.pathname);focus(null)}}
  function navigate(tab){
    if(!user&&['Liked','My posts'].includes(tab))return sign()
    leave();select(tab);window.scrollTo(0,0)
  }
  const update=p=>put(old=>old.map(r=>r._id===p._id?p:r).filter(r=>filter!=='Liked'||r.likes.includes(user)))
  async function send(data){
    const p=await api('posts',data)
    if(filter!=='Feed'||single)navigate('Feed')
    else{seq.current++;wait(false);put(prev=>[p,...prev])}
    notify('Post published')
  }
  const nav=[['Feed',House],['Photos',Camera],['Liked',Heart],['My posts',UserRound]]
  return <>
    <header><div className="shell row between">
      <button className="brand" onClick={()=>navigate('Feed')}><img src="/orbit.svg" alt=""/>Orbit</button>
      <nav className="row">{nav.map(([n,I])=><button key={n} onClick={()=>navigate(n)} className={!single&&filter===n?'active':''}><I size={18}/>{n}</button>)}</nav>
      <div className="row account">{user?<><Avatar name={user}/><b>@{user}</b><button aria-label="Sign out" title="Sign out" onClick={async()=>{try{await api('logout',{})}catch(e){notify(e.message)}finally{login(null)}}}><LogOut size={18}/></button></>:<><button onClick={sign}>Sign in</button><button className="primary" onClick={()=>setMode('signup')}>Join Orbit</button></>}</div>
    </div></header>
    <main className="shell"><div className="stream">
      <div className="row between heading"><h1>{single?'Post':filter==='Feed'?'Community feed':filter}</h1>
      {single?<button onClick={()=>navigate('Feed')}>All posts</button>:<button className="refresh" disabled={pending} onClick={()=>load()}><RefreshCw size={15}/>Refresh</button>}</div>
      {!single&&filter==='Feed'&&<Composer key={user||'guest'} user={user} sign={sign} send={send} notify={notify}/>}
      {rows.map(p=><Post key={p._id} {...{p,user,sign,update,api,notify,remove,zoom}}/>)}
      {pending?<div role="status" className="card status">Loading posts…</div>:err?<div className="card status" role="alert">{err}<button className="swap" onClick={()=>load(rows.length?next:null)}>Retry</button></div>:!rows.length?<div className="card status"><Orbit size={36}/><h2>{filter==='Liked'?'No likes yet':'No posts yet'}</h2><p>{filter==='Liked'?'Tap the heart on any post to find it here.':'Be the first to share a thought or photo.'}</p><button className="swap" onClick={()=>navigate('Feed')}>Go to feed</button></div>:next&&<button className="more" onClick={()=>load(next)}>Load more <ChevronDown size={16}/></button>}
    </div>
    <aside>
      <section className="intro"><div className="rings"/><span>ORBIT / COMMUNITY</span><h2>{user?'Hello, @'+user:'A space for your ideas.'}</h2><p>{user?'Share a small win, a work in progress or a question.':'Share what you’re working on and meet curious people along the way.'}</p>
        <button onClick={()=>{if(!user)return setMode('signup');navigate('Feed');requestAnimationFrame(()=>document.getElementById('draft')?.focus())}}>{user?'New post':'Create account'}<ArrowRight size={17}/></button>
      </section>
      <section className="card guide"><h3>Community guide</h3>{[[Heart,'Be kind','Give feedback you’d like to receive.'],[Camera,'Credit creators','Share your own work or ask first.'],[LockKeyhole,'Protect privacy','Keep personal details off the feed.']].map(([I,title,text])=><div className="row" key={title}><I size={18}/><div><b>{title}</b><small>{text}</small></div></div>)}</section>
      <small className="credit">Orbit · Built by Rajan Kumar Singh</small>
    </aside></main>
    {mode&&<Auth {...{mode,setMode,login,api}}/>}
    {photo&&<Dialog title="Photo" close={()=>zoom(null)}><img className="large" alt={photo.alt} src={img(photo)}/></Dialog>}
    {target&&<Dialog title="Delete post?" close={()=>remove(null)}><p>This will also remove its likes and comments.</p><button className="primary danger" onClick={async()=>{try{await api('posts/'+target._id,undefined,'DELETE');put(old=>old.filter(x=>x._id!==target._id));leave();notify('Post deleted')}catch(e){notify(e.message)}remove(null)}}>Delete permanently</button></Dialog>}
    {notice&&<div role="status" className="notice">{notice}</div>}
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
