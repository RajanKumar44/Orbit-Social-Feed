import {test} from 'node:test'
import assert from 'node:assert/strict'
import { MongoClient } from 'mongodb'
import sharp from 'sharp'
import { makeApp } from '../server.js'

test('Orbit API on a disposable Mongo database',async t=>{
  const client=await new MongoClient(process.env.TEST_MONGO || 'mongodb://127.0.0.1:27017').connect()
  const db=client.db('orbit_test_'+Date.now())
  const app=await makeApp(db)
  const server=app.listen(0,'127.0.0.1')
  await new Promise(resolve=>server.once('listening',resolve))
  t.after(async()=>{server.close();await db.dropDatabase();await client.close()})
  const base='http://127.0.0.1:'+server.address().port+'/api/'
  async function api(path,data,token,status=200,method=data?'POST':'GET'){
    const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+(token||'')},body:JSON.stringify(data)})
    assert.equal(response.status,status,path)
    return status===204?null:response.json()
  }
  const credentials=handle=>({handle,email:handle+'@example.org',password:'example-only'})
  const a=(await api('signup',credentials('nova'))).token
  const b=(await api('signup',credentials('luna'))).token
  await t.test('unique identities, login and invalid login',async()=>{
    await api('signup',credentials('nova'),null,409)
    await api('login',credentials('nova'))
    await api('login',{...credentials('nova'),password:'incorrect'},null,401)
    assert.notEqual((await db.collection('users').findOne()).password,'example-only')
  })
  await t.test('reject guests, blanks, corrupt files and malformed cursors',async()=>{
    await api('posts',{text:'test'},null,401)
    await api('posts',{text:'   '},a,400)
    await api('posts',{image:'data:image/png;base64,AA=='},a,400)
    await api('posts?before=bad',undefined,null,400)
  })
  const image='data:image/png;base64,'+(await sharp({create:{width:24,height:18,channels:3,background:'red'}}).png().toBuffer()).toString('base64')
  const p=await api('posts',{image},a,201)
  const path='posts/'+p._id
  await t.test('image-only, combined post and public feed',async()=>{
    await api('posts',{image,text:'hi'},b,201)
    const img=await fetch(base+'images/'+p._id)
    assert.equal(img.headers.get('content-type'),'image/webp')
    const feed=await api('posts')
    assert.equal(feed.items.length,2)
    assert.ok(!JSON.stringify(feed).includes('example.org'))
  })
  await t.test('concurrent reactions are idempotent and attributed',async()=>{
    const like=liked=>api(path+'/like',{liked},b,200,'PUT')
    await Promise.all([like(true),like(true),api(path+'/comments',{text:'Hello'},b,201)])
    const row=(await api('posts?likes=luna')).items[0]
    assert.deepEqual(row.likes,['luna'])
    assert.equal(row.comments[0].author,'luna')
    assert.equal((await like(false)).likes.length,0)
    await api(path+'/comments',{text:' '},a,400)
    await api(path,undefined,b,403,'DELETE')
    await api(path,undefined,a,204,'DELETE')
  })
  await t.test('pagination under new inserts, two collections, logout',async()=>{
    for(let n=0;n<9;n++)await api('posts',{text:'Post '+n},a,201)
    const first=await api('posts')
    await api('posts',{text:'Newest'},b,201)
    const second=await api('posts?before='+first.next)
    assert.equal(new Set([...first.items,...second.items].map(p=>p._id)).size,10)
    assert.equal(second.next,null)
    assert.deepEqual((await db.listCollections().toArray()).map(c=>c.name).sort(),['posts','users'])
    await api('logout',{},a,204)
    await api('me',undefined,a,401)
  })
})
