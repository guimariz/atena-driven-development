'use strict';
// SPEC-038 B-002: disposable area per plan, permanent deletion on close. Synthetic fixtures only.
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict');
const root=p.resolve(__dirname,'..'),{build}=require('./build-atena-portable.cjs');
fs.mkdirSync(p.join(root,'tmp'),{recursive:true});
const temp=fs.mkdtempSync(p.join(root,'tmp','atena-scratch-'));process.on('exit',()=>{if(!process.env.ATENA_KEEP_TMP)try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
const pkg=p.join(temp,'package'),checks=[],limits=[];build(pkg);
const cli=require(p.join(pkg,'lib/cli.cjs')),run=(...a)=>cli.main(['cleanup',...a]);
const test=(name,fn)=>{fn();checks.push(name);};
const put=(dir,rel,b='x')=>{const f=p.join(dir,rel);fs.mkdirSync(p.dirname(f),{recursive:true});fs.writeFileSync(f,b);return f;};
const has=(dir,rel)=>fs.existsSync(p.join(dir,rel));
const tree=dir=>{const o={};(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=p.join(d,e.name);if(e.isDirectory())w(f);else o[p.relative(dir,f)]=fs.readFileSync(f).toString('base64');}})(dir);return o;};
let n=0;const project=()=>{const dir=p.join(temp,'projeto '+(++n));fs.mkdirSync(dir);return dir;};
const A='.atena/scratch/PLAN-1/';

