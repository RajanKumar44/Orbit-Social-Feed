import express from 'express'
import { MongoClient, ObjectId } from 'mongodb'
import cors from 'cors'
import helmet from 'helmet'
import bcrypt from 'bcryptjs'
import sharp from 'sharp'
import { createHash, randomBytes } from 'node:crypto'
import { rateLimit } from 'express-rate-limit'
import { pathToFileURL } from 'node:url'

const digest = s => createHash('sha256').update(s).digest('hex')
const clean = v => typeof v === 'string' ? v.trim() : ''
function requireValue(valid, message, status=400) {
  if (!valid) throw Object.assign(new Error(message), {status})
}
function id(s) {
  requireValue(typeof s==='string' && /^[0-9a-f]{24}$/.test(s),'Invalid post ID')
  return new ObjectId(s)
}
async function picture(input) {
  if (!input) return null
  requireValue(typeof input==='string' && /^data:image\/(png|jpeg|webp);base64,/.test(input),'Choose a PNG, JPEG or WebP image.')
  try {
    const img=sharp(Buffer.from(input.split(',')[1],'base64'),{limitInputPixels:24000000})
    const info=await img.metadata()
    if(!['png','jpeg','webp'].includes(info.format)) throw Error()
    // Re-encode uploads and strip metadata before storing them.
    const bytes=await img.rotate().resize(1440,1440,{fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer()
    return bytes.toString('base64')
  } catch { requireValue(false,'Invalid or oversized image. Try a smaller photo.') }
}
export async function makeApp(db) {
  const users=db.collection('users'), posts=db.collection('posts')
  await Promise.all([users.createIndex({email:1},{unique:true}),users.createIndex({handle:1},{unique:true}),
    users.createIndex({'sessions.hash':1}),posts.createIndex({author:1,_id:-1}), posts.createIndex({likes:1,_id:-1})])
  if(process.env.ORBIT_WELCOME==='true') {
    await posts.updateOne({_id:new ObjectId('694000000000000000000001')},{$setOnInsert:{
      author:'orbit_team',art:true,created:new Date(),likes:[],comments:[],photo:true,
      text:'Welcome to Orbit! What’s one thing you’re building, learning or exploring this week?',
      alt:'A ringed planet above layers of purple mountains and pine trees at sunset'
    }},{upsert:true})
  }
  const app=express()
  app.set('trust proxy',1)
  app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'}}),cors())
  app.get('/health',async(req,res)=>{await db.command({ping:1});res.json({ok:true})})
  const limit=(max)=>rateLimit({windowMs:60000,limit:max,message:{error:'Too many requests. Try again in a minute.'}})
  app.use('/api',limit(180),express.json({limit:'7mb'}),(req,res,next)=>{
    res.set('Cache-Control','no-store')
    req.body=req.body||{}
    next()
  })
  app.post(['/api/signup','/api/login'],limit(12),async(req,res)=>{
    const email=clean(req.body.email).toLowerCase(),password=req.body.password
    requireValue(email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email.')
    requireValue(typeof password==='string'&&password.length>=8&&Buffer.byteLength(password)<=72,'Use at least 8 characters and at most 72 bytes.')
    const token=randomBytes(32).toString('hex')
    const session={hash:digest(token),expires:new Date(Date.now()+604800000)}
    let handle
    if(req.path==='/api/signup'){
      handle=clean(req.body.handle).toLowerCase()
      requireValue(handle!=="orbit_team" && /^[a-z0-9_]{3,22}$/.test(handle),'Use 3–22 letters, numbers or underscores.')
      await users.insertOne({email,handle,password:await bcrypt.hash(password,12),sessions:[session]})
    } else {
      const user=await users.findOne({email})
      requireValue(user && await bcrypt.compare(password,user.password),'Email or password is incorrect.',401)
      handle=user.handle
      await users.updateOne({_id:user._id},{$push:{sessions:{$each:[session],$slice:-5}}})
    }
    res.json({handle,token})
  })
  app.get('/api/images/:id',async(req,res)=>{
    const doc=await posts.findOne({_id:id(req.params.id)},{projection:{image:1}})
    requireValue(doc?.image,'Image unavailable',404)
    res.type('webp').set('Cache-Control','public,max-age=3600').send(Buffer.from(doc.image,'base64'))
  })
  app.get('/api/posts',async(req,res)=>{
    const q={}
    if(req.query.before) q._id={$lt:id(req.query.before)}
    for(const key of ['author','likes']) if(req.query[key]) q[key]=clean(req.query[key])
    if(req.query.photo==='1')q.photo=true
    // The built-in _id index provides a deterministic cursor even for identical timestamps.
    const rows=await posts.find(q,{projection:{image:0}}).sort({_id:-1}).limit(9).toArray()
    res.json({items:rows.slice(0,8),next:rows.length>8?rows[7]._id:null})
  })
  app.get('/api/posts/:id',async(req,res)=>{
    const post=await posts.findOne({_id:id(req.params.id)},{projection:{image:0}})
    requireValue(post,'Post unavailable',404)
    res.json(post)
  })
  app.use('/api',async(req,res,next)=>{
    const hash=digest((req.headers.authorization||'').replace(/^Bearer /,''))
    const user=await users.findOne({sessions:{$elemMatch:{hash,expires:{$gt:new Date()}}}},{projection:{handle:1}})
    requireValue(user,'Sign in to continue.',401)
    req.author=user.handle
    if(req.path==='/logout' && req.method==='POST'){
      await users.updateOne({_id:user._id},{$pull:{sessions:{hash}}})
      return res.sendStatus(204)
    }
    next()
  })
  app.get('/api/me',(req,res)=>res.json({handle:req.author}))
  app.post('/api/posts',limit(15),async(req,res)=>{
    const text=clean(req.body.text),alt=clean(req.body.alt)
    requireValue(text.length<=1200 && alt.length<=180,'Shorten your post or image description.')
    const image=await picture(req.body.image)
    requireValue(text||image,'Write something or add a photo.')
    const post={author:req.author,text,alt,photo:!!image,created:new Date(),likes:[],comments:[]}
    const {insertedId}=await posts.insertOne({...post,image})
    res.status(201).json({...post,_id:insertedId})
  })
  app.put('/api/posts/:id/like',async(req,res)=>{
    requireValue(typeof req.body.liked==='boolean','Choose a like state.')
    const op=req.body.liked?'$addToSet':'$pull'
    const post=await posts.findOneAndUpdate({_id:id(req.params.id)},{[op]:{likes:req.author}},{returnDocument:'after',projection:{image:0}})
    requireValue(post,'Post unavailable',404)
    res.json(post)
  })
  app.post('/api/posts/:id/comments',async(req,res)=>{
    const text=clean(req.body.text)
    requireValue(text && text.length<=400,'Enter a comment up to 400 characters.')
    const comment={_id:new ObjectId(),author:req.author,text,created:new Date()}
    const post=await posts.findOneAndUpdate({_id:id(req.params.id),'comments.999':{$exists:false}},{$push:{comments:comment}},{returnDocument:'after',projection:{image:0}})
    requireValue(post,'Post unavailable or discussion full',409)
    res.status(201).json(post)
  })
  app.delete('/api/posts/:id',async(req,res)=>{
    const result=await posts.deleteOne({_id:id(req.params.id),author:req.author})
    requireValue(result.deletedCount,'Only the author can remove a post.',403)
    res.sendStatus(204)
  })
  app.use((err,req,res,next)=>{
    if(err.code===11000)return res.status(409).json({error:'That email or username is already in use.'})
    if(err.status===413)return res.status(413).json({error:'Choose a file under 5 MB.'})
    if(err.type==='entity.parse.failed')return res.status(400).json({error:'Invalid JSON.'})
    if(err.status && err.status<500)return res.status(err.status).json({error:err.message})
    res.status(500).json({error:'Service unavailable. Try again shortly.'})
  })
  return app
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try{
    const client=await new MongoClient(process.env.MONGODB_URI,{maxPoolSize:10}).connect()
    const app=await makeApp(client.db('orbit'))
    app.listen(process.env.PORT||4100,'0.0.0.0',()=>console.log('Orbit online'))
  }catch{console.error('Unable to start. Check MONGODB_URI, database permissions and Atlas network access.');process.exit(1)}
}
