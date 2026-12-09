'use strict';
// Maintainer tool: places a reviewed Knowledge Report in vault inboxes. Local only; preview unless --apply.
// Never writes curated notes, canon or indexes; curation by Odin remains an explicit step.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto');
const report=require('../packages/atena-portable/lib/report.cjs');
const root=p.resolve(__dirname,'..');
function ingest(file,{apply=false,base=root}={}) {
  const src=p.resolve(file),bytes=fs.readFileSync(src),sha=crypto.createHash('sha256').update(bytes).digest('hex');
  const c=report.check(src);
  if(!c.ok)throw Error('Report refused: '+c.findings.join('; '));
  if(c.privacy!=='reviewed')throw Error('Report refused: privacy must be reviewed by the owner');
  const name=sha.slice(0,8)+'-'+p.basename(src);
  const parsed=report.front(bytes.toString('utf8'));
  const byRole={};for(const l of report.lessons(parsed.body))(byRole[l.role]??=[]).push(l.line);
  const writes=[{path:p.join(base,'knowledge/shared/inbox',name),data:bytes}];
  for(const [role,lines] of Object.entries(byRole))writes.push({path:p.join(base,'knowledge/agents',role,'inbox',name.replace(/\.md$/,'')+'.pointer.md'),data:Buffer.from('# Pointer — Knowledge Report '+name+'\n\nDRAFT. Source: [shared inbox](../../../shared/inbox/'+name+') sha256:'+sha+'\n\n'+lines.join('\n')+'\n')});
  const state=writes.map(w=>({path:p.relative(base,w.path).split(p.sep).join('/'),action:!fs.existsSync(w.path)?'create':fs.readFileSync(w.path).equals(w.data)?'unchanged':'conflict'}));
  if(state.some(s=>s.action==='conflict'))throw Error('Conflict with existing inbox file; nothing written');
  if(apply)for(const [i,w] of writes.entries())if(state[i].action==='create'){fs.mkdirSync(p.dirname(w.path),{recursive:true});fs.writeFileSync(w.path,w.data,{flag:'wx'});}
  return {action:apply?'ingested':'preview',sha256:sha,writes:state,curation:'pending explicit Odin request'};
}
if(require.main===module) {
  try{const a=process.argv.slice(2),apply=a.includes('--apply'),f=a.filter(x=>x!=='--apply');if(f.length!==1)throw Error('Usage: node tools/ingest-knowledge-report.cjs <report.md> [--apply]');console.log(JSON.stringify(ingest(f[0],{apply}),null,2));}
  catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={ingest};
