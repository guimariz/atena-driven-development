#!/usr/bin/env node
'use strict';
const {main,format}=require('../lib/cli.cjs');
// main may return a promise (report send/withdraw); every other command stays synchronous.
const args=process.argv.slice(2);
Promise.resolve().then(()=>main(args)).then(result=>{ console.log(format(result,args)); if(result.action==='doctor'&&!result.ok)process.exitCode=1; })
  .catch(e=>{ console.error(e.message); process.exitCode=1; });
