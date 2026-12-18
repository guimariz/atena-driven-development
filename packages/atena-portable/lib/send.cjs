'use strict';
// Knowledge Report send/withdraw (SPEC-034). The only code in this package that opens a network connection, and only here.
// Rules: opt-in per project (knowledge_report.send in .atena/add.yaml, off by default); the file must be a reviewed, consented
// public report inside .atena/outbox/knowledge/; the owner authorizes THIS exact file (--confirm <hash prefix> shown in the
// preview); fixed HTTPS host, no redirects, no proxy option, no credentials, a timeout and no retry loop.
// The library accepts an injected fetch for tests; the CLI never does.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const report=require('./report.cjs');
const ORIGIN='https://marizverso.com';
const URLS=Object.freeze({challenge:ORIGIN+'/api/kr/challenge',submit:ORIGIN+'/api/kr/submit',withdraw:ORIGIN+'/api/kr/withdraw'});
const TIMEOUT_MS=15000,MAX_RESPONSE=65536,MAX_BITS=22,MAX_ITERATIONS=40_000_000;
const OUTBOX='.atena/outbox/knowledge';
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');

function enabled(root) {
  const file=path.join(root,'.atena/add.yaml');
  if(!fs.existsSync(file))return false;
  const block=/^knowledge_report:[ \t]*\r?\n((?:[ \t]+.*(?:\r?\n|$))*)/m.exec(fs.readFileSync(file,'utf8'));
  return !!block&&/^[ \t]+send:[ \t]*["']?true["']?[ \t]*(?:#.*)?$/m.test(block[1]);
}
function requireEnabled(root) {
  if(!enabled(root))throw Error('Sending is disabled for this project. Set knowledge_report.send: true in .atena/add.yaml to allow it (default: off).');
}
function outboxFile(root,file) {
  if(!file)throw Error('Expected a report file');
  const full=path.resolve(root,file),box=path.join(root,OUTBOX);
  if(!fs.existsSync(box)||!fs.existsSync(full)||fs.lstatSync(full).isSymbolicLink()||!fs.statSync(full).isFile())throw Error('Report must be a regular file');
  const rel=path.relative(fs.realpathSync(box),fs.realpathSync(full));
  if(rel.startsWith('..')||path.isAbsolute(rel)||rel.includes(path.sep)||!/^KR-[A-Za-z0-9-]+\.md$/.test(rel))throw Error('Only a KR-*.md file directly inside '+OUTBOX+' can be sent');
  return {full,rel};
}
const receiptFile=(root,id)=>path.join(root,OUTBOX,'receipts',id+'.json');
function prepare(root,file) {
  const {full,rel}=outboxFile(root,file),bytes=fs.readFileSync(full);
  const check=report.check(full,{root});
  if(check.profile!=='public')throw Error('Only a public-profile report (schema 2) can be sent; create it with report scaffold --public');
  if(!check.ok)throw Error('Report did not pass check: '+check.findings.join('; '));
  const d=check.fields;
  if(d.privacy!=='reviewed')throw Error('Report is not reviewed: the owner must read it and set privacy: reviewed');
  if(!d.consent||d.consent==='none'||!/^[0-9]+(?:-[a-z0-9]+)*$/.test(d.consent))throw Error('Report has no consent: the owner must read the consent text and set consent to its version');
  if(fs.existsSync(receiptFile(root,d.submission_id)))throw Error('This report was already sent (receipt exists for '+d.submission_id+')');
  return {full,rel,bytes,hash:sha(bytes),fields:d,check};
}
function solve(challenge,bits) {
  for(let n=0;n<MAX_ITERATIONS;n++){
    const h=sha(Buffer.from(challenge+':'+n));let zeros=0;
    for(const ch of h){const v=parseInt(ch,16);if(v===0){zeros+=4;continue}zeros+=Math.clz32(v)-28;break}
    if(zeros>=bits)return n;
  }
  throw Error('Proof of work not solved within the limit');
}
async function call(fetchImpl,url,init) {
  if(!Object.values(URLS).includes(url)||!url.startsWith('https://marizverso.com/'))throw Error('Refused destination');
  let res;
  try{res=await fetchImpl(url,{...init,redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(TIMEOUT_MS)});}
  catch(e){throw Error('Network failure ('+(e&&e.name==='TimeoutError'?'timeout':'unreachable')+'): nothing was sent; the report stays in '+OUTBOX+'. No retry was made.');}
  if(res.status>=300&&res.status<400||res.type==='opaqueredirect')throw Error('Redirect refused: the destination must answer directly');
  const raw=Buffer.from(await res.arrayBuffer());
  if(raw.byteLength>MAX_RESPONSE)throw Error('Response too large; refused');
  let body;try{body=JSON.parse(raw.toString('utf8'));}catch{body=null;}
  return {status:res.status,body};
}
const refusal=(r)=>Error('The site refused the request ('+r.status+(r.body&&r.body.code?', '+r.body.code:'')+')'+(r.body&&Array.isArray(r.body.findings)?': '+r.body.findings.join('; '):'')+'. Nothing was stored; the report stays in '+OUTBOX+'.');

async function send(root,file,{confirm,fetchImpl=globalThis.fetch}={}) {
  requireEnabled(root);
  const p=prepare(root,file),token=p.hash.slice(0,12);
  const base={file:path.relative(root,p.full).split(path.sep).join('/'),destination:URLS.submit,bytes:p.bytes.byteLength,sha256:p.hash,confirm:token,submission_id:p.fields.submission_id,warnings:p.check.warnings};
  if(!confirm)return {action:'send-preview',network:'none',...base,content:p.bytes.toString('utf8'),next:'Show the whole content to the owner. Only after an explicit yes for this file, run: report send '+base.file+' --confirm '+token};
  if(confirm!==token)throw Error('Confirmation does not match this exact file (it may have changed since the preview). Run the preview again.');
  if(typeof fetchImpl!=='function')throw Error('No fetch available in this Node');
  const c=await call(fetchImpl,URLS.challenge,{method:'GET'});
  if(c.status!==200||!c.body||c.body.ok!==true)throw refusal(c);
  if(typeof c.body.challenge!=='string'||!/^[A-Za-z0-9_-]{16,32}$/.test(c.body.challenge)||!Number.isInteger(c.body.bits)||c.body.bits<1||c.body.bits>MAX_BITS)throw Error('Unexpected challenge from the site; refused');
  const n=solve(c.body.challenge,c.body.bits);
  // The file is read again and must still be what the owner authorized.
  if(sha(fs.readFileSync(p.full))!==p.hash)throw Error('The file changed after the preview; run the preview again.');
  const r=await call(fetchImpl,URLS.submit,{method:'POST',headers:{'content-type':'text/markdown','x-kr-pow':c.body.challenge+':'+n},body:p.bytes});
  if(r.status!==201||!r.body||r.body.ok!==true||r.body.submission_id!==p.fields.submission_id)throw refusal(r);
  const receipt={submission_id:p.fields.submission_id,sent_at:new Date().toISOString(),sha256:p.hash,host:'marizverso.com',retention_days:r.body.retention_days??null,plan:p.fields.plan};
  fs.mkdirSync(path.dirname(receiptFile(root,receipt.submission_id)),{recursive:true});
  fs.writeFileSync(receiptFile(root,receipt.submission_id),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
  return {action:'send-done',network:'marizverso.com',submission_id:receipt.submission_id,retention_days:receipt.retention_days,receipt:path.relative(root,receiptFile(root,receipt.submission_id)).split(path.sep).join('/'),withdraw:'report withdraw '+receipt.submission_id};
}
async function withdraw(root,id,{confirm,fetchImpl=globalThis.fetch}={}) {
  requireEnabled(root);
  if(!ID.test(id||''))throw Error('Expected a submission id (UUID)');
  const rf=receiptFile(root,id);
  if(!fs.existsSync(rf)||fs.lstatSync(rf).isSymbolicLink())throw Error('No receipt for this submission id on this project; withdrawal needs the receipt');
  const receipt=JSON.parse(fs.readFileSync(rf,'utf8'));
  if(receipt.submission_id!==id)throw Error('Receipt does not match the submission id');
  if(receipt.withdrawn_at)throw Error('Withdrawal was already requested at '+receipt.withdrawn_at);
  const token=id.slice(0,8);
  if(!confirm)return {action:'withdraw-preview',network:'none',destination:URLS.withdraw,submission_id:id,confirm:token,note:'Withdrawal applies while the report is pending or approved; not after it was merged into a generic note.',next:'After the owner says yes, run: report withdraw '+id+' --confirm '+token};
  if(confirm!==token)throw Error('Confirmation does not match this submission id');
  const r=await call(fetchImpl,URLS.withdraw,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({submission_id:id})});
  if(r.status!==200||!r.body||r.body.ok!==true)throw refusal(r);
  receipt.withdrawn_at=new Date().toISOString();
  fs.writeFileSync(rf,JSON.stringify(receipt,null,2)+'\n');
  return {action:'withdraw-done',network:'marizverso.com',submission_id:id};
}
function main(sub,rest,project) {
  const pos=[];let proj=null,confirm=null;
  for(let i=0;i<rest.length;i++){
    if(rest[i]==='--project'&&rest[i+1])proj=rest[++i];
    else if(rest[i]==='--confirm'&&rest[i+1])confirm=rest[++i];
    else if(rest[i].startsWith('--'))throw Error('Unknown option: '+rest[i]);
    else pos.push(rest[i]);
  }
  if(pos.length!==1)throw Error('Usage: report '+(sub==='send'?'send <KR-file>':'withdraw <submission-id>')+' [--project <path>] [--confirm <token>]');
  const root=project(proj);
  return sub==='send'?send(root,pos[0],{confirm}):withdraw(root,pos[0],{confirm});
}
module.exports={main,send,withdraw,enabled,prepare,solve,URLS,OUTBOX};
