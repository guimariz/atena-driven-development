'use strict';
// Disposable area of one plan: .atena/scratch/<PLAN-ID>/. Accepted work is moved out; closing the plan deletes the rest for good.
// Scope is fixed to that plan's own scratch (and, only with --verified, its own recovery copies). Nothing else can be selected.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto');
const guard=require('./cli.cjs');
const SCRATCH='.atena/scratch',RECOVERY='.atena/recovery',RECEIPTS='.atena/evidence/cleanup',MARKER='.plan.json';
const CHUNK=8*1024*1024,OVERLAP=8192,LIST=50;
// Media cannot hold a readable path reference worth reading in full; everything else is searched, whatever its extension.
const MEDIA=/\.(png|jpe?g|webp|gif|bmp|tiff?|avif|exr|psd|kra|tga|ico|mp3|wav|ogg|flac|m4a|mp4|mov|webm|mkv|avi|zip|7z|rar|gz|tgz|pdf|ttf|otf|woff2?)$/i;
const DEPS=new Set(['node_modules','.venv','venv','__pycache__','.godot']);
const SKIP=new Set(['.git',...DEPS]);
const SKIP_ATENA=new Set(['scratch','recovery','quarantine','install-backups','methodology','generated','state']);
const posix=s=>s.split(p.sep).join('/');
const norm=s=>s.replace(/\\+/g,'/').replace(/%20/g,' ').normalize('NFC').toLowerCase();

