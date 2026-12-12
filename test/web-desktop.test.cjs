const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const path=require('node:path');
const {startLocalServer}=require('../electron/apiServer.cjs');
const {ROOT,skipNoCatalog,tempCatalog,client,loadTsUtil}=require('./helpers.cjs');
const {OriginDraft}=loadTsUtil('../domain/Origin');

test('real Vite and desktop servers share homebrew, preferences and character storage', {skip:skipNoCatalog,timeout:30000}, async () => {
  const tmp=tempCatalog();let child;let desktop;
  try {
    child=spawn(process.execPath,[path.join(ROOT,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','0','--strictPort'],{
      cwd:ROOT,env:{...process.env,SQLITE_DB_PATH:tmp.dbPath,USER_DB_PATH:path.join(tmp.dir,'user.db')},stdio:['ignore','pipe','pipe'],
    });
    const port=await new Promise((resolve,reject)=>{
      let output='';
      const timer=setTimeout(()=>reject(new Error(`Vite did not start: ${output}`)),15000);
      child.on('error',error=>{clearTimeout(timer);reject(error);});
      child.on('exit',code=>{clearTimeout(timer);reject(new Error(`Vite exited ${code}: ${output}`));});
      child.stdout.on('data',chunk=>{
        output+=chunk.toString();const match=output.match(/http:\/\/127\.0\.0\.1:(\d+)/);
        if(match){clearTimeout(timer);resolve(Number(match[1]));}
      });
      child.stderr.on('data',chunk=>{output+=chunk.toString();});
    });
    const web=client(port);
    const original=(await web('/api/origins/ancestry')).json[0];
    const created=await web('/api/origins/ancestry',{method:'POST',body:new OriginDraft(original).input()});
    assert.equal(created.status,201,created.text);
    assert.equal((await web('/api/preferences',{method:'POST',body:{values:{pf2e_theme:'dark'}}})).status,200);
    desktop=await startLocalServer({dbPath:tmp.dbPath,distDir:path.join(ROOT,'dist'),iconsDir:null});
    const app=client(desktop.port);
    assert.ok((await app('/api/ancestries')).json.some(row=>row.id===created.json.id));
    assert.equal((await app('/api/preferences')).json.pf2e_theme,'dark');
    assert.equal((await app('/api/preferences',{method:'POST',body:{values:{pf2e_locale:'pt-BR'}}})).status,200);
    assert.equal((await web('/api/preferences')).json.pf2e_locale,'pt-BR');
    assert.deepEqual((await app('/api/characters')).json,(await web('/api/characters')).json);
    assert.equal((await app(`/api/origins/ancestry/${created.json.id}`,{method:'DELETE'})).status,200);
    assert.ok(!(await web('/api/ancestries')).json.some(row=>row.id===created.json.id));
  } finally {
    desktop?.close();
    if(child && child.exitCode===null){const exited=once(child,'exit');child.kill('SIGTERM');await exited;}
    tmp.cleanup();
  }
});
