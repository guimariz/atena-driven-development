'use strict';
// SPEC-034 S-010: o validador de relatórios do site (repositório separado) é cópia exata do desta Atena, e a lista de
// versões oficiais do site confere com os manifests publicados. Local; sem rede. Pula, dizendo que pulou, se o site não está ao lado.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=p.resolve(__dirname,'..'),site=p.resolve(process.env.ATENA_SITE_DIR||p.join(root,'..','..','site'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
if(!fs.existsSync(p.join(site,'domain/vendor/atena-report.cjs'))){console.log(JSON.stringify({status:'skipped',reason:'site repository not found at '+site+' (set ATENA_SITE_DIR)'}));process.exit(0);}
const src=fs.readFileSync(p.join(root,'packages/atena-portable/lib/report.cjs')),copy=fs.readFileSync(p.join(site,'domain/vendor/atena-report.cjs'));
const rec=JSON.parse(fs.readFileSync(p.join(site,'domain/vendor/atena-report.source.json'),'utf8'));
const checks=[];const t=(n,f)=>{f();checks.push(n);};
t('site copy is byte-identical to the package validator',()=>assert.equal(sha(copy),sha(src),'run: copy packages/atena-portable/lib/report.cjs to site/domain/vendor/atena-report.cjs and update its source.json'));
t('recorded source hash matches',()=>assert.equal(rec.sha256,sha(src)));
const rel=JSON.parse(fs.readFileSync(p.join(site,'domain/kr-releases.json'),'utf8')).releases,dirs=[...['release-staging','release-staging/_archive'].flatMap(d=>fs.existsSync(p.join(root,d))?fs.readdirSync(p.join(root,d)).map(n=>p.join(root,d,n)):[])];
let compared=0;
for(const r of rel)for(const d of dirs){const m=p.join(d,'package/payload/manifest.json');if(!fs.existsSync(m))continue;const manifest=JSON.parse(fs.readFileSync(m,'utf8'));if(manifest.version!==r.version)continue;compared++;t('official hash for '+r.version+' matches the published manifest',()=>assert.equal(sha(JSON.stringify(manifest)),r.payloadHash));}
t('every listed release was compared against a manifest',()=>assert.equal(compared,rel.length));
const pkg=JSON.parse(fs.readFileSync(p.join(root,'packages/atena-portable/package.json'),'utf8'));
t('current package version is listed or flagged',()=>{if(!rel.some(r=>r.version===pkg.version))checks.push('NOTE: package '+pkg.version+' is not in the site release list yet (add it when publishing)');});
console.log(JSON.stringify({status:'pass',site,checks},null,2));
