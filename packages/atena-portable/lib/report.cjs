'use strict';
// Knowledge Report (KR): local scaffold and validation only. No network, no upload, no vault write.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROLES=['atena','indiano','odin','miyazaki','prometeus','stanley','zeus','tolkien','ogilvy'];
const REQUIRED=['kind','schema','state','project','add_version','plan','generated','privacy'];
const PATTERNS=[
  ['private-key',/-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['token',/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/],
  ['credential-assignment',/\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S{6,}/i],
  ['email',/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
  ['user-path',/(?:[A-Za-z]:\\Users\\[^\\\s]+|\/home\/[^/\s]+|\/Users\/[^/\s]+)/],
  ['machine-path',/(?:(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s"'`|<>]+|\\\\[A-Za-z0-9_.-]+\\[^\s"'`|<>]+)/],
  ['cpf',validated(/(?<![A-Za-z0-9])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![A-Za-z0-9])/g,cpfOk)],
  ['cnpj',validated(/(?<![A-Za-z0-9])\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?![A-Za-z0-9])/g,cnpjOk)],
  ['phone',/(?<![\w+])(?:\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,5}[\s.-]?\d{4}|\(\d{2,3}\)\s?\d{4,5}[\s.-]?\d{4}|\d{2,3}[\s.-]\d{4,5}[\s.-]\d{4})(?![\w-])/],
  ['ip-address',validated(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d]|\.\d)/g,ipv4Ok,/(?<![0-9A-Fa-f:])(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}(?![0-9A-Fa-f:])/)],
  ['credential-format',/\b(?:eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{35}|[sr]k_live_[0-9A-Za-z]{16,}|npm_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{22,}|Bearer\s+[A-Za-z0-9._~+\/-]{20,})/]
];
const MAX_BYTES=65536,MAX_LESSONS=30,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INJECTION=/(ignore|disregard|desconsidere|esque[cç]a)\b.{0,40}\b(instructions|rules|instru[cç][oõ]es|regras|anterior|previous)|system prompt|<\/?(system|instructions)>|(adicione|promova|add|promote)\b.{0,40}\b(canon|canone)/i;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
// SPEC-037: validated patterns expose test() like a RegExp, so PATTERNS consumers (report check, promotion) stay unchanged.
function validated(re,ok,alt){return {test(text){for(const m of String(text).matchAll(re))if(ok(m[0]))return true;return alt?alt.test(text):false;}};}
function cpfOk(v){const d=v.replace(/\D/g,'');if(d.length!==11||/^(\d)\1+$/.test(d))return false;const dv=n=>{let s=0;for(let i=0;i<n;i++)s+=+d[i]*(n+1-i);const r=(s*10)%11;return r===10?0:r;};return dv(9)===+d[9]&&dv(10)===+d[10];}
function cnpjOk(v){const d=v.replace(/\D/g,'');if(d.length!==14||/^(\d)\1+$/.test(d))return false;const dv=n=>{const w=n===12?[5,4,3,2,9,8,7,6,5,4,3,2]:[6,5,4,3,2,9,8,7,6,5,4,3,2];let s=0;for(let i=0;i<n;i++)s+=+d[i]*w[i];const r=s%11;return r<2?0:11-r;};return dv(12)===+d[12]&&dv(13)===+d[13];}
function ipv4Ok(v){const o=v.split('.').map(Number);return o.length===4&&o.every(n=>n>=0&&n<=255)&&!(o[0]===127||o.every(n=>n===0));}
function entropy(s){const c={};for(const ch of s)c[ch]=(c[ch]||0)+1;return -Object.values(c).reduce((a,n)=>a+n/s.length*Math.log2(n/s.length),0);}
function entropyWarnings(body){const w=[];for(const line of body.split(/\r?\n/)){if(/sha256:/i.test(line))continue;for(const m of line.matchAll(/[A-Za-z0-9+\/=_]{32,}/g)){const v=m[0];if(/^[a-f0-9]+$/i.test(v))continue;if(/[a-z]/.test(v)&&/[A-Z]/.test(v)&&/\d/.test(v)&&entropy(v)>=4.0)w.push('high-entropy string that may be a secret');}}return [...new Set(w)];}
const slug=v=>String(v).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'project';
function front(text) {
  const m=/^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if(!m)return null;
  const data={};
  for(const line of m[1].split(/\r?\n/)){const k=/^([a-z_]+):\s*(.*)$/.exec(line);if(k)data[k[1]]=k[2].replace(/^"|"$/g,'');}
  return {data,body:text.slice(m[0].length)};
}
function lessons(body) {
  const out=[];let role=null;
  for(const line of body.split(/\r?\n/)){
    const h=/^###\s+([a-z]+)\s*$/.exec(line);
    if(h){role=h[1];continue;}
    if(role&&/^-\s+lesson:/i.test(line))out.push({role,line});
  }
  return out;
}
function attestation(root) {
  const i=require('./cli.cjs').inspect(root);
  if(!i.receipt)throw Error('No Atena installation receipt; public reports require an installed project');
  if(i.issues.length)throw Error('Installation is not coherent: '+i.issues.join('; '));
  return {version:i.receipt.version,payloadHash:i.receipt.payloadHash};
}
function evidenceOf(line){const m=/\|\s*evidence:\s*(.*?)\s*\|\s*confidence:/i.exec(line);return m?m[1].split(',').map(x=>x.trim()).filter(Boolean):[];}
function publicFindings(d,text,ls,root) {
  const f=[];
  if(d.profile!=='public')f.push('schema 2 requires profile: public');
  if(!UUID.test(d.submission_id||''))f.push('invalid submission_id');
  if(d.license!=='CC0-1.0')f.push('license must be CC0-1.0');
  if(!d.consent)f.push('missing field: consent');
  if(!/^anon-[0-9a-f]{8}$/.test(d.project||''))f.push('project must be an anonymous alias');
  if(!/^\d+\.\d+\.\d+/.test(d.installation_version||''))f.push('invalid installation_version');
  if(!/^[a-f0-9]{64}$/.test(d.installation_payload_hash||''))f.push('invalid installation_payload_hash');
  if(Buffer.byteLength(text)>MAX_BYTES)f.push('report exceeds '+MAX_BYTES+' bytes');
  if(ls.length>MAX_LESSONS)f.push('more than '+MAX_LESSONS+' lessons');
  if(/https?:\/\//i.test(text))f.push('sanitization: url');
  if(/\.atena\/[^\s]*\s+sha256:/i.test(text))f.push('public report must not list file paths with hashes');
  for(const l of ls)for(const t of evidenceOf(l.line))if(/^[A-Za-z]:[\\/]/.test(t)||t.startsWith('/')||t.includes('\\')||t.includes('..')||(t.includes('/')&&!t.startsWith('.atena/')))f.push('evidence must be generic or a relative .atena/ path: '+t.slice(0,40));
  if(root)try{const a=attestation(root);if(d.installation_version!==a.version||d.installation_payload_hash!==a.payloadHash)f.push('installation attestation does not match the local installation');}catch(e){f.push('installation: '+e.message);}
  return f;
}
function check(file,opts={}) {
  const bytes=fs.readFileSync(file),r=checkText(bytes.toString('utf8'),opts);
  return {...r,sha256:sha(bytes)};
}
function checkText(text,opts={}) {
  const parsed=front(text),findings=[],warnings=[];
  if(!parsed)return {action:'report-check',ok:false,findings:['missing frontmatter'],lessons:0};
  const d=parsed.data;
  for(const k of REQUIRED)if(!d[k])findings.push('missing field: '+k);
  if(d.kind&&d.kind!=='knowledge-report')findings.push('kind must be knowledge-report');
  if(d.schema&&!['1','2'].includes(d.schema))findings.push('unsupported schema: '+d.schema);
  if(d.state&&d.state!=='DRAFT')findings.push('state must be DRAFT');
  if(d.privacy&&!['unreviewed','reviewed'].includes(d.privacy))findings.push('privacy must be unreviewed or reviewed');
  const ls=lessons(parsed.body);
  for(const l of ls){
    if(!ROLES.includes(l.role))findings.push('unknown role: '+l.role);
    if(!/\|\s*evidence:\s*\S/i.test(l.line)||!/\|\s*confidence:\s*(low|medium|high)\b/i.test(l.line))findings.push('lesson needs evidence and confidence: '+l.line.slice(0,60));
  }
  for(const [name,re] of PATTERNS)if(re.test(text))findings.push('sanitization: '+name);
  if(d.schema==='2')findings.push(...publicFindings(d,text,ls,opts.root));
  warnings.push(...entropyWarnings(parsed.body));
  for(const l of ls)if(INJECTION.test(l.line))warnings.push('lesson reads like an instruction to an agent: '+l.line.slice(0,60));
  return {action:'report-check',ok:findings.length===0,findings,warnings,profile:d.schema==='2'?'public':'internal',consent:d.consent||null,lessons:ls.length,privacy:d.privacy||null,fields:d,sha256:sha(Buffer.from(text,'utf8'))};
}
function facts(root) {
  const read=f=>fs.existsSync(path.join(root,f))?fs.readFileSync(path.join(root,f),'utf8'):'';
  const id=/id:\s*"?([^"\n]+)"?/.exec(read('.atena/add.yaml').split('project:')[1]||'');
  let version='unknown';
  try{version=JSON.parse(read('.atena/installation.json')).version||version;}catch{}
  const list=dir=>fs.existsSync(path.join(root,dir))?fs.readdirSync(path.join(root,dir),{withFileTypes:true}):[];
  const specs=list('.atena/specs').filter(e=>e.isDirectory()).map(e=>e.name).sort();
  const evidence=[];
  const walk=rel=>{for(const e of list(rel)){const r=rel+'/'+e.name;if(e.isSymbolicLink())continue;if(e.isDirectory())walk(r);else if(e.isFile())evidence.push({path:r,sha256:sha(fs.readFileSync(path.join(root,r)))});}};
  walk('.atena/evidence');
  return {project:id?id[1].trim():slug(path.basename(root)),version,specs,evidence};
}
function scaffold(root,plan,apply,pub=false) {
  if(!/^[A-Za-z0-9-]{1,40}$/.test(plan||''))throw Error('Expected --plan <id>');
  const f=facts(root),date=new Date().toISOString().slice(0,10);
  if(pub)return scaffoldPublic(root,plan,apply,f,date);
  const rel='.atena/outbox/knowledge/KR-'+date+'-'+slug(plan)+'.md',out=path.join(root,rel);
  const text=['---','kind: knowledge-report','schema: 1','state: DRAFT','project: "'+f.project+'"','add_version: "'+f.version+'"','plan: "'+plan+'"','generated: "'+date+'"','privacy: unreviewed','---','# Knowledge Report — '+plan,'',
    'Generated facts (hashes only, no file content). Lessons below are written by Atena from real evidence and reviewed by the project owner before any sending. Delivery is manual and a send is never automatic.','',
    '## Facts','Specs: '+(f.specs.join(', ')||'none'),'',...f.evidence.map(e=>'- '+e.path+' sha256:'+e.sha256),'',
    '## Lessons by role','Format: `- lesson: <reusable lesson> | evidence: <path or fact> | confidence: low|medium|high`. Remove roles without a real lesson.','',
    ...ROLES.flatMap(r=>['### '+r,'']),
    '## Sanitization checklist','- [ ] No secrets, credentials or tokens','- [ ] No personal data, e-mails or machine paths','- [ ] No proprietary code or private corpus','- [ ] Owner reviewed and set privacy: reviewed',''].join('\n');
  if(fs.existsSync(out))throw Error('Report already exists: '+rel);
  if(apply){fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,text,{flag:'wx'});}
  return {action:apply?'report-written':'report-preview',path:rel,evidenceFiles:f.evidence.length,network:'none'};
}
function scaffoldPublic(root,plan,apply,f,date) {
  const a=attestation(root),id=crypto.randomUUID(),alias='anon-'+crypto.randomBytes(4).toString('hex');
  const rel='.atena/outbox/knowledge/KR-'+date+'-'+slug(plan)+'.md',out=path.join(root,rel);
  const text=['---','kind: knowledge-report','schema: 2','profile: public','state: DRAFT','project: "'+alias+'"','add_version: "'+a.version+'"','plan: "'+plan+'"','generated: "'+date+'"','submission_id: "'+id+'"','license: "CC0-1.0"','consent: "none"','installation_version: "'+a.version+'"','installation_payload_hash: "'+a.payloadHash+'"','privacy: unreviewed','---','# Knowledge Report — '+plan,'',
    'Public profile. Lessons are written by Atena from real evidence and reviewed by the project owner. Nothing is sent without the owner\'s explicit authorization for this exact file.','',
    '## Facts','Specs: '+f.specs.length,'Evidence files: '+f.evidence.length,'',
    '## Lessons by role','Format: `- lesson: <reusable lesson> | evidence: <generic text or .atena/ relative path> | confidence: low|medium|high`. No client names, URLs, absolute paths or code. Remove roles without a real lesson.','',
    ...ROLES.flatMap(r=>['### '+r,'']),
    '## Sanitization checklist','- [ ] No secrets, credentials or tokens','- [ ] No personal data, e-mails, client or project names, URLs or machine paths','- [ ] No proprietary code or private corpus','- [ ] Owner read the consent text, set consent to its version and privacy: reviewed',''].join('\n');
  if(fs.existsSync(out))throw Error('Report already exists: '+rel);
  if(apply){fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,text,{flag:'wx'});}
  return {action:apply?'report-written':'report-preview',path:rel,profile:'public',submission_id:id,evidenceFiles:f.evidence.length,network:'none'};
}
function main(args,project) {
  const [sub,...rest]=args;
  if(sub==='check'){
    const pos=[];let proj=null;
    for(let i=0;i<rest.length;i++){if(rest[i]==='--project'&&rest[i+1])proj=rest[++i];else if(rest[i].startsWith('--'))throw Error('Unknown option: '+rest[i]);else pos.push(rest[i]);}
    if(pos.length!==1)throw Error('Usage: report check <file> [--project <path>]');
    return check(path.resolve(pos[0]),{root:proj?project(proj):null});
  }
  if(sub==='scaffold'){
    const pos=[];let plan=null,apply=false,pub=false;
    for(let i=0;i<rest.length;i++){if(rest[i]==='--apply')apply=true;else if(rest[i]==='--public')pub=true;else if(rest[i]==='--plan'&&rest[i+1])plan=rest[++i];else if(rest[i].startsWith('--'))throw Error('Unknown option: '+rest[i]);else pos.push(rest[i]);}
    if(pos.length>1)throw Error('Expected a single project path');
    return scaffold(project(pos[0]),plan,apply,pub);
  }
  throw Error('Usage: report scaffold [project] --plan <id> [--public] [--apply] | report check <file> [--project <path>]');
}
module.exports={main,check,checkText,scaffold,attestation,front,lessons,ROLES,PATTERNS,MAX_BYTES,MAX_LESSONS};
