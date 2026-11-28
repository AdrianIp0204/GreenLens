import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {JSDOM} from 'jsdom';
import {transformWithOxc} from 'vite';
import {inspectionCore} from './inspection-ipc.mjs';

// Mount the real Compare panel, hook, transport queue and IPC guards. The
// service replies are synthetic. Non-Compare workspaces have their own suites.
const dom=new JSDOM('<div id="root"></div>',{url:'https://greenlens.local/'});
for(const name of ['window','document','HTMLElement','Event'])globalThis[name]=dom.window[name];
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=await import('react'),{act}=React,{createRoot}=await import('react-dom/client');
const stub='data:text/javascript,export default ()=>null';
const unrelated=new Set(['ThermalEditor','GeometryAuthoring','DesignProposal','DesignReports','NewEnergyProject','EvidenceSettings','ThermalView','RunHistory','DesignCopy','EnergyDependencySettings','EnergySensitivity','EnergyCommandBar','ThermalDifferences','EnergyPreflight','ProjectCapacity','ReportWorkbench','ThermalInspectorResizer','ReferenceWorkbench','ScopeRevisions']);
const cache=new Map();
async function load(file){
  if(cache.has(file))return cache.get(file);
  const {code}=await transformWithOxc(fs.readFileSync(file,'utf8'),file,{jsx:{runtime:'automatic'}});
  let linked=code.replace(/import\s+['"][^'"]+\.css['"];?/g,'');
  for(const match of [...linked.matchAll(/import\s+([^;]+?)\s+from\s+(['"])([^'"]+)\2;/g)]){
    const spec=match[3];let target;
    if(spec==='@tauri-apps/api/core')target=inspectionCore('__compareIPC');
    else if(unrelated.has(path.basename(spec)))target=stub;
    else if(spec.endsWith('/useDocument'))target='data:text/javascript,export const errorText=e=>String(e)';
    else if(spec.endsWith('/useReferenceModel'))target='data:text/javascript,export const useReferenceModel=()=>({overlay:null})';
    else if(spec.startsWith('.')){
      let resolved=path.resolve(path.dirname(file),spec);
      if(!path.extname(resolved))resolved=['.ts','.tsx','.mjs'].map(ext=>resolved+ext).find(fs.existsSync);
      target=resolved.endsWith('.mjs')?pathToFileURL(resolved).href:await load(resolved);
    }else target=import.meta.resolve(spec);
    linked=linked.replace(match[0],`import ${match[1]} from ${JSON.stringify(target)};`);
  }
  const url='data:text/javascript;base64,'+Buffer.from(linked).toString('base64');
  cache.set(file,url);return url;
}
const energy=fileURLToPath(new URL('../src/energy/',import.meta.url));
const {default:Workspace}=await import(await load(path.join(energy,'EnergyWorkspace.tsx')));
const {ThermalPresentationStore}=await import(await load(path.join(energy,'thermal-presentation.ts')));
const run=(id,alternative_id)=>({id,alternative_id,record_sha256:'seal-'+id});
const makeCase=(id,project)=>({
  run_id:id,record_sha256:'seal-'+id,assessment:{
    scientific:{status:'unassessed',reason:'Checked '+id,method:{method_id:'fixture',engine_version:'fixture'},tested_scope:'Synthetic',evidence_ids:[]},
    execution:'completed',evidence_integrity:'complete_retained_evidence_checked',current_physical_inputs:id.startsWith('b')&&project.energy.designs.B.model.zones[0].cooling_system.gross_rated_cop!==3?'changed':'current',
    current_processed_results:'current',current_derived_results:'current'
  }
});
const savings={absolute:{state:'value',value:1,display:'1',unit:'kwh'},percent:{state:'value',value:2,display:'2',unit:'percent'}};
const differences=Object.freeze(['COP differs','Fan differs','<script>not executable</script>','Repeated label','Repeated label']);
function validPair({a,b,project},rows=differences){
  return {data:{baseline:makeCase(a,project),proposed:makeCase(b,project),comparison:{input_relation:{differences:rows},lighting_service_equivalence:'Missing service evidence'}},
    presentation:{facility_energy_savings:savings,facility_peak_savings:savings,end_uses:[]}};
}
const gate=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
let root,doc,calls,cancels,compare,issued,original,originalBytes;
const panel=alternative=>document.querySelector('[aria-label="'+alternative+' energy assessment"]');
const pick=(alternative)=>document.querySelectorAll('select.energy-run-select')[alternative==='A'?0:1];
const body=()=>document.body.textContent;
const compareCalls=()=>calls.filter(([c])=>c==='energy_compare').map(([,args])=>[args.a,args.b]);
const singleCalls=()=>calls.filter(([c])=>c==='energy_result').map(([,args])=>args.runId);
async function draw(){await act(async()=>root.render(React.createElement(Workspace,{doc})));}
function findButton(label){const element=[...document.querySelectorAll('button')].find(b=>b.textContent.toLowerCase()===label.toLowerCase());assert.ok(element,label);return element;}
async function click(label){await act(async()=>findButton(label).click());}
async function choose(alternative,id){
  await act(async()=>{const el=pick(alternative);el.value=id;el.dispatchEvent(new Event('change',{bubbles:true}));});
}
async function setup(){
  if(root)await act(()=>root.unmount());
  root=createRoot(document.getElementById('root'));calls=[];cancels=[];issued=[];compare=validPair;
  const design={model:{name:'Synthetic zone',zones:[{id:'zone-1',cooling_system:{gross_rated_cop:3}}]},study:null};
  original={id:'fixture',energy:{designs:{A:design,B:structuredClone(design)},runs:[run('a-old','A'),run('b-old','B'),run('a-new','A'),run('b-new','B')]}};
  originalBytes=JSON.stringify(original);
  const storage=new ThermalPresentationStore({getItem:()=>null,setItem(){}});
  const key='["synthetic-project","A"]';
  doc={documentId:1,alternative:'A',path:'synthetic-project',project:original,history:{past:[],future:[]},referenceDrafts:{draft:null},
    thermalPresentation:{key,get value(){return storage.get(key);},update(change){storage.set(key,change(storage.get(key)));root.render(React.createElement(Workspace,{doc}));}},
    energyReport:(...args)=>issued.push(args),
    traverse(){doc.project=original;doc.history.past=[];root.render(React.createElement(Workspace,{doc}));}};
  globalThis.__inspectionProtocol=(command,args)=>{if(command==='cancel_evidence_inspection')cancels.push(args.ticket);};
  globalThis.__compareIPC=(command,args)=>{
    calls.push([command,args]);
    if(command==='energy_default_runs')return args.project.energy.designs.B.model.zones[0].cooling_system.gross_rated_cop===3?{A:'a-new',B:'b-new'}:{A:'a-new'};
    if(command==='energy_compare')return compare(args);
    if(command==='energy_result')return {case:makeCase(args.runId,args.project)};
    return null;
  };
  await draw();await click('compare');
}

test('valid pair assembles its panels with one inspection and no standalone results',async()=>{
  await setup();
  assert.deepEqual(compareCalls(),[['a-new','b-new']]);assert.deepEqual(singleCalls(),[]);
  assert.match(panel('Baseline A').textContent,/Checked a-new/);assert.match(panel('Proposed B').textContent,/Checked b-new/);
  await click('Generate assessment, inputs and performance reports…');await click('Export portable A/B ZIP…');
  assert.deepEqual(issued.map(args=>[...args.slice(0,2),args.at(-1)]),[['a-new','b-new',false],['a-new','b-new',true]]);
  assert.deepEqual(calls.filter(([c])=>c==='energy_navigate_pair').map(([,args])=>[args.a,args.b]),[['a-new','b-new']]);
  const section=document.querySelector('[aria-label="Baseline/proposed design differences"]');
  assert.deepEqual([...section.querySelectorAll('li')].map(el=>el.textContent),differences);
  assert.equal(section.querySelector('script'),null);
  assert.equal(JSON.stringify(doc.project),originalBytes);
});

test('reopening Compare after a B edit preserves A, exposes explicit B history and restores Automatic on undo',async()=>{
  await setup();await click('model');
  doc.project=structuredClone(original);doc.project.energy.designs.B.model.zones[0].cooling_system.gross_rated_cop=4;doc.history.past=[original];
  await draw();await click('compare');
  assert.equal(pick('B').value,'__automatic__');assert.match(body(),/No current B snapshot.*historical/i);
  assert.match(panel('Baseline A').textContent,/Checked a-new/);assert.doesNotMatch(body(),/Facility energy savings|Checked b-new/);
  assert.deepEqual(singleCalls(),['a-new']);assert.equal(compareCalls().length,1);
  assert.doesNotMatch(body(),/Investigate retained results|Generate assessment, inputs and performance reports|Export portable A\/B ZIP/);
  await choose('B','b-old');assert.match(panel('Proposed B').textContent,/Checked b-old/);assert.match(panel('Proposed B').textContent,/Physical inputschanged/);assert.match(body(),/Facility energy savings/);
  await choose('B','__automatic__');await click('undo');
  assert.equal(pick('B').value,'__automatic__');assert.deepEqual(compareCalls().at(-1),['a-new','b-new']);
  assert.match(body(),/Facility energy savings/);assert.match(panel('Proposed B').textContent,/Checked b-new/);
});

test('explicit none and a missing explicit ID never substitute a snapshot',async()=>{
  await setup();await choose('A','');assert.deepEqual(singleCalls(),['b-new']);assert.doesNotMatch(body(),/Facility energy savings/);
  await choose('A','a-old');
  doc.project=structuredClone(original);doc.project.energy.runs=doc.project.energy.runs.filter(r=>r.id!=='a-old');await draw();
  assert.equal(pick('A').value,'a-old');assert.match(body(),/Unavailable retained snapshot a-old/);
  assert.doesNotMatch(body(),/Facility energy savings/);assert.match(panel('Proposed B').textContent,/Checked b-new/);
  assert.deepEqual(compareCalls(),[['a-new','b-new'],['a-old','b-new']]);
});

test('incompatible pair retains both verified assessments; an invalid seal never triggers fallback',async()=>{
  await setup();
  compare=args=>({incompatible:{baseline:makeCase(args.a,args.project),proposed:makeCase(args.b,args.project),reason:'Different weather inputs'}});
  await choose('B','b-old');assert.match(body(),/Different weather inputs/);assert.doesNotMatch(body(),/Facility energy savings/);
  assert.match(panel('Baseline A').textContent,/Checked a-new/);assert.match(panel('Proposed B').textContent,/Checked b-old/);
  compare=args=>({incompatible:{baseline:makeCase(args.a,args.project),proposed:makeCase('b-old',args.project),reason:'Wrong immutable seal'}});
  await choose('B','b-new');assert.match(body(),/does not bind/);assert.doesNotMatch(body(),/Checked b-old|Facility energy savings|Wrong immutable seal/);
  compare=args=>{const unassessed=validPair(args);delete unassessed.data.proposed.assessment;return unassessed;};
  await choose('B','b-old');assert.match(body(),/omits a selected run assessment/);
  assert.doesNotMatch(body(),/Investigate retained results|Generate assessment, inputs and performance reports|Export portable A\/B ZIP|Facility energy savings/);
  assert.deepEqual(singleCalls(),[]);
});

test('cancellation and late responses after switching B neither restore old savings nor retry',async()=>{
  await setup();const cancelled=gate();compare=()=>cancelled.promise;
  await choose('B','b-old');assert.doesNotMatch(body(),/Facility energy savings/);
  const cancel=document.querySelector('[aria-label="Cancel inspection: Checking both retained snapshots"]');assert.ok(cancel);
  await act(async()=>cancel.click());assert.match(body(),/cancelled/i);
  await act(async()=>cancelled.resolve(validPair({project:original,a:'a-new',b:'b-old'})));
  assert.doesNotMatch(body(),/Facility energy savings/);assert.deepEqual(compareCalls(),[['a-new','b-new'],['a-new','b-old']]);
  const late=gate();compare=()=>late.promise;await choose('B','b-new');await choose('B','b-old');
  assert.doesNotMatch(body(),/Checked b-new|Facility energy savings/);
  compare=args=>validPair(args,[]);await act(async()=>late.resolve(validPair({project:original,a:'a-new',b:'b-new'})));
  assert.match(body(),/No design differences were reported/);assert.match(panel('Proposed B').textContent,/Checked b-old/);
  assert.deepEqual(compareCalls().slice(2),[['a-new','b-new'],['a-new','b-old']]);assert.equal(cancels.length,2);assert.deepEqual(singleCalls(),[]);
});
test.after(async()=>{if(root)await act(()=>root.unmount());dom.window.close();});
