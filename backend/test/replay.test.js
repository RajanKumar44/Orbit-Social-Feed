import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MongoClient} from 'mongodb'
import {makeApp} from '../server.js'

test('Replay concurrent reactions and check exact comment delivery',async t=>{
  const uri=process.env.TEST_MONGO||'mongodb://127.0.0.1:27017'
  assert.match(uri,/^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/?$/)
  const client=await new MongoClient(uri,{serverSelectionTimeoutMS:5000}).connect()
  const db=client.db('orbit_replay_'+Date.now())
  t.after(async()=>{try{await db.dropDatabase()}finally{await client.close()}})
  const server=(await makeApp(db)).listen(0,'127.0.0.1')
  await new Promise(resolve=>server.once('listening',resolve))
  t.after(()=>server.close())
  async function call(route,token,body,method=body?'POST':'GET'){
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{
      method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})
    assert.ok(res.ok,route+' '+res.status)
    return res.json()
  }
  const names=['iris','jade','blue','fern']
  const tokens=await Promise.all(names.map(async handle=>(await call('signup','',{handle,email:handle+'@example.org',password:'local-test-only'})).token))
  const post='posts/'+(await call('posts',tokens[0],{text:'Replay fixture'}))._id
  const reactions=liked=>Array.from({length:40},(_,i)=>call(post+'/like',tokens[i%4],{liked},'PUT'))
  const expected=Array.from({length:20},(_,i)=>names[i%4]+':reply-'+i)
  await Promise.all([...reactions(true),...expected.map((_,i)=>call(post+'/comments',tokens[i%4],{text:'reply-'+i}))])
  const read=()=>call(post,'')
  const before=await read()
  assert.deepEqual(before.likes.sort(),[...names].sort())
  const checkComments=p=>assert.deepEqual(p.comments.map(c=>c.author+':'+c.text).sort(),[...expected].sort())
  checkComments(before)
  await Promise.all(reactions(false))
  const after=await read()
  assert.deepEqual(after.likes,[])
  checkComments(after)
})