test('acceptance: prototype, error and 3 candidates go; the accepted image and the receipt stay',()=>{
  const dir=project();assert.equal(run('open',dir,'--plan','PLAN-1').action,'open-preview');assert.deepEqual(tree(dir),{});
  assert.equal(run('open',dir,'--plan','PLAN-1','--apply').action,'opened');assert.equal(fs.readFileSync(p.join(dir,'.atena/scratch/.gitignore'),'utf8'),'*\n');
  put(dir,A+'prototipo/main.gd','print(1)');put(dir,A+'erro.log','falhou');for(const i of [1,2,3])put(dir,A+'imagens/candidata '+i+'.png','img'+i);
  put(dir,'assets/heroi.png','aceita');put(dir,'main.tscn','path="res://assets/heroi.png"');
  const before=tree(dir),preview=run('close',dir,'--plan','PLAN-1');assert.equal(preview.action,'close-preview');assert.equal(preview.permanent,true);assert.equal(preview.areas[0].toDelete.files,5);assert.deepEqual(tree(dir),before);
  const r=run('close',dir,'--plan','PLAN-1','--apply');assert.equal(r.action,'closed');assert(!has(dir,'.atena/scratch/PLAN-1'));
  assert.deepEqual(Object.keys(tree(dir)).map(x=>x.replaceAll(p.sep,'/')).sort(),['.atena/scratch/.gitignore',r.receipt,'assets/heroi.png','main.tscn'].sort());
  const receipt=JSON.parse(fs.readFileSync(p.join(dir,r.receipt),'utf8'));assert.equal(receipt.status,'deleted');assert.equal(receipt.areas[0].deleted.length,5);assert.match(receipt.areas[0].deleted[0].sha256,/^[a-f0-9]{64}$/);
  assert.equal(run('close',dir,'--plan','PLAN-1','--apply').action,'nothing-to-clean');
});
test('canon, evidence and other plans can never be selected',()=>{
  const dir=project();for(const f of ['.atena/vault/canon/regra.md','.atena/evidence/e.md','.atena/scratch/PLAN-10/outro.png','.atena/scratch/PLAN-2/outro.png'])put(dir,f);put(dir,A+'a.png');
  const before=tree(dir);
  for(const id of ['../vault/canon','..','.','PLAN-1/../PLAN-2','PLAN-1\\..','*','','C:','.atena','PLAN-1.'])assert.throws(()=>run('close',dir,'--plan',id,'--apply'),undefined,id);
  assert.throws(()=>run('close',dir,'--apply'),/--plan/);assert.deepEqual(tree(dir),before);
  run('close',dir,'--plan','PLAN-1','--apply');for(const f of Object.keys(before))if(!f.includes('PLAN-1'+p.sep))assert(has(dir,f),f);
});
test('files still used by the project are kept and named, in any path style',()=>{
  const dir=project(),used=['godot.png','win.png','com espaco.png','url espaco.png','pasta/dentro.png','spec.png','grande.png'];
  for(const f of [...used,'livre.png','Godot2.png'])put(dir,A+f);
  put(dir,'main.tscn','path="res://.atena/scratch/PLAN-1/godot.png"');put(dir,'a.json','"C:\\\\x\\\\.ATENA\\\\Scratch\\\\plan-1\\\\WIN.png"');put(dir,'b.md','![x](.atena/scratch/PLAN-1/com espaco.png) ![y](.atena/scratch/PLAN-1/url%20espaco.png)');
  put(dir,'load.gd','dir("res://.atena/scratch/PLAN-1/pasta/")');put(dir,'.atena/specs/s/spec.md','ver ../../scratch/PLAN-1/spec.png; area .atena/scratch/PLAN-1/ do plano');
  put(dir,'mundo.pck',Buffer.concat([Buffer.alloc(8*1024*1024-10),Buffer.from('.atena/scratch/PLAN-1/grande.png'),Buffer.alloc(100)]));
  const r=run('close',dir,'--plan','PLAN-1','--apply');assert.equal(r.action,'closed-with-leftovers');assert.match(r.next,/cleanup pending/);
  assert.deepEqual(r.areas[0].kept.map(k=>k.path).sort(),[...used].sort());for(const f of used)assert(has(dir,A+f),f);assert(!has(dir,A+'livre.png'));assert(!has(dir,A+'Godot2.png'));
  assert(r.areas[0].kept.find(k=>k.path==='godot.png').usedBy.includes('main.tscn'));assert.equal(run('pending',dir).areas[0].files,used.length);
});
test('a script that loads the whole area protects all of it; the longer id PLAN-10 does not protect PLAN-1',()=>{
  let dir=project();put(dir,A+'a.png');put(dir,'tool.py','glob(".atena/scratch/PLAN-1")');assert.equal(run('close',dir,'--plan','PLAN-1','--apply').action,'closed-with-leftovers');assert(has(dir,A+'a.png'));
  dir=project();put(dir,A+'a.png');put(dir,'tool.py','glob(".atena/scratch/PLAN-10")');assert.equal(run('close',dir,'--plan','PLAN-1','--apply').action,'closed');
});
test('links and junctions are removed as links; their targets survive',()=>{
  const dir=project();put(dir,'.atena/vault/canon/regra.md','canon');put(dir,A+'x.txt');fs.symlinkSync(p.join(dir,'.atena/vault/canon'),p.join(dir,A,'atalho'),'junction');
  assert.equal(run('close',dir,'--plan','PLAN-1','--apply').action,'closed');assert.equal(fs.readFileSync(p.join(dir,'.atena/vault/canon/regra.md'),'utf8'),'canon');
  const d2=project();put(d2,'.atena/vault/canon/regra.md','canon');fs.mkdirSync(p.join(d2,'.atena/scratch'),{recursive:true});fs.symlinkSync(p.join(d2,'.atena/vault/canon'),p.join(d2,'.atena/scratch/PLAN-1'),'junction');
  assert.throws(()=>run('close',d2,'--plan','PLAN-1','--apply'),/link refused/i);assert(has(d2,'.atena/vault/canon/regra.md'));
});
test('recovery copies leave only with verification evidence, and only those of the plan',()=>{
  const dir=project();put(dir,A+'a.png');put(dir,'.atena/recovery/PLAN-1/bkp.zip');put(dir,'.atena/recovery/antigo/bkp.zip');put(dir,'.atena/evidence/ok.md');
  let r=run('close',dir,'--plan','PLAN-1','--apply');assert.match(r.recoveryPending,/PLAN-1/);assert(has(dir,'.atena/recovery/PLAN-1/bkp.zip'));
  for(const v of ['.atena/evidence/nao.md','README.md','.atena/evidence/../vault'])assert.throws(()=>run('close',dir,'--plan','PLAN-1','--verified',v,'--apply'));assert(has(dir,'.atena/recovery/PLAN-1/bkp.zip'));
  r=run('close',dir,'--plan','PLAN-1','--verified','.atena/evidence/ok.md','--apply');assert.equal(r.action,'closed');assert(!has(dir,'.atena/recovery/PLAN-1'));assert(has(dir,'.atena/recovery/antigo/bkp.zip'));
});
test('unreadable project file stops everything; lock blocks; interruption is resumable',()=>{
  const dir=project();for(const f of ['a.png','b.png'])put(dir,A+f);put(dir,'cena.tscn');const before=tree(dir),open=fs.openSync;
  try{fs.openSync=function(f,...a){if(String(f).endsWith('cena.tscn'))throw Object.assign(Error('no'),{code:'EACCES'});return open(f,...a);};assert.throws(()=>run('close',dir,'--plan','PLAN-1','--apply'),/Nothing deleted.*cena\.tscn/);}finally{fs.openSync=open;}assert.deepEqual(tree(dir),before);
  const lock=put(dir,'.atena/operation.lock','{}');assert.throws(()=>run('close',dir,'--plan','PLAN-1','--apply'));fs.unlinkSync(lock);assert.deepEqual(tree(dir),before);
  const unlink=fs.unlinkSync;try{fs.unlinkSync=function(f){if(String(f).endsWith('b.png'))throw Object.assign(Error('busy'),{code:'EBUSY'});return unlink(f);};assert.throws(()=>run('close',dir,'--plan','PLAN-1','--apply'),/busy/);}finally{fs.unlinkSync=unlink;}
  assert(has(dir,A+'b.png'));assert(!has(dir,'.atena/operation.lock'));assert.equal(run('close',dir,'--plan','PLAN-1','--apply').action,'closed');
});
test('read-only files go; dependency folders take one receipt line; files made outside the area are only listed',()=>{
  const dir=project();put(dir,'.atena/generated/antigo.png');fs.utimesSync(p.join(dir,'.atena/generated/antigo.png'),new Date(1e12),new Date(1e12));run('open',dir,'--plan','PLAN-1','--apply');
  fs.chmodSync(put(dir,A+'ro.png'),0o444);for(let i=0;i<30;i++)put(dir,A+'app/node_modules/m'+i+'/i.js');put(dir,'.atena/generated/novo.png');
  const r=run('close',dir,'--plan','PLAN-1','--apply');assert.equal(r.action,'closed');assert.deepEqual(r.createdOutside.files,['.atena/generated/novo.png']);assert(has(dir,'.atena/generated/novo.png'));
  const rec=JSON.parse(fs.readFileSync(p.join(dir,r.receipt),'utf8'));assert.equal(rec.areas[0].deleted.length,2);assert.equal(rec.areas[0].deleted.find(x=>x.files).files,30);
});
test('unchanged old files are skipped only when the area started empty; recent copies with an old date are read',()=>{
  const real=fs.statSync,old=1e12;const aged=(re,times)=>{fs.statSync=function(f,...a){const s=real(f,...a);if(re.test(String(f)))Object.assign(s,times);return s;};};
  const reads=(dir,re)=>{const o=fs.openSync;let c=0;fs.openSync=function(f,...a){if(re.test(String(f)))c++;return o(f,...a);};try{run('close',dir,'--plan','PLAN-1');}finally{fs.openSync=o;}return c;};
  try {
    let dir=project();run('open',dir,'--plan','PLAN-1','--apply');put(dir,A+'a.png');put(dir,'velho.gd');put(dir,'.atena/specs/velho.md');aged(/velho/,{mtimeMs:old,ctimeMs:old,birthtimeMs:old});
    assert.equal(reads(dir,/velho\.gd/),0);assert.equal(reads(dir,/velho\.md/),1);
    aged(/velho/,{mtimeMs:old});assert.equal(reads(dir,/velho\.gd/),1);
    dir=project();put(dir,A+'a.png');run('open',dir,'--plan','PLAN-1','--apply');put(dir,'velho.gd');aged(/velho/,{mtimeMs:old,ctimeMs:old,birthtimeMs:old});assert.equal(reads(dir,/velho\.gd/),1);
    dir=project();put(dir,A+'a.png');put(dir,'velho.gd');assert.equal(reads(dir,/velho\.gd/),1);
  } finally {fs.statSync=real;}
});
console.log(JSON.stringify({status:'pass',checks,limits:[...limits,'Same Windows machine; no macOS/Linux run','Files without the plan folder in their path (assembled at run time) cannot be detected as references']},null,2));