function planId(id) {
  if(typeof id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)||id.includes('..'))throw Error('Expected --plan <plan id>, letters, digits, dot, dash or underscore');
  guard.safeRel(id);return id;
}
function dirOf(root,base,id) {const rel=base+'/'+id,full=p.join(root,rel);guard.noLinks(full);return {rel,full};}
function hash(file) {
  const h=crypto.createHash('sha256'),fd=fs.openSync(file,'r'),buf=Buffer.alloc(1<<20);
  try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));}finally{fs.closeSync(fd);}
  return h.digest('hex');
}
// Links are listed as entries and never followed, so nothing outside the area can be reached through them.
function entries(area) {
  const files=[],dirs=[];
  (function walk(dir) {
    for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      const full=p.join(dir,e.name),rel=posix(p.relative(area.full,full));
      if(e.isDirectory()){walk(full);dirs.push(full);}
      else {const st=fs.lstatSync(full);files.push({path:rel,full,bytes:e.isFile()?st.size:0,mtimeMs:st.mtimeMs,link:e.isSymbolicLink()});}
    }
  })(area.full);
  return {files,dirs};
}
function list(root,base,id) {const area=dirOf(root,base,id);if(!fs.existsSync(area.full))return {area,files:[],dirs:[]};if(!fs.statSync(area.full).isDirectory())throw Error('Not a directory: '+area.rel);return {area,...entries(area)};}
// Matches the area names in UTF-8 and UTF-16, any case.
const HINT=/s\0?c\0?r\0?a\0?t\0?c\0?h|r\0?e\0?c\0?o\0?v\0?e\0?r\0?y/i;
let BUFFER=null;
// Read in overlapping pieces: large scenes and packs are searched too, without loading them whole.
function pieces(file,visit) {
  const fd=fs.openSync(file,'r');
  try {
    const buf=BUFFER||(BUFFER=Buffer.allocUnsafe(CHUNK+OVERLAP));let at=0,encoding=null;
    for(;;) {
      const n=fs.readSync(fd,buf,0,buf.length,at);if(!n)break;
      if(!encoding)encoding=n>1&&buf[0]===0xff&&buf[1]===0xfe?'utf16le':'utf8';
      // Cheap filter first: normalizing every byte of a large project is what costs time.
      if(HINT.test(buf.latin1Slice(0,n)))visit(norm(buf.toString(encoding,0,n)));
      if(n<buf.length)break;at+=CHUNK;
    }
  } finally {fs.closeSync(fd);}
}
// Which entries does the project still use? Unreadable files are reported and stop the deletion.
// `since` skips project files unchanged since the area was opened: they cannot point to files that did not exist yet.
// Change time and birth time count too, because copies and archives can keep an old modification time. ADD records are always read.
function references(root,areas,since=null) {
  const targets=areas.filter(a=>a.files.length).map(a=>({a,needle:norm(a.area.rel.replace(/^\.atena\//,'')+'/'),bare:norm(a.area.rel.replace(/^\.atena\//,''))}));
  const used=new Map(),unscanned=[];if(!targets.length)return {used,unscanned};
  const mark=(entry,from)=>{if(!used.has(entry))used.set(entry,new Set());used.get(entry).add(from);};
  (function walk(dir,inAtena) {
    let es;try{es=fs.readdirSync(dir,{withFileTypes:true});}catch(e){unscanned.push({path:posix(p.relative(root,dir)),reason:e.code||'unreadable'});return;}
    for(const e of es) {
      const full=p.join(dir,e.name),rel=posix(p.relative(root,full));
      if(e.isDirectory()){if(SKIP.has(e.name)||dir===p.join(root,'.atena')&&SKIP_ATENA.has(e.name)||rel===RECEIPTS)continue;walk(full,inAtena||rel==='.atena');continue;}
      if(!e.isFile()||MEDIA.test(e.name))continue;
      if(since!==null&&!inAtena)try{const st=fs.statSync(full);if(Math.max(st.mtimeMs,st.ctimeMs,st.birthtimeMs)<since)continue;}catch(err){unscanned.push({path:rel,reason:err.code||err.message});continue;}
      try{pieces(full,text=>{for(const t of targets) {
        if(!text.includes(t.bare))continue;
        // A project file outside .atena that names a folder may load everything in it. Prose in ADD records only protects exact files.
        const folder=d=>new RegExp(escape(d)+'(?![\\w./-])|'+escape(d)+'/(?![\\w.-])').test(text);
        const folders=new Map();
        for(const f of t.a.files) {
          const name=norm(f.path);if(text.includes(t.needle+name)){mark(f,rel);continue;}
          if(inAtena)continue;
          const parts=name.split('/');for(let i=0;i<parts.length;i++){const d=t.bare+(i?'/'+parts.slice(0,i).join('/'):'');if(!folders.has(d))folders.set(d,folder(d));if(folders.get(d)){mark(f,rel);break;}}
        }
      }});}catch(err){unscanned.push({path:rel,reason:err.code||err.message});}
    }
  })(root,false);
  return {used,unscanned};
}
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// Dependency folders become one line: the receipt must stay small.
function summarize(files,extra) {
  const out=[],groups=new Map();
  for(const f of files) {
    const parts=f.path.split('/'),i=parts.slice(0,-1).findIndex(x=>DEPS.has(x));
    if(i<0){out.push({path:f.path,bytes:f.bytes,...(f.link?{link:true}:{}),...extra(f)});continue;}
    const key=parts.slice(0,i+1).join('/')+'/';if(!groups.has(key)){groups.set(key,{path:key,files:0,bytes:0});out.push(groups.get(key));}
    const g=groups.get(key);g.files++;g.bytes+=f.bytes;
  }
  return out;
}
const bytes=fs_=>fs_.reduce((n,f)=>n+f.bytes,0);
// Files that appeared in generated/ during the plan: shown to the person, never deleted here.
function outside(root,openedAt) {
  const since=Date.parse(openedAt||'');if(!Number.isFinite(since))return {known:false,reason:'plan area was not created with cleanup open'};
  const base=p.join(root,'.atena/generated'),found=[];
  if(fs.existsSync(base))(function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const full=p.join(dir,e.name),rel=posix(p.relative(root,full));if(e.isDirectory()){if(!SKIP.has(e.name)&&rel!=='.atena/generated/retrieval')walk(full);}else if(e.isFile()&&fs.statSync(full).mtimeMs>=since)found.push(rel);}})(base);
  return {known:true,since:openedAt,count:found.length,files:found.slice(0,LIST)};
}
function open(root,id,apply) {
  const area=dirOf(root,SCRATCH,id),marker=p.join(area.full,MARKER),ignore=p.join(root,SCRATCH,'.gitignore');guard.noLinks(ignore);
  if(fs.existsSync(marker))return {action:'already-open',plan:id,scratch:area.rel};
  const startedEmpty=!fs.existsSync(area.full)||!fs.readdirSync(area.full).length;
  const writes=[...(fs.existsSync(ignore)?[]:[SCRATCH+'/.gitignore']),area.rel+'/'+MARKER];
  if(!apply)return {action:'open-preview',plan:id,scratch:area.rel,writes};
  const release=guard.lock(root);
  try{if(!fs.existsSync(ignore))guard.atomic(ignore,Buffer.from('*\n'));guard.atomic(marker,Buffer.from(JSON.stringify({schema:1,plan:id,openedAt:new Date().toISOString(),startedEmpty},null,2)+'\n'));}finally{release();}
  return {action:'opened',plan:id,scratch:area.rel,writes};
}
function review(root,id,verified) {
  const areas=[list(root,SCRATCH,id)];
  if(verified){guard.safeRel(verified);if(!/^\.atena\/evidence\/./.test(verified))throw Error('--verified must point to a file in .atena/evidence');const f=p.join(root,verified);guard.noLinks(f);if(!fs.existsSync(f)||!fs.statSync(f).isFile())throw Error('Verification evidence not found: '+verified);areas.push(list(root,RECOVERY,id));}
  let marker=null;try{marker=JSON.parse(fs.readFileSync(p.join(areas[0].area.full,MARKER),'utf8'));}catch{}
  const openedAt=marker?.openedAt||null,at=Date.parse(openedAt||''),own=f=>f.path===MARKER;
  // One day of margin for clock differences. Without a trustworthy start (no marker, files older than it, recovery) read everything.
  const since=Number.isFinite(at)&&marker.startedEmpty===true&&!verified?at-864e5:null;
  const {used,unscanned}=references(root,areas,since);
  return {areas:areas.map(a=>({...a,kept:a.files.filter(f=>used.has(f)),remove:a.files.filter(f=>!used.has(f)&&!own(f)),marker:a.files.find(own)})),used,unscanned,openedAt};
}
function close(root,id,options={}) {
  const pendingRecovery=!options.verified&&fs.existsSync(dirOf(root,RECOVERY,id).full);
  const describe=(r,done)=>({plan:id,areas:r.areas.filter(a=>a.files.length).map(a=>({area:a.area.rel,[done?'deleted':'toDelete']:{files:a.remove.length,bytes:bytes(a.remove),items:summarize(a.remove,()=>({})).slice(0,LIST)},kept:a.kept.map(f=>({path:f.path,usedBy:[...r.used.get(f)].slice(0,5)}))})),
    unscanned:r.unscanned,recoveryPending:pendingRecovery?RECOVERY+'/'+id+' (delete with --verified <evidence file> after checking the result)':null,createdOutside:outside(root,r.openedAt)});
  if(![SCRATCH,...(options.verified?[RECOVERY]:[])].some(b=>fs.existsSync(dirOf(root,b,id).full)))return {action:'nothing-to-clean',plan:id,recoveryPending:pendingRecovery};
  if(!options.apply)return {action:'close-preview',permanent:true,...describe(review(root,id,options.verified),false)};
  if(fs.existsSync(p.join(root,'.atena/operation.json')))throw Error('Another project operation is pending');
  const release=guard.lock(root);
  try {
    // Always decide here, under the lock, never from an earlier preview.
    const r=review(root,id,options.verified);
    if(r.unscanned.length)throw Error('Nothing deleted. Could not check references in: '+r.unscanned.map(u=>u.path+' ('+u.reason+')').slice(0,5).join(', '));
    const at=new Date().toISOString(),receipt=RECEIPTS+'/'+id+'-'+at.replace(/[:.]/g,'-')+'.json',file=p.join(root,receipt);
    const record={schema:1,plan:id,at,reason:'not accepted when the plan closed',permanent:true,verified:options.verified||null,
      areas:r.areas.map(a=>({area:a.area.rel.split('/')[1],deleted:summarize(a.remove,f=>f.link?{}:{sha256:hash(f.full)}),kept:a.kept.map(f=>({path:f.path,usedBy:[...r.used.get(f)]}))}))};
    const save=status=>guard.atomic(file,Buffer.from(JSON.stringify({status,...record},null,2)+'\n'));
    const any=r.areas.some(a=>a.remove.length);if(any)save('pending');
    for(const a of r.areas) {
      guard.noLinks(a.area.full);
      for(const f of a.remove) {
        const st=fs.lstatSync(f.full);if(st.isSymbolicLink()!==f.link||!f.link&&(st.size!==f.bytes||st.mtimeMs!==f.mtimeMs))throw Error('File changed while closing; run close again: '+f.path);
        remove(f);
      }
      if(a.marker&&!a.kept.length)fs.unlinkSync(a.marker.full);
      // Only empty folders go: a file created meanwhile keeps its folder.
      for(const d of [...a.dirs,a.area.full])try{fs.rmdirSync(d);}catch(e){if(!['ENOTEMPTY','EEXIST','ENOENT','EPERM'].includes(e.code))throw e;}
    }
    if(any)save('deleted');
    const kept=r.areas.some(a=>a.kept.length)||r.areas.some(a=>fs.existsSync(a.area.full));
    return {action:kept?'closed-with-leftovers':'closed',permanent:true,...describe(r,true),receipt:any?receipt:null,next:kept?'Move files still in use to their final place, update the references and close again. The plan stays "cleanup pending".':null};
  } finally {release();}
}
function remove(f) {
  try{fs.unlinkSync(f.full);}
  catch(e){if(f.link){fs.rmdirSync(f.full);return;}if(e.code!=='EPERM')throw e;fs.chmodSync(f.full,0o666);fs.unlinkSync(f.full);}
}
function pending(root) {
  const areas=[];
  for(const base of [SCRATCH,RECOVERY]) {
    const dir=p.join(root,base);guard.noLinks(dir);if(!fs.existsSync(dir))continue;
    for(const e of fs.readdirSync(dir,{withFileTypes:true}))if(e.isDirectory()) {
      const files=entries({full:p.join(dir,e.name)}).files.filter(f=>f.path!==MARKER);
      areas.push({plan:e.name,area:base+'/'+e.name,files:files.length,bytes:bytes(files)});
    }
  }
  return {action:'cleanup-pending',areas};
}
function main(command,args) {
  let dir='.';const o={};args=[...args];if(args[0]&&!args[0].startsWith('--'))dir=args.shift();
  for(let i=0;i<args.length;i++){const k=args[i];if(['--json','--ascii'].includes(k))continue;if(k==='--apply'&&!o.apply)o.apply=true;else if(['--plan','--verified'].includes(k)&&args[i+1]&&!args[i+1].startsWith('--')&&!o[k.slice(2)])o[k.slice(2)]=args[++i];else throw Error('Unknown or duplicate cleanup option');}
  const root=guard.project(dir);
  if(command==='pending'){if(o.apply||o.plan||o.verified)throw Error('cleanup pending only lists');return pending(root);}
  const id=planId(o.plan);
  if(command==='open'){if(o.verified)throw Error('--verified applies to close');return open(root,id,!!o.apply);}
  return close(root,id,o);
}
module.exports={main,open,close,pending};
