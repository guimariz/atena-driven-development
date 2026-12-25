'use strict';
// SPEC-034 B-004: report send / withdraw. Local; NO test calls the real site. A fake fetch is injected through the library
// (the CLI has no such option); CLI checks only exercise paths that never reach the network.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),cp=require('node:child_process');
const root=p.resolve(__dirname,'..'),{build}=require('./build-atena-portable.cjs');
fs.mkdirSync(p.join(root,'tmp'),{recursive:true});
const tmp=fs.mkdtempSync(p.join(root,'tmp','ks-'));process.on('exit',()=>{if(!process.env.ATENA_KEEP_TMP)try{fs.rmSync(tmp,{recursive:true,force:true});}catch{}});
const built=p.join(tmp,'package'),checks=[];build(built);
const send=require(p.join(built,'lib/send.cjs')),report=require(p.join(built,'lib/report.cjs'));
const cli=p.join(built,'bin/atena-add.cjs'),run=a=>cp.spawnSync(process.execPath,[cli,...a],{encoding:'utf8'});
const t=async(n,f)=>{await f();checks.push(n);};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const lead=h=>{let z=0;for(const c of h){const v=parseInt(c,16);if(v===0){z+=4;continue}z+=Math.clz32(v)-28;break}return z};

// ---- fixture: an installed project with a reviewed, consented public report ----
const proj=p.join(tmp,'proj');fs.mkdirSync(proj,{recursive:true});
assert.equal(run(['install',proj,'--apply']).status,0);
const scaf=run(['report','scaffold',proj,'--plan','PLAN-1','--public','--apply']);assert.equal(scaf.status,0,scaf.stderr);
const KR=p.join(proj,JSON.parse(scaf.stdout).path),box=p.dirname(KR);
const good=fs.readFileSync(KR,'utf8').replace('privacy: unreviewed','privacy: reviewed').replace('consent: "none"','consent: "1-draft"').replace('### indiano\n','### indiano\n- lesson: validar contrato antes de implementar | evidence: plano local | confidence: medium\n');
fs.writeFileSync(KR,good);
const addYaml=p.join(proj,'.atena/add.yaml'),enable=()=>fs.writeFileSync(addYaml,'project:\n  id: "x"\nknowledge_report:\n  send: true\n');
const disable=()=>fs.rmSync(addYaml,{force:true});
const rel=p.relative(proj,KR).split(p.sep).join('/'),id=/submission_id: "([^"]+)"/.exec(good)[1];

// ---- fake site ----
function fake(over={}) {
  const calls=[];let n=0;
  const f=async(url,init={})=>{
    calls.push({url,init});
    if(over.fail)throw over.fail;
    if(over.redirect)return new Response(null,{status:302,headers:{location:'https://evil.example/'}});
    const u=new URL(url);
    if(u.pathname==='/api/kr/challenge')return new Response(JSON.stringify(over.challenge??{ok:true,challenge:'chal'+String(++n).padStart(14,'0'),bits:12,expires_in:300}),{status:over.challengeStatus??200});
    if(u.pathname==='/api/kr/submit'){
      if(over.big)return new Response('x'.repeat(70000),{status:201});
      if(over.refuse)return new Response(JSON.stringify(over.refuse.body),{status:over.refuse.status});
      const [c,k]=String(init.headers['x-kr-pow']).split(':');
      if(lead(sha(c+':'+k))<12)return new Response(JSON.stringify({ok:false,code:'pow'}),{status:403});
      const text=Buffer.from(init.body).toString('utf8'),r=report.checkText(text);
      if(!r.ok)return new Response(JSON.stringify({ok:false,code:'invalid_report'}),{status:422});
      return new Response(JSON.stringify({ok:true,submission_id:r.fields.submission_id,retention_days:90}),{status:201});
    }
    if(u.pathname==='/api/kr/withdraw'){
      if(over.refuseWithdraw)return new Response(JSON.stringify({ok:false,code:'rate_limited'}),{status:429});
      return new Response(JSON.stringify({ok:true}),{status:200});
    }
    return new Response('{}',{status:404});
  };
  f.calls=calls;return f;
}
const rejects=(promise,re,msg)=>assert.rejects(promise,re,msg);

