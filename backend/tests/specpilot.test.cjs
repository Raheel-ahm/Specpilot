const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const {validatePasswordRules} = require('../src/modules/auth/auth.validation');
const {engineerOnly, clientOnly,protect} = require('../src/middleware/auth');
const {createProjectValidation,handleValidationErrors} = require('../src/modules/projects/projects.validation');
const Project = require('../src/models/Project');
const Invitation = require('../src/models/ProjectInvitation');
const app = express();
app.use(express.json());
const ok = (req,res)=>res.sendStatus(204);
app.get('/session',protect,ok);
for(const [name,guard] of [['engineering',engineerOnly],['client',clientOnly]]) {
  // Synthetic identities only in this isolated test application.
  app.get('/'+name+'/:role',(req,res,next)=>{req.user={role:req.params.role};next()},guard,ok);
}
app.post('/validate',createProjectValidation,handleValidationErrors,ok);
let server,url;
before(async()=>{
  server=app.listen(0,'127.0.0.1');
  await require('node:events').once(server,'listening');
  url='http://127.0.0.1:'+server.address().port;
});
after(()=>server.close());
for(const [id,size,expected] of [['01',7,false],['02',8,true],['03',72,true],['04',73,false]])
  test('ATC-'+id+' password '+size+' ASCII bytes',()=>{
    assert.equal(validatePasswordRules('Aa1!'+'x'.repeat(size-4)).valid,expected);
  });
for(const [id,path,status] of [['05','session',401],['06','engineering/engineer',204],['07','engineering/client',403],['08','client/engineer',403]])
  test('ATC-'+id+' '+path,async()=>assert.equal((await fetch(url+'/'+path)).status,status));
const valid={name:'Lab',description:'Manage bookings',clientName:'Test Client',clientEmail:'client@example.org'};
for(const [id,changes,field] of [['09',{name:'AB'}],['10',{name:' A '},'name'],['11',{name:'a'.repeat(150)}],['12',{name:'a'.repeat(151)},'name'],['13',{clientEmail:'invalid'},'clientEmail'],['14',{description:undefined},'description']])
 test('ATC-'+id+' project validation '+(field||'valid'),async()=>{
  const r=await fetch(url+'/validate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...valid,...changes})});
  assert.equal(r.status,field?400:204);
  if(field) assert.equal((await r.json()).errors[0].field,field);
 });
test('ATC-15 project ID format',()=>{
  assert.match(new Project().projectId,new RegExp('^SP-'+new Date().getFullYear()+'-[A-F0-9]{6}$'));
});
const invite={...valid,project:new mongoose.Types.ObjectId(),engineerId:new mongoose.Types.ObjectId(),projectId:new Project().projectId,tokenHash:'test-only',expiresAt:new Date(Date.now()+60000)};
test('ATC-16 new invitation defaults',async()=>{
 const item=new Invitation(invite);
 await item.validate();
 assert.equal(item.status,'pending');
 assert.equal(item.resentCount,0);
});
for(const [id,field,value] of [['17','status','unknown'],['18','expiresAt',undefined],['19','resentCount',-1]])
 test('ATC-'+id+' invitation rejects invalid '+field,async()=>{
  await assert.rejects(new Invitation({...invite,[field]:value}).validate(),e=>Boolean(e.errors?.[field]));
 });
