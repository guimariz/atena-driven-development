'use strict';
// Knowledge Report (KR): local scaffold and validation only. No network, no upload, no vault write.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROLES=['atena','indiano','odin','miyazaki','prometeus','stanley','zeus','tolkien'];
const REQUIRED=['kind','schema','state','project','add_version','plan','generated','privacy'];
const PATTERNS=[
  ['private-key',/-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['token',/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/],
  ['credential-assignment',/\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S{6,}/i],
  ['email',/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
  ['user-path',/(?:[A-Za-z]:\\Users\\[^\\\s]+|\/home\/[^/\s]+|\/Users\/[^/\s]+)/]
];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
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
function check(file) {
  const text=fs.readFileSync(file,'utf8'),parsed=front(text),findings=[];
  if(!parsed)return {action:'report-check',ok:false,findings:['missing frontmatter'],lessons:0};
  const d=parsed.data;
  for(const k of REQUIRED)if(!d[k])findings.push('missing field: '+k);
  if(d.kind&&d.kind!=='knowledge-report')findings.push('kind must be knowledge-report');
  if(d.schema&&d.schema!=='1')findings.push('unsupported schema: '+d.schema);
  if(d.state&&d.state!=='DRAFT')findings.push('state must be DRAFT');
  if(d.privacy&&!['unreviewed','reviewed'].includes(d.privacy))findings.push('privacy must be unreviewed or reviewed');
  const ls=lessons(parsed.body);
  for(const l of ls){
    if(!ROLES.includes(l.role))findings.push('unknown role: '+l.role);
    if(!/\|\s*evidence:\s*\S/i.test(l.line)||!/\|\s*confidence:\s*(low|medium|high)\b/i.test(l.line))findings.push('lesson needs evidence and confidence: '+l.line.slice(0,60));
  }
  for(const [name,re] of PATTERNS)if(re.test(text))findings.push('sanitization: '+name);
  return {action:'report-check',ok:findings.length===0,findings,lessons:ls.length,privacy:d.privacy||null,sha256:sha(fs.readFileSync(file))};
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
function scaffold(root,plan,apply) {
  if(!/^[A-Za-z0-9-]{1,40}$/.test(plan||''))throw Error('Expected --plan <id>');
  const f=facts(root),date=new Date().toISOString().slice(0,10);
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
function main(args,project) {
  const [sub,...rest]=args;
  if(sub==='check'){if(rest.length!==1)throw Error('Usage: report check <file>');return check(path.resolve(rest[0]));}
  if(sub==='scaffold'){
    const pos=[];let plan=null,apply=false;
    for(let i=0;i<rest.length;i++){if(rest[i]==='--apply')apply=true;else if(rest[i]==='--plan'&&rest[i+1])plan=rest[++i];else if(rest[i].startsWith('--'))throw Error('Unknown option: '+rest[i]);else pos.push(rest[i]);}
    if(pos.length>1)throw Error('Expected a single project path');
    return scaffold(project(pos[0]),plan,apply);
  }
  throw Error('Usage: report scaffold [project] --plan <id> [--apply] | report check <file>');
}
module.exports={main,check,scaffold,front,lessons,ROLES,PATTERNS};
