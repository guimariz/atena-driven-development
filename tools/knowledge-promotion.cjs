'use strict';
// Maintainer tool (SPEC-034, ties to SPEC-031): the deterministic gate between public submissions in the inbox and a
// curated note. Judgment (is this lesson generic and useful?) stays with Odin and the owner; this tool only enforces
// what can be checked: sources exist and were not withdrawn, the rule of >=2 distinct submissions (or an explicit
// high-severity single source), sanitization of the proposed text, and recording that a submission was merged (after
// which withdrawal no longer applies). It never writes a curated note, canon or an index.
const fs=require('node:fs'),p=require('node:path');
const report=require('../packages/atena-portable/lib/report.cjs');
const {readLedger,LEDGER}=require('./ingest-knowledge-report.cjs');
const root=p.resolve(__dirname,'..');
const today=()=>new Date().toISOString().slice(0,10);

function inventory({base=root,role=null}={}) {
  const ledger=readLedger(base),out=[];
  for(const [id,e] of Object.entries(ledger.submissions)){
    if(!['inbox','merged'].includes(e.status))continue;
    for(const [r,lessons] of Object.entries(e.lessons??{}))if(!role||r===role)for(const l of lessons)out.push({submission:id.slice(0,8),submission_id:id,status:e.status,role:r,lesson:l});
  }
  return {action:'inventory',count:out.length,lessons:out.sort((a,b)=>a.role.localeCompare(b.role)||a.submission.localeCompare(b.submission))};
}
function parse(text) {
  const blocks=[];let cur=null;
  for(const line of text.split(/\r?\n/)){
    const h=/^###\s+(P-\d+)\b/.exec(line);
    if(h){cur={id:h[1],fields:{}};blocks.push(cur);continue}
    const f=cur&&/^-\s+([a-z_]+):\s*(.*)$/.exec(line);
    if(f&&!(f[1] in cur.fields))cur.fields[f[1]]=f[2].trim();
  }
  return blocks;
}
function resolve(ledger,ref) {
  const hits=Object.keys(ledger.submissions).filter(id=>/^[0-9a-f-]{8,36}$/.test(ref)&&id.startsWith(ref));
  return hits.length===1?hits[0]:null;
}
function check(file,{base=root}={}) {
  const ledger=readLedger(base),blocks=parse(fs.readFileSync(p.resolve(file),'utf8')),results=[];
  if(!blocks.length)return {action:'promotion-check',ok:false,proposals:[],findings:['no proposals found (### P-001 blocks)']};
  const seen=new Set();
  for(const b of blocks){
    const f=b.fields,findings=[],ids=[];
    if(seen.has(b.id))findings.push('duplicate proposal id');seen.add(b.id);
    if(!report.ROLES.includes(f.role))findings.push('unknown or missing role');
    if(!f.lesson)findings.push('missing lesson text');
    if(!f.note||!/^knowledge\/(?:agents\/[a-z]+|shared)\/curated\/[A-Za-z0-9._-]+\.md$/.test(f.note))findings.push('note must be a path under knowledge/.../curated/');
    if(f.severity&&!['normal','high'].includes(f.severity))findings.push('severity must be normal or high');
    for(const [name,re] of report.PATTERNS)if(f.lesson&&re.test(f.lesson))findings.push('sanitization: '+name);
    if(f.lesson&&/https?:\/\//i.test(f.lesson))findings.push('sanitization: url');
    for(const ref of (f.sources||'').split(',').map(s=>s.trim()).filter(Boolean)){
      const id=resolve(ledger,ref);
      if(!id){findings.push('source not found or ambiguous: '+ref);continue}
      const e=ledger.submissions[id];
      if(e.status==='withdrawn'){findings.push('source withdrawn: '+ref);continue}
      if(!(e.lessons?.[f.role]?.length))findings.push('source has no lesson for role '+f.role+': '+ref);
      if(!ids.includes(id))ids.push(id);
    }
    const high=f.severity==='high';
    if(ids.length<2&&!high)findings.push('needs >=2 distinct submissions (or severity: high, marked and reviewed)');
    if(ids.length<1)findings.push('no valid source');
    results.push({id:b.id,ok:findings.length===0,findings,distinct_submissions:ids.length,single_source_high:high&&ids.length===1,sources:ids,note:f.note??null});
  }
  return {action:'promotion-check',ok:results.every(r=>r.ok),proposals:results};
}
// Records that sources were merged (so withdrawal stops applying). Preview unless apply.
function record(file,{apply=false,base=root,now=today}={}) {
  const c=check(file,{base});
  if(!c.ok)throw Error('Proposal refused: '+c.proposals.flatMap(r=>r.findings.map(x=>r.id+': '+x)).concat(c.findings??[]).join('; '));
  const ledger=readLedger(base),changes=[];
  for(const r of c.proposals)for(const id of r.sources){
    const e=ledger.submissions[id],notes=new Set(e.merged_into??[]);notes.add(r.note);
    changes.push({submission_id:id,from:e.status,to:'merged',note:r.note});
    if(apply){e.status='merged';e.merged=e.merged??now();e.merged_into=[...notes].sort();}
  }
  if(apply){const f=p.join(base,LEDGER),tmp=f+'.tmp';fs.writeFileSync(tmp,JSON.stringify(ledger,null,2)+'\n');fs.renameSync(tmp,f);}
  return {action:apply?'recorded':'record-preview',changes,note:'No curated note was written; curation by Odin is a separate explicit step.'};
}
if(require.main===module) {
  try{
    const [cmd,...rest]=process.argv.slice(2),apply=rest.includes('--apply'),args=rest.filter(x=>x!=='--apply');
    if(cmd==='inventory'){const i=args.indexOf('--role');console.log(JSON.stringify(inventory({role:i>=0?args[i+1]:null}),null,2));}
    else if(cmd==='check'&&args.length===1)console.log(JSON.stringify(check(args[0]),null,2));
    else if(cmd==='record'&&args.length===1)console.log(JSON.stringify(record(args[0],{apply}),null,2));
    else throw Error('Usage: node tools/knowledge-promotion.cjs inventory [--role <role>] | check <proposal.md> | record <proposal.md> [--apply]');
  }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={inventory,check,record,parse};
