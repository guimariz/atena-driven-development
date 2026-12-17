'use strict';
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=p.resolve(__dirname,'..'),base=p.join(root,'packages/atena-add'),cli=require(p.join(base,'lib/cli.cjs'));
const version=require(p.join(base,'package.json')).version,nextVersion=version.replace(/\d+$/,n=>String(Number(n)+1));
const temp=fs.mkdtempSync(p.join(os.tmpdir(),'atena-package-')),checks=[],limitations=[];
function test(name,fn){fn();checks.push(name);}
function project(name){const d=p.join(temp,name);fs.mkdirSync(d);return d;}
function write(d,f,s){const out=p.join(d,f);fs.mkdirSync(p.dirname(out),{recursive:true});fs.writeFileSync(out,s);}
function tree(d){const result={};function walk(at){for(const e of fs.readdirSync(at,{withFileTypes:true})){const f=p.join(at,e.name);if(e.isDirectory())walk(f);else result[p.relative(d,f)]=fs.readFileSync(f).toString('base64');}}walk(d);return result;}
const payloadBefore=tree(p.join(base,'payload'));
test('visual priority labels and accessible fallback',()=>{const guidance=fs.readFileSync(p.join(base,'payload/COMMUNICATION.md'),'utf8');for(const label of ['BLOQUEIO','PENDÊNCIA','DECISÃO NECESSÁRIA','VERIFICADO','RECOMENDAÇÃO','[PROXIMO PASSO]'])assert(guidance.includes(label),label);assert(guidance.includes('never the only signal'));});
test('payload integrity and generic source exclusions',()=>{const m=cli.checkedPayload();assert(Object.keys(m.files).length>40);assert(!Object.keys(m.files).some(x=>x.startsWith('.atena/')||x.startsWith('knowledge/')||x.includes('marizverso')));});
const fresh=project('new project');
test('preview does not write',()=>{assert.equal(cli.adopt(fresh).action,'preview');assert.deepEqual(fs.readdirSync(fresh),[]);});
test('new project adoption and state validation',()=>{assert.equal(cli.adopt(fresh,true).action,'adopted');const v=cp.spawnSync(process.execPath,[p.join(fresh,'.atena/methodology',version,'tools/validate-add-state.cjs'),'--project',fresh],{encoding:'utf8'});assert.equal(v.status,0,v.stderr);assert.equal(JSON.parse(v.stdout).state,'idle');assert(fs.readFileSync(p.join(fresh,'.atena/add.yaml'),'utf8').includes('require_zero_blocking_gaps: true'));});
test('idempotence keeps exact bytes and backup count',()=>{const before=tree(fresh);assert.equal(cli.adopt(fresh,true).action,'unchanged');assert.deepEqual(tree(fresh),before);});
const existing=project('existing');
const originals={'AGENTS.md':'# Existing instructions\r\nUse local rules.\r\n','.atena/add.yaml':'custom: true\n','.atena/state/plan.yaml':'active plan opaque bytes\n','.atena/vault/canon/rule.md':'approved local lore'};
for(const [f,s]of Object.entries(originals))write(existing,f,s);
test('existing config state canon and instruction prefix preserved',()=>{cli.adopt(existing,true);for(const [f,s]of Object.entries(originals)){const actual=fs.readFileSync(p.join(existing,f),'utf8');if(f==='AGENTS.md')assert(actual.startsWith(s));else assert.equal(actual,s);}});
test('backup preserves exact prior bytes',()=>{const r=JSON.parse(fs.readFileSync(p.join(existing,'.atena/installation.json'),'utf8')),b=JSON.parse(fs.readFileSync(p.join(existing,r.backup),'utf8'));assert.equal(Buffer.from(b.agents,'base64').toString(),originals['AGENTS.md']);assert.equal(b.receipt,null);});
test('modified block refused without further writes',()=>{const f=p.join(existing,'AGENTS.md');fs.appendFileSync(f,'\n');fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('Read .atena','Please read .atena'));const before=tree(existing);assert.throws(()=>cli.adopt(existing,true),/Modified ADD block/);assert.deepEqual(tree(existing),before);});
test('modified snapshot refused',()=>{const f=p.join(fresh,'.atena/methodology',version,'ADD.md');fs.appendFileSync(f,'modified');const before=tree(fresh);assert.throws(()=>cli.adopt(fresh,true),/snapshot differs/);assert.deepEqual(tree(fresh),before);});
test('legacy workspace and directory conflicts fail before writes',()=>{for(const [n,f]of [['legacy','atena/x'],['conflict','.atena/state']]){const d=project(n);write(d,f,'x');const before=tree(d);assert.throws(()=>cli.adopt(d,true));assert.deepEqual(tree(d),before);}});
test('nested link rejection (simulated when OS denies junction creation)',()=>{
 const d=project('junction'),outside=project('outside'),link=p.join(d,'.atena/vault');fs.mkdirSync(p.join(d,'.atena'));
 try{fs.symlinkSync(outside,link,process.platform==='win32'?'junction':'dir');assert.throws(()=>cli.adopt(d,true),/Symbolic link refused/);}
 catch(e){if(!['EPERM','EACCES'].includes(e.code))throw e;limitations.push('Native junction creation denied; rejection exercised with simulated lstat only');const original=fs.lstatSync;try{fs.lstatSync=function(f,...args){return p.resolve(f)===link?{isSymbolicLink:()=>true}:original.call(fs,f,...args)};assert.throws(()=>cli.adopt(d,true),/Symbolic link refused/);}finally{fs.lstatSync=original;}}
 assert.deepEqual(fs.readdirSync(outside),[]);
});
test('exact phrase flows and negative contexts',()=>{for(const [s,flow]of [['Ativar Atena no projeto','prepare-adoption'],['Atena, elabore um plano com suas recomendações','guided-plan'],['Atena, me entreviste','adaptive-discovery']]){assert.equal(cli.matchPhrase(s).flow,flow);assert.equal(cli.matchPhrase(' '+s.toUpperCase()+' ').flow,flow);for(const negative of ['"'+s+'"','Explique '+s,'const x = "'+s+'";'])assert.equal(cli.matchPhrase(negative),null);}});
test('communication header and provenance contract',()=>{const s=fs.readFileSync(p.join(base,'payload/COMMUNICATION.md'),'utf8');for(const x of ['◈ 🦉 ATENA','[ATENA]','Especialista','Especialistas','Coordenação','Self-review','third parties','actually involved','Keep each name if the icon is unavailable'])assert(s.includes(x),x);assert(fs.readFileSync(p.join(base,'payload/templates/AGENTS.md'),'utf8').includes('../COMMUNICATION.md'));});
test('all distributed markdown local links resolve',()=>{const payload=p.join(base,'payload');for(const file of Object.keys(cli.checkedPayload().files).filter(x=>x.endsWith('.md'))){const full=p.join(payload,file);for(const m of fs.readFileSync(full,'utf8').matchAll(/\]\(([^)\n]+)\)/g)){if(/^(https?:|#)/.test(m[1]))continue;assert(fs.existsSync(p.resolve(p.dirname(full),m[1].split('#')[0])),file+': '+m[1]);}}});
test('CLI unknown args refuse writes and phrase grants no authority',()=>{assert.throws(()=>cli.main(['adopt',fresh]));assert.throws(()=>cli.main(['preview',fresh,'--apply']));assert.throws(()=>cli.main(['unknown']));assert.equal(cli.main(['phrase','Atena, me entreviste']).grantsAuthorization,false);});
test('explicit version upgrade preserves prior snapshot and recoverable bridge',()=>{const d=project('upgrade');cli.adopt(d,true);const oldAgents=fs.readFileSync(p.join(d,'AGENTS.md'));const next=p.join(temp,'next-package');fs.cpSync(base,next,{recursive:true});const pkg=JSON.parse(fs.readFileSync(p.join(next,'package.json'),'utf8'));pkg.version=nextVersion;write(next,'package.json',JSON.stringify(pkg));const manifest=JSON.parse(fs.readFileSync(p.join(next,'payload/manifest.json'),'utf8'));manifest.version=nextVersion;write(next,'payload/manifest.json',JSON.stringify(manifest));const nc=require(p.join(next,'lib/cli.cjs'));const before=tree(d);assert.equal(nc.adopt(d).action,'preview');assert.deepEqual(tree(d),before);assert.equal(nc.adopt(d,true).action,'adopted');const r=JSON.parse(fs.readFileSync(p.join(d,'.atena/installation.json'),'utf8'));assert.equal(r.previousVersion,version);const b=JSON.parse(fs.readFileSync(p.join(d,r.backup),'utf8'));assert(Buffer.from(b.agents,'base64').equals(oldAgents));assert(fs.existsSync(p.join(d,'.atena/methodology',version,'manifest.json')));assert.equal(nc.adopt(d,true).action,'unchanged');});
// The builder writes into <root>/packages/atena-add/payload, so it only ever runs against a throwaway copy of the repository.
test('builder refuses unexpected payload content',()=>{
 const copy=project('builder-root');
 for(const e of fs.readdirSync(root,{withFileTypes:true}))if(e.isFile()&&e.name.endsWith('.md'))fs.copyFileSync(p.join(root,e.name),p.join(copy,e.name));
 for(const d of ['templates','schemas','tools','assets','packages/atena-add'])fs.cpSync(p.join(root,d),p.join(copy,d),{recursive:true});
 write(copy,'packages/atena-add/payload/unexpected-private.txt','synthetic private fixture');
 const r=cp.spawnSync(process.execPath,[p.join(copy,'tools/build-atena-package.cjs')],{encoding:'utf8'});
 assert.notEqual(r.status,0);assert(r.stderr.includes('Unexpected build output'),r.stderr);
});
test('suite leaves the real payload byte for byte unchanged',()=>{assert.deepEqual(tree(p.join(base,'payload')),payloadBefore);});
const output={status:'pass',checks,temp,limits:[...limitations,'Deterministic fixtures only; model compliance and human acceptance untested','No real external project adoption or publication']};
if(process.argv.includes('--report'))fs.writeFileSync(p.join(root,'.atena/evidence/SPEC-011-installable-add/package-tests.json'),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output,null,2));