(async()=>{
await t('disabled by default: refuses, even the preview, and opens no connection',async()=>{
  disable();const f=fake();
  await rejects(send.send(proj,KR,{fetchImpl:f}),/Sending is disabled/);
  await rejects(send.send(proj,KR,{confirm:'abc',fetchImpl:f}),/Sending is disabled/);
  assert.equal(f.calls.length,0);
  const r=run(['report','send',rel,'--project',proj]);assert.equal(r.status,1);assert(/disabled/.test(r.stderr),r.stderr);
  fs.writeFileSync(addYaml,'knowledge_report:\n  send: false\n');await rejects(send.send(proj,KR,{fetchImpl:f}),/disabled/);
  fs.writeFileSync(addYaml,'# knowledge_report:\n#   send: true\nother:\n  send: true\n');await rejects(send.send(proj,KR,{fetchImpl:f}),/disabled/);
  assert.equal(f.calls.length,0);
});
enable();
await t('only a KR-*.md file directly in the outbox can be sent',async()=>{
  const f=fake();
  fs.writeFileSync(p.join(proj,'secret.md'),good);fs.writeFileSync(p.join(box,'notes.md'),good);fs.mkdirSync(p.join(box,'sub'),{recursive:true});fs.writeFileSync(p.join(box,'sub','KR-x.md'),good);
  for(const bad of [p.join(proj,'secret.md'),p.join(box,'notes.md'),p.join(box,'sub','KR-x.md'),p.join(proj,'AGENTS.md'),p.join(tmp,'nowhere.md'),box])await rejects(send.send(proj,bad,{confirm:'x',fetchImpl:f}),/Only a KR-|regular file|Expected/);
  assert.equal(f.calls.length,0);
});
await t('a report that is unreviewed, without consent, internal or with findings is refused',async()=>{
  const f=fake(),w=(name,text)=>{const file=p.join(box,name);fs.writeFileSync(file,text);return file};
  await rejects(send.send(proj,w('KR-a.md',good.replace('privacy: reviewed','privacy: unreviewed')),{fetchImpl:f}),/not reviewed/);
  await rejects(send.send(proj,w('KR-b.md',good.replace('consent: "1-draft"','consent: "none"')),{fetchImpl:f}),/no consent/);
  await rejects(send.send(proj,w('KR-c.md',good.replace('schema: 2','schema: 1').replace('profile: public\n','')),{fetchImpl:f}),/public-profile/);
  await rejects(send.send(proj,w('KR-d.md',good+'\npassword: hunter2hunter2'),{fetchImpl:f}),/did not pass check/);
  await rejects(send.send(proj,w('KR-e.md',good.replace(/installation_payload_hash: "[a-f0-9]{64}"/,'installation_payload_hash: "'+'0'.repeat(64)+'"')),{fetchImpl:f}),/attestation/);
  assert.equal(f.calls.length,0);for(const n of ['a','b','c','d','e'])fs.rmSync(p.join(box,'KR-'+n+'.md'));
});
await t('without --confirm: a full preview, token from the file hash, and no network',async()=>{
  const f=fake(),r=await send.send(proj,KR,{fetchImpl:f});
  assert.equal(r.action,'send-preview');assert.equal(r.network,'none');assert.equal(r.content,good);assert.equal(r.sha256,sha(Buffer.from(good)));assert.equal(r.confirm,r.sha256.slice(0,12));
  assert.equal(r.destination,'https://marizverso.com/api/kr/submit');assert.equal(f.calls.length,0);
  const c=run(['report','send',rel,'--project',proj]);assert.equal(c.status,0,c.stderr);const j=JSON.parse(c.stdout);assert.equal(j.action,'send-preview');assert.equal(j.network,'none');assert.equal(j.confirm,r.confirm);
});
await t('--confirm must match the exact file: wrong token or a file changed after the preview',async()=>{
  const f=fake(),token=sha(Buffer.from(good)).slice(0,12);
  await rejects(send.send(proj,KR,{confirm:'000000000000',fetchImpl:f}),/does not match this exact file/);
  await rejects(send.send(proj,KR,{confirm:token.slice(0,8),fetchImpl:f}),/does not match/);
  fs.writeFileSync(KR,good+'\n');await rejects(send.send(proj,KR,{confirm:token,fetchImpl:f}),/does not match this exact file/);
  fs.writeFileSync(KR,good);assert.equal(f.calls.length,0);
  // changed between the challenge and the upload
  const g=fake(),orig=g;const hook=async(u,i)=>{const r=await orig(u,i);if(String(u).endsWith('/challenge'))fs.writeFileSync(KR,good+'\n# tampered\n');return r};hook.calls=g.calls;
  await rejects(send.send(proj,KR,{confirm:token,fetchImpl:hook}),/changed after the preview/);fs.writeFileSync(KR,good);
  assert(!g.calls.some(c=>c.url.endsWith('/submit')));assert(!fs.existsSync(p.join(box,'receipts')));
});
await t('confirmed send: fixed https host, manual redirect, timeout signal, solved proof of work, exact bytes, receipt',async()=>{
  const f=fake(),token=sha(Buffer.from(good)).slice(0,12),r=await send.send(proj,KR,{confirm:token,fetchImpl:f,origin:'https://evil.example'});
  assert.equal(r.action,'send-done');assert.equal(r.submission_id,id);assert.equal(f.calls.length,2);
  assert.deepEqual(f.calls.map(c=>c.url),['https://marizverso.com/api/kr/challenge','https://marizverso.com/api/kr/submit']);
  for(const c of f.calls){assert.equal(c.init.redirect,'manual');assert.equal(c.init.credentials,'omit');assert(c.init.signal instanceof AbortSignal);assert(!('authorization' in (c.init.headers??{})))}
  const post=f.calls[1].init;assert.equal(post.method,'POST');assert.equal(post.headers['content-type'],'text/markdown');assert.equal(Buffer.from(post.body).toString('utf8'),good);
  const [chal,n]=post.headers['x-kr-pow'].split(':');assert(lead(sha(chal+':'+n))>=12);
  const rc=JSON.parse(fs.readFileSync(p.join(box,'receipts',id+'.json'),'utf8'));
  assert.equal(rc.submission_id,id);assert.equal(rc.host,'marizverso.com');assert.equal(rc.sha256,sha(Buffer.from(good)));assert(!('content' in rc));
  assert.equal(fs.readFileSync(KR,'utf8'),good,'the report stays in the outbox');
  const g=fake();await rejects(send.send(proj,KR,{confirm:token,fetchImpl:g}),/already sent/);assert.equal(g.calls.length,0);
});
const KR2=p.join(box,'KR-2026-12-18-plan-2.md'),good2=good.replace(id,crypto.randomUUID());
const fresh=()=>{fs.writeFileSync(KR2,good2);return sha(Buffer.from(good2)).slice(0,12)};
await t('a redirect is refused and not followed; nothing is recorded',async()=>{
  const tok=fresh(),f=fake({redirect:true});
  await rejects(send.send(proj,KR2,{confirm:tok,fetchImpl:f}),/Redirect refused/);assert.equal(f.calls.length,1);
  assert(!fs.existsSync(p.join(box,'receipts',/submission_id: "([^"]+)"/.exec(good2)[1]+'.json')));assert.equal(fs.readFileSync(KR2,'utf8'),good2);
});
await t('network failure or timeout: no retry, report kept, no receipt',async()=>{
  const tok=fresh();
  for(const fail of [Object.assign(new Error('timeout'),{name:'TimeoutError'}),Object.assign(new Error('down'),{code:'ECONNREFUSED'})]){
    const f=fake({fail});await rejects(send.send(proj,KR2,{confirm:tok,fetchImpl:f}),/Network failure.*nothing was sent.*stays in .*No retry/);assert.equal(f.calls.length,1,'one attempt only');
  }
  assert(fs.existsSync(KR2));assert(!fs.existsSync(p.join(box,'receipts',/submission_id: "([^"]+)"/.exec(good2)[1]+'.json')));
});
await t('a hostile challenge is refused before any work (bad shape, huge difficulty)',async()=>{
  const tok=fresh();
  for(const challenge of [{ok:true,challenge:'short',bits:12},{ok:true,challenge:'abcdefghijklmnop',bits:40},{ok:true,challenge:'abcdefghijklmnop',bits:0},{ok:true,challenge:'abcdefghijklmnop',bits:'12'},{ok:true,challenge:'../../etc/passwd/xxxx',bits:12}]){
    const f=fake({challenge});await rejects(send.send(proj,KR2,{confirm:tok,fetchImpl:f}),/Unexpected challenge/);assert.equal(f.calls.length,1);
  }
  const f=fake({challengeStatus:429,challenge:{ok:false,code:'rate_limited'}});await rejects(send.send(proj,KR2,{confirm:tok,fetchImpl:f}),/refused the request \(429, rate_limited\)/);
});
await t('the site refusing the report is reported without echoing the file',async()=>{
  const tok=fresh(),f=fake({refuse:{status:422,body:{ok:false,code:'unknown_installation'}}});
  await assert.rejects(send.send(proj,KR2,{confirm:tok,fetchImpl:f}),e=>/422, unknown_installation/.test(e.message)&&!e.message.includes('validar contrato')&&/stays in/.test(e.message));
  assert(!fs.existsSync(p.join(box,'receipts',/submission_id: "([^"]+)"/.exec(good2)[1]+'.json')));
  const big=fake({big:true});await rejects(send.send(proj,KR2,{confirm:tok,fetchImpl:big}),/Response too large/);
  const mism=fake({refuse:{status:201,body:{ok:true,submission_id:crypto.randomUUID()}}});await rejects(send.send(proj,KR2,{confirm:tok,fetchImpl:mism}),/refused the request/);
});
await t('only the fixed destinations are reachable',async()=>{
  assert.deepEqual(Object.values(send.URLS).every(u=>u.startsWith('https://marizverso.com/api/kr/')),true);
  assert.throws(()=>{send.URLS.submit='https://evil.example/'});assert.equal(send.URLS.submit,'https://marizverso.com/api/kr/submit');
  const src=fs.readFileSync(p.join(built,'lib/send.cjs'),'utf8');
  assert(!/process\.env|proxy|http:\/\//i.test(src.replace(/\/\/.*$/gm,'')),'no env, proxy or plain http in the sender');
});
await t('withdraw: needs the receipt, previews, confirms by id, calls the fixed endpoint, records once',async()=>{
  const f=fake();
  await rejects(send.withdraw(proj,crypto.randomUUID(),{fetchImpl:f}),/No receipt/);await rejects(send.withdraw(proj,'nope',{fetchImpl:f}),/submission id/);
  const pre=await send.withdraw(proj,id,{fetchImpl:f});assert.equal(pre.action,'withdraw-preview');assert.equal(pre.network,'none');assert.equal(pre.confirm,id.slice(0,8));assert.equal(f.calls.length,0);
  await rejects(send.withdraw(proj,id,{confirm:'wrong',fetchImpl:f}),/does not match/);assert.equal(f.calls.length,0);
  const r=await send.withdraw(proj,id,{confirm:id.slice(0,8),fetchImpl:f});assert.equal(r.action,'withdraw-done');
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'https://marizverso.com/api/kr/withdraw');assert.equal(f.calls[0].init.redirect,'manual');assert.deepEqual(JSON.parse(f.calls[0].init.body),{submission_id:id});
  assert(JSON.parse(fs.readFileSync(p.join(box,'receipts',id+'.json'),'utf8')).withdrawn_at);
  await rejects(send.withdraw(proj,id,{confirm:id.slice(0,8),fetchImpl:f}),/already requested/);assert.equal(f.calls.length,1);
  // failure leaves the receipt unchanged
  const other=crypto.randomUUID();fs.writeFileSync(p.join(box,'receipts',other+'.json'),JSON.stringify({submission_id:other,sent_at:'x'}));
  const g=fake({refuseWithdraw:true});await rejects(send.withdraw(proj,other,{confirm:other.slice(0,8),fetchImpl:g}),/429, rate_limited/);assert(!JSON.parse(fs.readFileSync(p.join(box,'receipts',other+'.json'),'utf8')).withdrawn_at);
  disable();await rejects(send.withdraw(proj,other,{fetchImpl:g}),/disabled/);enable();
});
await t('CLI: usage errors and disabled withdraw never reach the network',async()=>{
  for(const a of [['report','send'],['report','send',rel,'extra','--project',proj],['report','send',rel,'--bogus'],['report','withdraw'],['report','withdraw','nope','--project',proj]])assert.equal(run(a).status,1,a.join(' '));
  const h=JSON.parse(run(['help']).stdout);assert(h.commands.some(c=>c.startsWith('report send'))&&h.commands.some(c=>c.startsWith('report withdraw')));
  const pend=crypto.randomUUID();fs.writeFileSync(p.join(box,'receipts',pend+'.json'),JSON.stringify({submission_id:pend,sent_at:'x'}));
  const w=run(['report','withdraw',pend,'--project',proj]);assert.equal(w.status,0,w.stderr);assert.equal(JSON.parse(w.stdout).action,'withdraw-preview');
  const kept=fs.readFileSync(p.join(box,'receipts',id+'.json'),'utf8');assert.equal(run(['report','withdraw',id,'--project',proj,'--confirm',id.slice(0,8)]).status,1,'already withdrawn');assert.equal(fs.readFileSync(p.join(box,'receipts',id+'.json'),'utf8'),kept);
});
await t('the Atena procedure is distributed: preview, explicit yes, never at plan close',async()=>{
  const x=fs.readFileSync(p.join(built,'payload/INTERACTION.md'),'utf8');
  for(const s of ['report send','--confirm','explicit yes','never when a plan closes'])assert(x.includes(s),s);
});
fs.rmSync(tmp,{recursive:true,force:true});
console.log(JSON.stringify({status:'pass',checks},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
