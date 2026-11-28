// Real React effects, shared hook and inspection controls. Explicit IPC doubles
// verify lifecycle wiring, never native evidence integrity or engine execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {JSDOM} from 'jsdom';
import {transformWithOxc} from 'vite';
const dom=new JSDOM('<div id="root"></div>');
for(const name of ['window','document','HTMLElement','Event','MouseEvent'])globalThis[name]=dom.window[name];
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=await import('react'),{act}=React,{createRoot}=await import('react-dom/client');
const cache=new Map();
async function load(file){
  if(cache.has(file))return cache.get(file);
  const pending=(async()=>{
    const{code}=await transformWithOxc(fs.readFileSync(file,'utf8'),file,{jsx:{runtime:'automatic'}});let linked=code;
    for(const m of [...code.matchAll(/import\s+([^;]+?)\s+from\s+(['"])([^'"]+)\2;/g)]){
      let target;
      if(m[3]==='@tauri-apps/api/core')target='data:text/javascript,'+encodeURIComponent('export const invoke=(...args)=>globalThis.__inspectionIPC(...args); export class Channel {onmessage=()=>{};}');
      else if(m[3]==='../workspace/useDocument')target='data:text/javascript,export const errorText=e=>String(e);';
      else if(m[3].startsWith('.')){let f=path.resolve(path.dirname(file),m[3]);if(!path.extname(f))f=['.ts','.tsx','.mjs'].map(ext=>f+ext).find(fs.existsSync);target=f.endsWith('.mjs')?pathToFileURL(f).href:await load(f);}
      else target=import.meta.resolve(m[3]);
      linked=linked.replace(m[0],`import ${m[1]} from ${JSON.stringify(target)};`);
    }
    return'data:text/javascript;base64,'+Buffer.from(linked).toString('base64');
  })();cache.set(file,pending);return pending;
}
const src=fileURLToPath(new URL('../src/energy/',import.meta.url));
const{useEnergyRead}=await import(await load(path.join(src,'useEnergyRead.ts')));
const{default:Inspection}=await import(await load(path.join(src,'EvidenceInspection.tsx')));
const{useReferenceModel}=await import(await load(path.resolve(src,'../reference/useReferenceModel.ts')));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const progress=(patch={})=>({schema_version:'greenlens.project-open-progress.v1',stage:'energy_evidence',run_id:'run-a',runs_completed:0,runs_total:1,bytes_read:1048576,files_verified:2,numeric_passes:{},elapsed_ms:25,...patch});
let root,command,args,read,calls,nextTicket,prepare,inspect,direct,cancelReply,sequence,freshEnvelope,renders,composed,referenceRead;
const pendingCleanup=[];
function Harness(){renders++;read=useEnergyRead(command,freshEnvelope&&args?{...args}:args,sequence);return React.createElement(React.Fragment,null,React.createElement(Inspection,{label:'Reading selected evidence',read}),read.error&&React.createElement('p',{role:'alert'},read.error),read.value&&React.createElement('output',null,JSON.stringify(read.value)));}
function ReferenceHarness(){referenceRead=useReferenceModel(args?.path??'',args?.project??null);return null;}
function Composed(){return React.createElement(React.Fragment,null,React.createElement(ReferenceHarness),React.createElement(Harness));}
async function draw(){await act(async()=>root.render(React.createElement(composed?Composed:Harness)));}
async function setup(){
  if(root)await act(()=>root.unmount());
  // End deliberately unresolved IPC doubles between tests. Production queue
  // slots are never reset while an actual native promise remains unsettled.
  await act(async()=>{for(const stop of pendingCleanup.splice(0))stop();});
  root=createRoot(document.getElementById('root'));
  command='energy_report_preflight';args={path:'owned-project',project:{id:'original'},a:'a',b:'b'};calls=[];nextTicket=1;sequence=0;freshEnvelope=false;renders=0;composed=false;referenceRead=null;
  prepare=async()=>nextTicket++;inspect=()=>new Promise(()=>{});direct=async()=>({local:true});cancelReply=async()=>{};
  globalThis.__inspectionIPC=(c,a)=>{
    calls.push([c,a]);const stop=deferred();pendingCleanup.push(()=>stop.resolve(undefined));
    const result=c==='prepare_evidence_inspection'?prepare():c==='inspect_energy_evidence'?inspect(a):c==='cancel_evidence_inspection'?cancelReply(a):direct(c,a);
    return Promise.race([Promise.resolve(result),stop.promise]);
  };
}
const requests=()=>calls.filter(([c])=>c==='inspect_energy_evidence').map(([,a])=>a);
const cancellations=()=>calls.filter(([c])=>c==='cancel_evidence_inspection').map(([,a])=>a.ticket);
async function clickCancel(){const button=document.querySelector('button');assert.ok(button);await act(async()=>button.click());}

test('real hook reserves bounded inspection, displays actual stage/bytes and passes original arguments',async()=>{
  await setup();const answer=deferred();inspect=()=>answer.promise;await draw();assert.equal(read.loading,true);assert.match(document.body.textContent,/Starting evidence inspection/);
  const query=requests()[0];assert.deepEqual(query.query,{command,arguments:args});assert.equal(query.ticket,1);
  await act(()=>query.onProgress.onmessage(progress()));assert.match(document.body.textContent,/energy evidence · 1.0 MiB read · 0\/1 runs/);assert.doesNotMatch(document.body.textContent,/%|verified|complete/);
  await act(async()=>answer.resolve({ready:true}));assert.equal(read.loading,false);assert.deepEqual(read.value,{ready:true});assert.equal(document.querySelector('button'),null);assert.deepEqual(cancellations(),[]);
});

test('large immutable project is not serialized or cloned by progress renders or fresh shallow envelopes',async()=>{
  await setup();let serializations=0;const project={id:'original',architecture:{scope_history:{revisions:Array.from({length:3},(_,revision)=>({revision_sha256:String(revision),provenance:{rows:Array.from({length:6544},(_,id)=>({id:String(id),applied_value:[id,null],source_declarations:[]}))}}))}}};
  Object.defineProperty(project,'toJSON',{value(){serializations++;return{id:'serialized-copy'};}});
  args={...args,project};freshEnvelope=true;await draw();const query=requests()[0];assert.strictEqual(query.query.arguments.project,project);assert.notStrictEqual(query.query.arguments,args);const initialRenders=renders;
  for(let i=0;i<20;i++)await act(()=>query.onProgress.onmessage(progress({bytes_read:i*1048576,elapsed_ms:i+1})));
  assert.ok(renders>=initialRenders+20);assert.equal(serializations,0);assert.equal(requests().length,1);assert.strictEqual(requests()[0].query.arguments.project,project);assert.deepEqual(cancellations(),[]);
  args={b:args.b,project,path:args.path,a:args.a};await draw();assert.equal(requests().length,1);assert.equal(serializations,0);
});

test('same-content replacement project reference starts a new exact request and rejects late prior responses',async()=>{
  await setup();const old=deferred(),fresh=deferred();inspect=q=>q.ticket===1?old.promise:fresh.promise;await draw();const previous=requests()[0],oldProject=args.project;
  args={...args,project:{...oldProject}};await draw();assert.equal(requests().length,1,'replacement waits for actual prior settlement');assert.deepEqual(cancellations(),[1]);assert.strictEqual(previous.query.arguments.project,oldProject);
  await act(async()=>{previous.onProgress.onmessage(progress());old.resolve({from:'old-reference'});});assert.equal(read.value,null);assert.equal(read.progress,null);assert.equal(requests().length,2);assert.strictEqual(requests()[1].query.arguments.project,args.project);
  await act(async()=>fresh.resolve({from:'new-reference'}));assert.deepEqual(read.value,{from:'new-reference'});
});

test('owned shallow arguments preserve the sent request and exact field presence matters',async()=>{
  await setup();const gates=[];inspect=()=>{const gate=deferred();gates.push(gate);return gate.promise;};await draw();const sent=requests()[0].query.arguments;args.a='changed';assert.equal(sent.a,'a');await draw();assert.equal(requests().length,1);await act(()=>gates[0].resolve({old:true}));assert.equal(requests().length,2);assert.equal(requests()[1].query.arguments.a,'changed');
  args={...args,optional:undefined};await draw();await act(()=>gates[1].resolve({old:true}));assert.equal(requests().length,3);assert.ok(Object.hasOwn(requests()[2].query.arguments,'optional'));
  const {optional,...without}=args;void optional;args=without;await draw();await act(()=>gates[2].resolve({old:true}));assert.equal(requests().length,4);assert.equal(Object.hasOwn(requests()[3].query.arguments,'optional'),false);assert.deepEqual(cancellations(),[1,2,3]);await act(()=>gates[3].resolve({current:true}));
});

test('explicit refresh and cleared/reactivated queries receive distinct lifecycle tokens',async()=>{
  await setup();const first=deferred(),fresh=deferred();inspect=q=>(q.ticket===1?first:fresh).promise;await draw();const same=args;sequence=1;await draw();assert.equal(requests().length,1);assert.deepEqual(cancellations(),[1]);
  args=null;await draw();assert.deepEqual(cancellations(),[1]);args=same;await draw();assert.equal(requests().length,1,'cancelled queued refresh never reserves a ticket');
  await act(async()=>first.resolve({old:1}));assert.equal(read.value,null);assert.equal(requests().length,2);await act(async()=>fresh.resolve({fresh:3}));assert.deepEqual(read.value,{fresh:3});
});

test('fresh nested capacity and calendar options do not restart exact reads on parent progress renders',async()=>{
  await setup();command='project_capacity';const answer=deferred();direct=()=>answer.promise;const project=args.project;
  args={path:args.path,project,operation:{kind:'report_issue'},calendar:{start_weekday:'monday',holidays:[],utc_offset_minutes:0},range:{days:[1,2],option:null}};await draw();const initialRenders=renders;
  for(let i=0;i<20;i++){args={path:args.path,project,operation:{kind:'report_issue'},calendar:{utc_offset_minutes:0,holidays:[],start_weekday:'monday'},range:{option:null,days:[1,2]}};await draw();}
  assert.ok(renders>=initialRenders+20);assert.equal(calls.length,1);assert.strictEqual(calls[0][1].project,project);
  await act(async()=>answer.resolve({ready:true}));assert.deepEqual(read.value,{ready:true});
  args={...args,operation:{kind:'inspect'}};await draw();assert.equal(calls.length,2);
  args={...args,range:{option:null,days:[2,1]}};await draw();assert.equal(calls.length,3);
  args={...args,range:{option:null,days:[]}};await draw();assert.equal(calls.length,4);
  args={...args,range:{option:null,days:null}};await draw();assert.equal(calls.length,5);
  args={...args,range:{days:null}};await draw();assert.equal(calls.length,6);
});

test('explicit cancellation sends the reserved ticket once and gates late progress and success',async()=>{
  await setup();const answer=deferred();inspect=()=>answer.promise;await draw();const query=requests()[0];await clickCancel();assert.deepEqual(cancellations(),[1]);assert.equal(read.loading,false);assert.equal(read.value,null);assert.match(read.error,/cancelled/);
  await act(()=>{query.onProgress.onmessage(progress({bytes_read:999999}));answer.resolve({unchecked:true});});assert.equal(read.progress,null);assert.equal(read.value,null);assert.match(read.error,/cancelled/);await act(()=>read.cancel());assert.deepEqual(cancellations(),[1]);
});

test('a cancelled late reservation is released without starting evidence work',async()=>{
  await setup();const reservation=deferred();prepare=()=>reservation.promise;await draw();await clickCancel();assert.deepEqual(cancellations(),[]);await act(async()=>reservation.resolve(17));assert.deepEqual(cancellations(),[17]);assert.deepEqual(requests(),[]);assert.equal(read.value,null);
});

test('unmount releases a reservation arriving later and never starts inspection',async()=>{
  await setup();const reservation=deferred();prepare=()=>reservation.promise;await draw();await act(()=>root.unmount());root=null;await act(async()=>reservation.resolve(23));assert.deepEqual(cancellations(),[23]);assert.deepEqual(requests(),[]);
});

test('changing exact inputs cancels the old inspection and old responses cannot overwrite fresh state',async()=>{
  await setup();const old=deferred(),fresh=deferred();inspect=q=>q.ticket===1?old.promise:fresh.promise;await draw();const previous=requests()[0];args={...args,project:{...args.project,accepted_input_revision:'changed'}};await draw();assert.deepEqual(cancellations(),[1]);assert.equal(read.value,null);
  assert.equal(requests().length,1);await act(()=>{previous.onProgress.onmessage(progress());old.resolve({current:'old'});});assert.equal(read.value,null);assert.equal(requests().length,2);await act(async()=>fresh.resolve({current:'fresh'}));assert.deepEqual(read.value,{current:'fresh'});await act(()=>previous.onProgress.onmessage(progress()));assert.deepEqual(read.value,{current:'fresh'});assert.equal(read.progress,null);
  args=null;await draw();assert.equal(read.value,null);assert.equal(read.loading,false);
});

test('changing the query while reservation is pending cancels the old eventual ticket only',async()=>{
  await setup();const old=deferred();let n=0;prepare=()=>++n===1?old.promise:Promise.resolve(2);await draw();args={...args,a:'new-a'};await draw();await act(async()=>old.resolve(1));assert.deepEqual(cancellations(),[1]);assert.equal(requests().length,1);assert.equal(requests()[0].ticket,2);assert.equal(requests()[0].query.arguments.a,'new-a');
});

test('clearing the query cancels active work; completion and failure after cleanup are hidden',async()=>{
  await setup();const answer=deferred();inspect=()=>answer.promise;await draw();args=null;await draw();assert.deepEqual(cancellations(),[1]);await act(async()=>answer.reject(Error('Old evidence failure')));assert.equal(read.value,null);assert.equal(read.error,'');assert.equal(read.loading,false);
});

test('original response seal validation remains mandatory through the inspection envelope',async()=>{
  await setup();command='energy_result';args={runId:'a',project:{energy:{runs:[{id:'a',record_sha256:'exact-seal'}]}}};inspect=async()=>({case:{run_id:'a',record_sha256:'wrong-seal'}});await draw();assert.equal(read.value,null);assert.match(read.error,/selected immutable run/);
  args={...args,refresh:1};inspect=async()=>({case:{run_id:'a',record_sha256:'exact-seal'}});await draw();assert.equal(read.value.case.record_sha256,'exact-seal');
});

test('invalid or nonfinite progress cancels inspection and cannot attest success',async()=>{
  for(const patch of [{schema_version:'unknown'},{bytes_read:Infinity},{runs_completed:2},{numeric_passes:[]},{stage:'x'.repeat(129)}]){
    await setup();const answer=deferred();inspect=()=>answer.promise;await draw();await act(()=>requests()[0].onProgress.onmessage(progress(patch)));assert.deepEqual(cancellations(),[1]);assert.equal(read.loading,false);assert.match(read.error,/progress is invalid/);await act(async()=>answer.resolve({ready:true}));assert.equal(read.value,null);
  }
});

test('bounded backend admission errors and inspection errors remain visible without retry',async()=>{
  await setup();prepare=async()=>{throw Error('At most 32 simultaneous evidence operations are allowed.');};await draw();assert.match(read.error,/32 simultaneous/);assert.equal(read.loading,false);assert.equal(requests().length,0);assert.equal(calls.length,1);
  args={...args,refresh:1};prepare=async()=>1;inspect=async()=>{throw Error('Changed content seal rejected');};await draw();assert.match(read.error,/content seal/);assert.equal(read.value,null);assert.equal(requests().length,1);
});

test('cancellation failure is explicit and does not permit a later successful response',async()=>{
  await setup();const answer=deferred();inspect=()=>answer.promise;cancelReply=async()=>{throw Error('Reservation transport failed');};await draw();await clickCancel();assert.match(read.error,/Cancellation could not be confirmed/);await act(async()=>answer.resolve({ready:true}));assert.equal(read.value,null);assert.match(read.error,/response remains hidden/);
});

test('non-evidence commands retain direct invocation and never reserve inspection tickets',async()=>{
  await setup();command='energy_dependencies';args={engineDir:null,typstDir:null};await draw();assert.deepEqual(read.value,{local:true});assert.deepEqual(calls,[['energy_dependencies',args]]);assert.equal(read.cancellable,false);
});



test('product transport uses the shared reservation and cancellation lifecycle with original product identity',async()=>{
  await setup();command='report_issue_product';args={path:'owned-project',project:{id:'original'},id:'1'.repeat(64),product:'executive.pdf',open:true};const answer=deferred();direct=(c,a)=>{assert.equal(c,command);assert.equal(a.ticket,1);assert.equal(a.product,'executive.pdf');return answer.promise;};await draw();const request=calls.find(([c])=>c==='report_issue_product')[1];assert.equal(requests().length,0);assert.equal(read.cancellable,true);await act(()=>request.onProgress.onmessage(progress()));assert.match(document.body.textContent,/1.0 MiB read/);await clickCancel();assert.deepEqual(cancellations(),[1]);await act(()=>answer.resolve({path:args.product,issue_id:args.id,sha256:'a'.repeat(64),opened:true}));assert.equal(read.value,null);
});

test('a late cancelled product reservation cannot launch product verification or a native viewer',async()=>{
  await setup();command='report_issue_product';args={path:'owned-project',project:{id:'original'},id:'1'.repeat(64),product:'executive.pdf',open:true};const reservation=deferred();prepare=()=>reservation.promise;await draw();await clickCancel();await act(()=>reservation.resolve(31));assert.deepEqual(cancellations(),[31]);assert.equal(calls.filter(([c])=>c==='report_issue_product').length,0);assert.equal(read.value,null);
});

const referenceProject=()=>({id:'original',energy:{designs:{},workbench:{calendars:{}}},architecture:{active_asset_id:'reference-1',assets:[{id:'reference-1',revision_sha256:'1'.repeat(64)}],scope:{mappings:[]}}});
const manifest=()=>({revision_sha256:'1'.repeat(64),bounds:{min_m:[0,0,0],max_m:[1,1,1]},chunks:[{path:'chunk.json'}]});
const opened=()=>({load_id:'synthetic-load',manifest:manifest()});
const assessment=()=>({schema_version:'greenlens.architectural-scope-assessment.v1',scope_sha256:'2'.repeat(64),report_binding_sha256:'3'.repeat(64),relationship:'current',stale_reasons:[]});

test('actual reference and energy hooks share one lane for manifest, context, assessment, evidence and each chunk',async()=>{
  await setup();composed=true;args={...args,project:referenceProject()};
  const gates=Object.fromEntries(['reference_load_begin','reference_scope_context','reference_scope_assess','energy','reference_load_chunk'].map(name=>[name,deferred()]));let active=0,peak=0;
  const native=name=>{active++;peak=Math.max(peak,active);return gates[name].promise.finally(()=>active--);};direct=c=>c==='reference_load_close'?undefined:native(c);inspect=()=>native('energy');
  await draw();assert.deepEqual(calls.map(([c])=>c),['reference_load_begin']);assert.equal(requests().length,0);
  await act(()=>gates.reference_load_begin.resolve(opened()));assert.deepEqual(calls.map(([c])=>c),['reference_load_begin','reference_scope_context']);
  await act(()=>gates.reference_scope_context.resolve({designs:{}}));assert.equal(calls.at(-1)[0],'reference_scope_assess');
  await act(()=>gates.reference_scope_assess.resolve(assessment()));assert.equal(requests().length,1);assert.equal(calls.at(-1)[0],'inspect_energy_evidence');
  await act(()=>gates.energy.resolve({ready:true}));assert.equal(calls.at(-1)[0],'reference_load_chunk');
  await act(()=>gates.reference_load_chunk.resolve([{occurrence_index:0,material_index:null,vertices_m:[[0,0,0],[1,0,0],[0,1,0]]}]));
  assert.equal(peak,1);assert.equal(active,0);assert.equal(referenceRead.overlay.loading,false);assert.equal(referenceRead.overlay.chunks.length,1);assert.deepEqual(read.value,{ready:true});
  for(const [c,a] of calls){if(['reference_load_begin','reference_scope_context','reference_scope_assess'].includes(c))assert.strictEqual(a.project,args.project);}
  assert.deepEqual(calls.filter(([c])=>['reference_load_chunk','reference_load_close'].includes(c)),[
    ['reference_load_chunk',{loadId:'synthetic-load',index:0}],
    ['reference_load_close',{loadId:'synthetic-load'}],
  ]);
});

test('unmount while queued cancels energy before ticket reservation and reference before transport',async()=>{
  await setup();composed=true;args={...args,project:referenceProject()};const manifestGate=deferred();direct=c=>{if(c==='reference_load_close')return;assert.equal(c,'reference_load_begin');return manifestGate.promise;};
  await draw();assert.deepEqual(calls.map(([c])=>c),['reference_load_begin']);await act(()=>root.unmount());root=null;
  await act(()=>manifestGate.resolve(opened()));assert.deepEqual(calls.map(([c])=>c),['reference_load_begin','reference_load_close']);assert.equal(requests().length,0);assert.deepEqual(cancellations(),[]);
});

test('queued energy cancellation reserves no ticket while the reference request still owns the lane',async()=>{
  await setup();composed=true;args={...args,project:referenceProject()};const manifestGate=deferred();direct=c=>c==='reference_load_begin'?manifestGate.promise:Promise.resolve(c==='reference_scope_assess'?assessment():c==='reference_load_chunk'?[]:{designs:{}});
  await draw();await clickCancel();assert.equal(calls.some(([c])=>c==='prepare_evidence_inspection'),false);assert.match(read.error,/cancelled/);
  await act(()=>manifestGate.resolve(opened()));assert.equal(requests().length,0);assert.equal(calls.some(([c])=>c==='prepare_evidence_inspection'),false);assert.equal(read.value,null);
});

test('replacing the active reference during a chunk read closes the old load and drops its late reply',async()=>{
  await setup();composed=true;command=null;args={...args,project:referenceProject()};
  const late=deferred(),chunk=[{occurrence_index:0,material_index:null,vertices_m:[[0,0,0],[1,0,0],[0,1,0]]}];
  direct=(c,a)=>{
    if(c==='reference_load_begin')return {load_id:a.assetId,manifest:manifest()};
    if(c==='reference_load_chunk')return a.loadId==='reference-1'?late.promise:chunk;
    if(c==='reference_load_close')return;
    if(c==='reference_scope_context')return {designs:{}};
    if(c==='reference_scope_assess')return assessment();
    throw Error(c);
  };
  await draw();assert.equal(referenceRead.overlay.assetId,'reference-1');assert.equal(referenceRead.overlay.loading,true);
  const next=referenceProject();next.architecture.active_asset_id='replacement';next.architecture.assets[0].id='replacement';
  args={...args,project:next};await draw();
  assert.equal(referenceRead.overlay,null);
  assert.deepEqual(calls.filter(([c])=>c==='reference_load_close'),[['reference_load_close',{loadId:'reference-1'}]]);
  await act(()=>late.resolve([{...chunk[0],occurrence_index:5}]));
  assert.equal(referenceRead.overlay.assetId,'replacement');assert.equal(referenceRead.overlay.loading,false);
  assert.deepEqual([...referenceRead.overlay.chunks[0].occurrences],[0]);
  assert.deepEqual(calls.filter(([c])=>c==='reference_load_close').map(([,a])=>a.loadId),['reference-1','replacement']);
});

test('chunk error removes the partial display, closes the load and stops reading',async()=>{
  await setup();composed=true;command=null;args={...args,project:referenceProject()};
  const late=deferred(),base=manifest();
  direct=(c,a)=>{
    if(c==='reference_load_begin')return {load_id:'bad-load',manifest:{...base,chunks:Array(3).fill(base.chunks[0])}};
    if(c==='reference_load_chunk')return a.index===0?[]:late.promise;
    if(c==='reference_load_close')return;
    if(c==='reference_scope_context')return {designs:{}};
    if(c==='reference_scope_assess')return assessment();
    throw Error(c);
  };
  await draw();
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,10));});
  assert.equal(referenceRead.overlay.chunks.length,1);
  await act(()=>late.reject(Error('Reference chunk integrity mismatch')));
  assert.equal(referenceRead.overlay,null);assert.match(referenceRead.error,/integrity mismatch/);
  assert.deepEqual(calls.filter(([c])=>c==='reference_load_chunk').map(([,a])=>a.index),[0,1]);
  assert.deepEqual(calls.filter(([c])=>c==='reference_load_close'),[['reference_load_close',{loadId:'bad-load'}]]);
});

test.after(async()=>{if(root)await act(()=>root.unmount());dom.window.close();});
