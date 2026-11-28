import EvidenceInspection from './EvidenceInspection';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { useDocument } from '../workspace/useDocument';
import type { WeatherSource } from '../climate-types';
import type { EnergyReportCase, EnergyCasePresentation, EnergyReportData, EnergyReportPresentation, EnergyRows, ValidatedThermalModel, ReportCell, EnergyCalendar } from './types';
import { useEnergyRead } from './useEnergyRead';
import Assessment,{Cell,readable} from './EnergyAssessment';
import ThermalEditor from './ThermalEditor';
import GeometryAuthoring from './GeometryAuthoring';
import DesignProposal from './DesignProposal';
import DesignReports from './DesignReports';
import NewEnergyProject from './NewEnergyProject';
import EvidenceSettings from './EvidenceSettings';
import {selectedEnergyRun} from './actions.mjs';
import ThermalView,{type ThermalViewCommands} from './ThermalView';
import RunHistory from './RunHistory';
import DesignCopy from './DesignCopy';
import EnergyDependencySettings from './EnergyDependencySettings';
import {useEnergyDependencyPaths} from './energy-dependency-settings';

import EnergyInvestigation from './EnergyInvestigation';
import EnergySensitivity from './EnergySensitivity';
import EnergyCommandBar,{type EnergyCommand} from './EnergyCommandBar';
import {ENERGY_PANELS,defaultThermalWorkspacePresentation,type EnergyPanel,type ThermalScene} from './thermal-presentation';
import ThermalDifferences,{type ThermalInputDifferences} from './ThermalDifferences';
import EnergyPreflight from './EnergyPreflight';
import ProjectCapacity from './ProjectCapacity';
import {inspectorIdentity,inspectorRoute,type ThermalInspectorTarget} from './thermal-inspector-target';
import ReportWorkbench from './ReportWorkbench';
import ThermalInspectorResizer from './ThermalInspectorResizer';
import './energy.css';
import ReferenceWorkbench from '../reference/ReferenceWorkbench';
import ScopeRevisions from '../reference/ScopeRevisions';
import {useReferenceModel} from '../reference/useReferenceModel';
import {stageReferenceReportView} from '../reference/reference-drafts';
import {scopeReviewContextKey} from '../reference/scope-review-drafts';
import type {ScopeAssessment,ReferenceMeasurement,ReferenceReportViewCapture} from '../reference/types';
import {sameReferenceSelection,type ReferenceOccurrenceSelection} from '../reference/selection';

type Doc=ReturnType<typeof useDocument>;
type CaseResult={case:EnergyReportCase;presentation:EnergyCasePresentation};
type PairResult={data:EnergyReportData;presentation:EnergyReportPresentation;typed_comparison:ThermalInputDifferences};
type AssessedRun=Pick<EnergyReportCase,'run_id'|'record_sha256'|'assessment'>;
type IncompatiblePair={incompatible:{reason:string;baseline:AssessedRun;proposed:AssessedRun}};
function MonthlyChart({periods}:{periods:EnergyCasePresentation['monthly']}){
  const values=periods.map(p=>p.facility.state==='value'?p.facility.value:0),maximum=Math.max(1,...values);
  return <svg className="energy-chart" viewBox="0 0 720 180" role="img" aria-label="Monthly facility electricity, kWh"><line x1="15" x2="710" y1="150" y2="150" stroke="#a9bdb3"/>{periods.map((p,i)=><g key={i}><rect x={20+i*57} y={150-130*values[i]/maximum} width="34" height={130*values[i]/maximum} fill="#397c70"><title>{i+1}: {p.facility.state==='value'?`${p.facility.display} kWh`:p.facility.state}</title></rect><text x={37+i*57} y="168" textAnchor="middle">{i+1}</text></g>)}</svg>;
}
function Summary({result}:{result:CaseResult}){const p=result.presentation;return <><div className="energy-key-values"><div><small>Annual facility</small><strong><Cell cell={p.annual.facility}/></strong></div><div><small>Coincident ten-minute peak</small><strong><Cell cell={p.peak_kw}/></strong></div><div><small>Gross-area EUI</small><strong><Cell cell={p.gross_eui}/></strong></div><div><small>Building occupied unmet union</small><strong><Cell cell={p.building_comfort_union.unmet_percent}/></strong></div></div><MonthlyChart periods={p.monthly}/><table><caption>Disjoint end uses · each contribution is simultaneous at this case’s facility peak</caption><thead><tr><th>End use</th><th>Annual electricity</th><th>At coincident peak</th></tr></thead><tbody>{Object.entries(p.annual.end_uses).map(([k,v])=><tr key={k}><td>{readable(k)}</td><td><Cell cell={v}/></td><td><Cell cell={p.peak_end_uses_kw[k as keyof typeof p.peak_end_uses_kw]}/></td></tr>)}</tbody></table><p>Peak at {p.peak_timestamp.month}/{p.peak_timestamp.day}, local standard minutes {p.peak_timestamp.start_minute}–{p.peak_timestamp.end_minute}. <Cell cell={p.maximum_interval_reconciliation_residual}/> maximum interval reconciliation residual.</p><table><caption>Occupied cooling comfort</caption><thead><tr><th>Zone / union</th><th>Occupied</th><th>Unmet</th><th>Unmet share</th></tr></thead><tbody>{[...p.comfort,p.building_comfort_union].map((c,i)=><tr key={i}><td>{c.zone_id??'Building occupied union'}</td><td><Cell cell={c.occupied_hours}/></td><td><Cell cell={c.cooling_unmet_hours}/></td><td><Cell cell={c.unmet_percent}/></td></tr>)}</tbody></table><p>{result.case.totals.comfort_definition}</p><p>Emissions: <Cell cell={p.emissions}/></p><details><summary>Native diagnostics and meter boundaries</summary><p>{result.case.diagnostics.convergence_disclosure}</p><p>Warnings: {result.case.diagnostics.warning_count??'not retained'}; severe: {result.case.diagnostics.severe_count??'not retained'}.</p>{result.case.diagnostics.messages.map((m,i)=><p key={i}>{m}</p>)}{result.case.meter_ledger.entries.map(e=><p key={e.end_use}><strong>{readable(e.end_use)}:</strong> {e.boundary}</p>)}</details></>;}

export default function EnergyWorkspace({doc}:{doc:Doc}){
  const reference=useReferenceModel(doc.path,doc.project);
  const navigation=doc.thermalPresentation.value.workspace??defaultThermalWorkspacePresentation();
  const tab=navigation.panel;
  const setTab=(panel:EnergyPanel)=>doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),panel}}));
  const setInspectorTarget=(inspector:ThermalInspectorTarget|null)=>doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),inspector}}));
  const referenceAsset=doc.project?.architecture?.assets.find(asset=>asset.id===doc.project?.architecture?.active_asset_id);
  const referenceManifest=reference.overlay?.manifest;
  const savedReferenceSelection=navigation.reference_selection;
  const referenceInspection=navigation.reference_inspection??null;
  const inspectionScope=doc.referenceDrafts.draft?.document_id===doc.project?.id?doc.referenceDrafts.draft?.scope?.value??doc.project?.architecture?.scope:doc.project?.architecture?.scope;
  const setReferenceInspection=(selection:ReferenceOccurrenceSelection|null)=>{
    // A historical row is admitted by its exact scope binding, independently of
    // whether it exists in the active manifest. Never infer identity from labels.
    if(selection&&!((selection.revision_sha256===inspectionScope?.reference_revision_sha256&&inspectionScope.mappings.some(row=>row.occurrence_id===selection.occurrence_id))||(selection.revision_sha256===referenceAsset?.revision_sha256&&referenceManifest?.revision_sha256===selection.revision_sha256&&referenceManifest.occurrences.some(o=>o.id===selection.occurrence_id))))return;
    doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),reference_inspection:selection}}));
  };
  const referenceSelection=useMemo(()=>{
    if(!savedReferenceSelection||!referenceAsset||!referenceManifest||savedReferenceSelection.revision_sha256!==referenceAsset.revision_sha256||referenceManifest.revision_sha256!==referenceAsset.revision_sha256)return null;
    return referenceManifest.occurrences.some(o=>o.id===savedReferenceSelection.occurrence_id)?savedReferenceSelection.occurrence_id:null;
  },[referenceManifest,referenceAsset?.revision_sha256,savedReferenceSelection?.revision_sha256,savedReferenceSelection?.occurrence_id]);
  const setReferenceSelection=(id:string|null)=>{
    if(id&&(!referenceManifest||referenceManifest.revision_sha256!==referenceAsset?.revision_sha256||!referenceManifest.occurrences.some(o=>o.id===id)))return;
    doc.thermalPresentation.update(p=>{
      const workspace=p.workspace??defaultThermalWorkspacePresentation(),selection=id?{revision_sha256:referenceManifest!.revision_sha256,occurrence_id:id}:null;
      return {...p,...(id?{selected:null}:{}),workspace:{...workspace,...(id?{inspector:null}:{}),reference_selection:selection,reference_inspection:selection??(sameReferenceSelection(workspace.reference_inspection,workspace.reference_selection)?null:workspace.reference_inspection)}};
    });
  };
  // Loading is not deletion: retain a same-revision selection until its admitted
  // manifest arrives, while never exposing an unchecked or old occurrence.
  useEffect(()=>{if(savedReferenceSelection&&(!referenceAsset||savedReferenceSelection.revision_sha256!==referenceAsset.revision_sha256||referenceManifest?.revision_sha256===referenceAsset.revision_sha256&&!referenceSelection))doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),reference_selection:null}}));},[doc.thermalPresentation.key,referenceAsset?.revision_sha256,referenceManifest,savedReferenceSelection,referenceSelection]);
  useEffect(()=>{
    if(!referenceInspection)return;
    const historical=inspectionScope?.reference_revision_sha256===referenceInspection.revision_sha256&&inspectionScope.mappings.some(row=>row.occurrence_id===referenceInspection.occurrence_id);
    const active=referenceInspection.revision_sha256===referenceAsset?.revision_sha256;
    // Preserve same-revision state while the admitted manifest is loading.
    if(!historical&&(!active||referenceManifest?.revision_sha256===referenceInspection.revision_sha256&&!referenceManifest.occurrences.some(o=>o.id===referenceInspection.occurrence_id)))setReferenceInspection(null);
  },[doc.thermalPresentation.key,referenceInspection,inspectionScope,referenceAsset?.revision_sha256,referenceManifest]);
  const energy=doc.project?.energy,design=energy?.designs[doc.alternative as 'A'|'B'];
  const viewCommands=useRef<ThermalViewCommands|null>(null),pendingViewCommand=useRef<'fitModel'|'fitSelected'|null>(null);
  const onViewCommands=useCallback((commands:ThermalViewCommands|null)=>{viewCommands.current=commands;if(commands&&pendingViewCommand.current){const action=pendingViewCommand.current;pendingViewCommand.current=null;commands[action]();}},[]);
  const fitView=(action:'fitModel'|'fitSelected')=>{setTab('model');if(viewCommands.current)viewCommands.current[action]();else pendingViewCommand.current=action;};
  const installations=useEnergyDependencyPaths();const {engineDir:engine,typstDir:typst}=installations.paths;
  const [htmlOnly,setHtmlOnly]=useState(false),[reporting,setReporting]=useState(false);
  const a=navigation.energy_run_selection?.A,b=navigation.energy_run_selection?.B;
  const setRun=(design:'A'|'B',id:string|null|undefined)=>doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),energy_run_selection:{...p.workspace?.energy_run_selection,[design]:id}}}));
  const setA=(id:string)=>setRun('A',id||null),setB=(id:string)=>setRun('B',id||null);
  const [authoring,setAuthoring]=useState(false);
  const [proposalOpen,setProposalOpen]=useState(false);
  const [utility,setUtility]=useState<'settings'|'job'|null>(null);
  const settingsButton=useRef<HTMLButtonElement>(null),jobButton=useRef<HTMLButtonElement>(null),utilityPanel=useRef<HTMLDivElement>(null);
  const closeUtility=()=>{const target=utility==='settings'?settingsButton:jobButton;setUtility(null);target.current?.focus();};
  useEffect(()=>{if(utility)utilityPanel.current?.querySelector<HTMLElement>('input:not(:disabled),button:not(:disabled),[tabindex="0"]')?.focus();},[utility]);
  const openAuthoring=async()=>{if(await doc.energyDrafts.beforeAction('opening geometry'))setAuthoring(true);};
  const openProposal=async()=>{if(await doc.energyDrafts.beforeAction('opening a design proposal'))setProposalOpen(true);};
  const [importCalendar,setImportCalendar]=useState<EnergyCalendar>({start_weekday:'monday',holidays:[],utc_offset_minutes:0}),[weatherProfile,setWeatherProfile]=useState<'explicit_fields_v1'|'dry_envelope_v1'>('explicit_fields_v1');
  const [weatherOpen,setWeatherOpen]=useState(false),[weatherFile,setWeatherFile]=useState(''),[applyLocation,setApplyLocation]=useState(false),[source,setSource]=useState<WeatherSource>({citation:'',source_url:null,license:'',rights_note:'',synthetic_non_climatic:false});
  useEffect(()=>{setWeatherOpen(false);setUtility(null);},[doc.documentId]);
  const defaults=useEnergyRead<Record<string,string>>('energy_default_runs',doc.project&&doc.path&&energy?{path:doc.path,project:doc.project}:null);
  const all=energy?.runs??[],aId=selectedEnergyRun(all,a,defaults.value,'A'),bId=selectedEnergyRun(all,b,defaults.value,'B');
  const runId=doc.alternative==='A'?aId:bId;
  const validation=useEnergyRead<ValidatedThermalModel>('energy_validate',design?{model:design.model,calendar:design.study?.calendar??{start_weekday:'monday',holidays:[],utc_offset_minutes:0}}:null);
  // A single explicit side can resolve while the other side's Automatic
  // selection is still pending. Wait for that selection before choosing a read.
  const waitingForDefaults=defaults.loading&&(a===undefined||b===undefined);
  const singleCompareId=tab==='compare'&&!waitingForDefaults&&Boolean(aId)!==Boolean(bId)?aId||bId:'';
  const resultId=['results','series'].includes(tab)?runId:singleCompareId;
  const result=useEnergyRead<CaseResult>('energy_result',doc.project&&doc.path&&resultId?{path:doc.path,project:doc.project,runId:resultId}:null);
  const scene=useEnergyRead<ThermalScene>('energy_scene',design?{model:design.model,calendar:design.study?.calendar??energy?.workbench?.calendars[doc.alternative]??{start_weekday:'monday',holidays:[],utc_offset_minutes:0}}:null);
  const pair=useEnergyRead<PairResult|IncompatiblePair>('energy_compare',tab==='compare'&&doc.project&&doc.path&&aId&&bId?{path:doc.path,project:doc.project,a:aId,b:bId}:null);
  const comparison=pair.value&&'data' in pair.value?pair.value:null;
  const incompatible=pair.value&&'incompatible' in pair.value?pair.value.incompatible:null;
  const assessed=comparison?.data??incompatible;
  const baselineAssessment=assessed?.baseline.assessment??(singleCompareId===aId?result.value?.case.assessment:undefined);
  const proposedAssessment=assessed?.proposed.assessment??(singleCompareId===bId?result.value?.case.assessment:undefined);
  const disabled=doc.busy||doc.running||doc.pending||doc.energyAuthoringOpen||Boolean(doc.energyDrafts?.guard)||Boolean(doc.referenceDrafts?.guard)||Boolean(doc.scopeReviewDrafts?.guard);
  const draft=doc.energyDrafts?.get(doc.alternative);
  const stageReportView=async(capture:ReferenceReportViewCapture)=>{
    if(disabled||!reference.overlay||!reference.context||!doc.project)return false;
    try{
      const review=doc.scopeReviewDrafts.draft;
      if(review){
        if(doc.scopeReviewDrafts.applying||review.document_id!==doc.project.id||review.design_id!==doc.alternative||review.context_key!==scopeReviewContextKey(doc.path,doc.project,doc.alternative))throw Error('The pending scope review no longer matches this document, design or accepted inputs. Resolve it and prepare a current review before capturing a report view. Existing drafts are unchanged.');
        const editableVersion=(review.schema_version==='greenlens.scope-review-draft.v2'&&review.plan.schema_version==='greenlens.scope-carry-forward.v2')||(review.schema_version==='greenlens.scope-review-draft.v3'&&review.plan.schema_version==='greenlens.scope-carry-forward.v3');
        if(!editableVersion||!review.candidate)throw Error('This historical review has no editable candidate. Resolve it and prepare an editable scope review before capturing a report view. Existing drafts are unchanged.');
        // Candidate and ordinary authoring drafts are separate transactions.
        // Adding a view invalidates the candidate's last Rust review; acceptance
        // still requires a new exact plan and explicit review decisions.
        const next=stageReferenceReportView(doc.project.id,{schema_version:'greenlens.reference-workbench-draft.v1',document_id:doc.project.id,import:null,scope:review.candidate},null,reference.overlay.manifest,reference.context,doc.alternative,capture);
        doc.scopeReviewDrafts.updateCandidate(next.scope!);
        doc.setMessage('Report view added to the carry-forward candidate. Choose Review edited candidate in Rust before accepting the revision. Ordinary scope drafts are unchanged.');
      }else{
        const next=stageReferenceReportView(doc.project.id,doc.referenceDrafts.draft,doc.project.architecture?.scope??null,reference.overlay.manifest,reference.context,doc.alternative,capture);
        doc.referenceDrafts.update(next);doc.setMessage('Report view added to scope draft. Review in Rust and save accepted scope before export.');
      }
      setTab('reference');return true;
    }
    catch(error){doc.setError(String(error));return false;}
  };
  const inspectorTarget=navigation.inspector;
  // Reconcile retained targets on document/design entry or accepted model change.
  // An explicit absent preflight link may still show its actionable warning in
  // this mount; navigation alone never substitutes another object for that link.
  useEffect(()=>{if(design&&navigation.inspector&&!inspectorRoute(design.model,navigation.inspector).exists)doc.thermalPresentation.update(p=>({...p,selected:null,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),inspector:null}}));},[doc.thermalPresentation.key,design?.model]);
  const targetZone=inspectorTarget&&design?inspectorRoute(draft?.structured.model??design.model,inspectorTarget).zoneId:null;
  const zoneId=targetZone??design?.model.zones[0]?.id??'';
  const showObject=(target:ThermalInspectorTarget)=>{
    const model=draft?.structured.model??design?.model;if(!model)return;
    const route=inspectorRoute(model,target);
    doc.energyDrafts.update(doc.alternative,old=>({...old,section:route.section}));
    const identity=inspectorIdentity(target),visible=scene.value?.objects.find(object=>{const candidate=inspectorIdentity({object,field_path:''});return candidate.kind===identity.kind&&candidate.id===identity.id&&(target.object.zone_id===null||object.zone_id===target.object.zone_id);});
    doc.thermalPresentation.update(old=>({...old,selected:visible?.id??null,workspace:{...(old.workspace??defaultThermalWorkspacePresentation()),panel:'model',inspector:target,reference_selection:null}}));
  };
  useEffect(()=>{if(!inspectorTarget){const selected=scene.value?.objects.find(object=>object.id===doc.thermalPresentation.value.selected);if(selected)setInspectorTarget({object:{kind:selected.kind,id:selected.id,zone_id:selected.zone_id},field_path:''});}},[doc.documentId,doc.alternative,scene.value]);
  const commands:EnergyCommand[]=[
    {name:'NewEnergy',description:'Create a supported thermal building',run:()=>doc.replace('New Energy')},{name:'Open',description:'Open a portable document',run:()=>doc.replace('Open')},{name:'Save',description:'Resolve drafts and save',run:()=>doc.save()},{name:'SaveAs',description:'Save a complete portable copy',run:()=>doc.saveAs()},
    {name:'Undo',description:'Undo one accepted edit',disabled:disabled?'Finish the current operation':!doc.history.past.length?'No accepted edit to undo':undefined,run:()=>doc.traverse('undo')},{name:'Redo',description:'Redo one accepted edit',disabled:disabled?'Finish the current operation':!doc.history.future.length?'No edit to redo':undefined,run:()=>doc.traverse('redo')},
    {name:'Geometry',description:'Add, duplicate, remove, resize or assign supported geometry',disabled:disabled||doc.energyLocked?'Finish the current operation and unlock thermal inputs':undefined,run:async()=>{setTab('model');await openAuthoring();}},
    ...(['top','front','right','perspective'] as const).map(view=>({name:view,description:'Activate and maximize '+view+' view',run:()=>{setTab('model');doc.thermalPresentation.update(p=>({...p,active_view:view,maximized_view:view}));}})),
    {name:'FitModel',description:'Fit the active thermal camera to accepted geometry',run:()=>fitView('fitModel')},{name:'FitSelected',description:'Fit the active camera to the selected semantic object',disabled:!doc.thermalPresentation.value.selected?'Select a thermal object first':undefined,run:()=>fitView('fitSelected')},
    {name:'4View',description:'Restore four views with their cameras',run:()=>{setTab('model');doc.thermalPresentation.update(p=>({...p,maximized_view:null}));}},{name:'ResetLayout',description:'Reset panels without changing scientific inputs',run:()=>doc.thermalPresentation.resetLayout()},
    {name:'ShowAll',description:'Restore display visibility, never simulation inclusion',run:()=>doc.thermalPresentation.update(p=>({...p,hidden:[],isolated:null,layers:{surface:true,window:true,overhang:true,shading:true}}))},
    ...(['reference','results','series','history','designs','compare','weather','preflight','sensitivity','reports','evidence'] as const).map(panel=>({name:panel,description:'Open '+panel+' workspace',run:()=>setTab(panel)})),
    {name:'Readiness',description:'Check local EnergyPlus, Typst and fonts or change machine-local paths',run:()=>setUtility('settings')},{name:'JobLog',description:'Inspect current native job state and logs',run:()=>setUtility('job')},
    {name:'Run',description:'Resolve drafts, preflight and run annual EnergyPlus',disabled:disabled?'Finish current operation':!design?.study?'Import thermal weather first':undefined,run:()=>doc.startEnergy(engine)},{name:'Cancel',description:'Cancel and join the entire native process tree',disabled:!doc.running?'No active calculation':undefined,run:()=>doc.cancel()},
  ];
  const report=async(zip:boolean)=>{setReporting(true);try{return await doc.energyReport(aId,bId,typst,htmlOnly,zip);}finally{setReporting(false);}};
  if(!energy||!design)return <><section className="energy-empty"><h1>Building energy</h1><p>Work with one to eight thermal zones, explicit envelope layers, annual schedules and cooling-only DX systems. Reports use retained Rust evidence and disclose qualification separately.</p><button className="primary" disabled={doc.busy||doc.running} onClick={()=>void doc.replace('New Energy')}>New thermal project…</button><button disabled={doc.busy||doc.running} onClick={()=>void doc.replace('Energy example')}>Open original four-zone example…</button><button disabled={doc.busy} onClick={()=>void doc.replace('Open')}>Open energy project…</button><p>The example is synthetic and uncalibrated. Creating it runs no engine.</p></section>{doc.energyNewOpen&&<NewEnergyProject doc={doc}/>}</>;
  return <section className="energy-workspace" aria-label="Building energy workspace"><div className="energy-toolbar">
    <div className="energy-toolbar-group" role="group" aria-label="Document"><button disabled={doc.busy} onClick={()=>void doc.replace('New Energy')}>New</button><button disabled={doc.busy} onClick={()=>void doc.replace('Open')}>Open</button><button disabled={doc.busy} onClick={()=>void doc.save()}>Save</button><button disabled={doc.busy} onClick={()=>void doc.saveAs()}>Save As</button><button disabled={doc.busy} onClick={()=>void doc.replace('Close')}>Close</button><button disabled={disabled||!doc.history.past.length} onClick={()=>void doc.traverse('undo')}>Undo</button><button disabled={disabled||!doc.history.future.length} onClick={()=>void doc.traverse('redo')}>Redo</button></div>
    <div className="energy-toolbar-group" role="group" aria-label="Design">{['A','B'].map(id=><button key={id} disabled={disabled} aria-pressed={doc.alternative===id} onClick={()=>doc.setAlternative(id)}>{id==='A'?'Baseline A':'Proposed B'}</button>)}</div>
    <div className="energy-toolbar-group" role="group" aria-label="Calculation"><button title="Prevent accepted thermal edits; display and inspection stay available" aria-pressed={doc.energyLocked} onClick={()=>doc.setEnergyLocked(!doc.energyLocked)}>{doc.energyLocked?'Unlock thermal inputs':'Lock thermal inputs'}</button><button className="primary" disabled={disabled||!design.study} onClick={()=>void doc.startEnergy(engine)}>Run annual EnergyPlus</button><button disabled={!doc.running&&!reporting} onClick={()=>void(reporting?invoke('energy_cancel_report'):doc.cancel())}>Cancel</button></div>
    <div className="energy-toolbar-group energy-utilities" role="group" aria-label="Readiness and job information"><button ref={settingsButton} aria-expanded={utility==='settings'} aria-controls="energy-local-settings" onClick={()=>setUtility(old=>old==='settings'?null:'settings')}>Readiness &amp; settings</button><button ref={jobButton} aria-expanded={utility==='job'} aria-controls="energy-current-job" onClick={()=>setUtility(old=>old==='job'?null:'job')}>Current job{doc.job?` · ${readable(doc.job.state)}`:''}</button>
      <div ref={utilityPanel} className="energy-utility-panel" hidden={!utility} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeUtility();}}}>
        <button className="energy-utility-close" aria-label="Close readiness or job panel" onClick={closeUtility}>Close panel</button>
        <div id="energy-local-settings" hidden={utility!=='settings'}><EnergyDependencySettings settings={installations} disabled={disabled}/></div>
        <section id="energy-current-job" hidden={utility!=='job'} aria-label="Current job log"><h3>Current job</h3><p role="status">{doc.job?.state??'No job'}</p><div className="energy-job-log" tabIndex={0} aria-label="Native job messages">{doc.job?.log.length?doc.job.log.map((m,i)=><p key={i}>{m}</p>):<p>No messages retained for the current job.</p>}</div></section>
      </div>
    </div>
  </div><nav className="energy-panel-tabs" aria-label="Energy workspaces">{ENERGY_PANELS.map(t=><button key={t} disabled={doc.energyAuthoringOpen} aria-pressed={tab===t} onClick={()=>setTab(t)}>{readable(t)}</button>)}</nav>
    <EnergyCommandBar commands={commands}/>{Boolean(doc.scopeReviewDrafts?.pending.length)&&<p role="status">Pending scope reviews: {doc.scopeReviewDrafts.pending.join(', ')}. These decisions are local drafts until explicitly accepted.</p>}<EvidenceInspection label="Finding compatible retained snapshots" read={defaults}/>{doc.energyDrafts?.warning&&<p role="alert">{doc.energyDrafts.warning}</p>}{Boolean(doc.energyDrafts?.pending.length)&&<p role="status">Unsaved local thermal drafts: {doc.energyDrafts.pending.join(', ')}. Apply is required before these edits become project inputs.</p>}{defaults.error&&<p role="alert">Automatic snapshot selection unavailable: {defaults.error}. Select a retained snapshot explicitly.</p>}<div className="energy-body">
    <div className="energy-content">{(tab==='model'||tab==='reference')?<><div className="energy-model-heading"><h2>{design.model.name}</h2><p>{design.model.zones.length} zones · {validation.value?.gross_floor_area_m2??'…'} m² gross area · accepted geometry</p><button disabled={disabled||doc.energyLocked} onClick={()=>void openAuthoring()}>Create / edit geometry…</button><button disabled={disabled||doc.energyLocked} onClick={()=>void openProposal()}>Propose a design change…</button></div><ThermalView onStageReportView={stageReportView} reportViews={doc.project?.architecture?.scope?.report_views?.filter(view=>view.design_id===doc.alternative)??[]} reportViewUnavailableReason={disabled?'Finish the current operation before staging a report view.':!reference.overlay||!reference.context?'Import and admit a reference before staging report views.':undefined} reference={reference.overlay} referenceOccurrenceId={referenceSelection} onReferenceSelect={setReferenceSelection} onReferenceMeasure={request=>invoke<ReferenceMeasurement>('reference_measure',{path:doc.path,project:doc.project,...request})} onCommandsReady={onViewCommands} scene={scene.value} presentation={doc.thermalPresentation} locks={energy.workbench?.locks[doc.alternative]??[]} disabled={disabled} onSelect={object=>{if(object)showObject({object:{kind:object.kind,id:object.id,zone_id:object.zone_id},field_path:''});else setInspectorTarget(null);}} onLocks={doc.setEnergyObjectLocks}/>{scene.error&&<p role="alert">{scene.error}</p>}{validation.error&&<p role="alert">{validation.error}</p>}<p className="energy-note">Accepted model geometry only; unapplied inspector drafts are not shown. Camera changes do not change scientific inputs.</p></>:<div className="energy-results">
      {['results','series'].includes(tab)&&<><label>Retained {doc.alternative} snapshot<select className="energy-run-select" value={runId} onChange={e=>doc.alternative==='A'?setA(e.target.value):setB(e.target.value)}><option value="">No retained snapshot</option>{all.filter(r=>r.alternative_id===doc.alternative).map(r=><option key={r.id} value={r.id}>{r.id}</option>)}</select></label><Assessment value={result.value?.case.assessment} label={doc.alternative==='A'?'Baseline A':'Proposed B'}/>{result.error&&<p role="alert">{result.error}</p>}<EvidenceInspection label="Checking retained evidence and current inputs" read={result}/>{!runId&&<p>Run this alternative to create an immutable snapshot.</p>}{result.value&&(tab==='results'?<Summary result={result.value}/>:<EnergyInvestigation path={doc.path} project={doc.project!} runId={runId}/>)}</>}
      {tab==='compare'&&<><h2>Retained A/B comparison</h2>
        {(['A','B'] as const).map(id=>{
          const selected=id==='A'?a:b,resolved=id==='A'?aId:bId;
          return <label key={id}>{id==='A'?'Baseline':'Proposed'}
            <select className="energy-run-select" value={selected===undefined?'__automatic__':selected??''} onChange={e=>setRun(id,e.target.value==='__automatic__'?undefined:e.target.value||null)}>
              <option value="__automatic__">Automatic — newest matching current snapshot</option>
              <option value="">No snapshot selected</option>
              {selected&&!resolved&&<option value={selected}>Unavailable retained snapshot {selected}</option>}
              {all.filter(r=>r.alternative_id===id).map(r=><option value={r.id} key={r.id}>{r.id}</option>)}
            </select>
            {selected===undefined&&defaults.value&&<span>{resolved?`Selected ${id} snapshot: ${resolved}`:`No current ${id} snapshot matches. Choose a retained snapshot to inspect historical evidence.`}</span>}
          </label>;
        })}
        {Boolean(a&&!aId||b&&!bId)&&<p role="alert">An explicitly selected retained snapshot is unavailable. No current run is substituted; choose another retained snapshot or Automatic.</p>}
        <div className="energy-pair-assessments">
          {baselineAssessment&&<Assessment value={baselineAssessment} label="Baseline A"/>}
          {proposedAssessment&&<Assessment value={proposedAssessment} label="Proposed B"/>}
        </div>
        {incompatible&&<p role="status">Comparison unavailable: {incompatible.reason}</p>}
        {(pair.error||result.error)&&<p role="alert">{pair.error||result.error}</p>}
        <EvidenceInspection label="Checking both retained snapshots" read={pair}/>
        <EvidenceInspection label={aId?'Checking baseline assessment':'Checking proposed assessment'} read={result}/>
        {comparison&&<><section aria-label="Baseline/proposed design differences"><h3>Baseline/proposed design differences</h3><p>Retained baseline A and proposed B snapshots.</p>{comparison.data.comparison.input_relation.differences.length?<ul>{comparison.data.comparison.input_relation.differences.map((difference,i)=><li key={i}>{difference}</li>)}</ul>:<p>No design differences were reported for the selected baseline/proposed snapshots.</p>}</section><p>Facility energy savings: <Cell cell={comparison.presentation.facility_energy_savings.absolute}/> · <Cell cell={comparison.presentation.facility_energy_savings.percent}/></p><p>Facility peak savings: <Cell cell={comparison.presentation.facility_peak_savings.absolute}/> · <Cell cell={comparison.presentation.facility_peak_savings.percent}/></p>{comparison.typed_comparison&&<ThermalDifferences data={comparison.typed_comparison}/>}<p>{comparison.data.comparison.lighting_service_equivalence}</p><EnergyInvestigation path={doc.path} project={doc.project!} runId={aId} baselineRunId={aId} proposedRunId={bId}/><table><thead><tr><th>End use</th><th>A</th><th>B</th><th>Energy difference</th><th>Own-peak contribution difference</th></tr></thead><tbody>{comparison.presentation.end_uses.map(r=><tr key={r.end_use}><td>{readable(r.end_use)}</td>{[r.baseline_kwh,r.proposed_kwh,r.energy_savings.absolute,r.demand_savings.absolute].map((c,i)=><td key={i}><Cell cell={c}/></td>)}</tr>)}</tbody></table><label className="energy-check"><input type="checkbox" checked={htmlOnly} onChange={e=>setHtmlOnly(e.target.checked)}/>Explicit HTML/CSV/JSON/SVG only (no PDF/PNG)</label><div className="energy-inline"><button disabled={disabled} onClick={()=>void report(false)}>Generate assessment, inputs and performance reports…</button><button disabled={disabled||htmlOnly||Boolean(doc.project?.report_issues?.issues.length)} onClick={()=>void report(true)}>Export portable A/B ZIP…</button></div></>}</>}
      {tab==='evidence'&&<EvidenceSettings doc={doc}/>}
      {tab==='designs'&&<DesignCopy doc={doc} disabled={disabled}/>}
      {tab==='history'&&<RunHistory path={doc.path} project={doc.project!} selected={{A:aId,B:bId}} disabled={disabled} onChoose={(alternative,id)=>{if(alternative==='A')setA(id);else setB(id);doc.thermalPresentation.updateDesign(alternative,p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),panel:'results',energy_run_selection:{...p.workspace?.energy_run_selection,[alternative]:id}}}));doc.setAlternative(alternative);}}/>}
      {tab==='sensitivity'&&<EnergySensitivity doc={doc} engineDir={engine} disabled={disabled}/>}
      {tab==='preflight'&&<><ProjectCapacity path={doc.path} project={doc.project} operation={{kind:'energy_run',alternative:doc.alternative}}/><EnergyPreflight project={doc.project!} alternative={doc.alternative} onObject={showObject}/></>}
      {tab==='reports'&&<><ProjectCapacity path={doc.path} project={doc.project} operation={{kind:'report_issue'}}/><label className="energy-check"><input type="checkbox" checked={htmlOnly} onChange={e=>setHtmlOnly(e.target.checked)}/>Explicit HTML/CSV/JSON/SVG only (no PDF/PNG)</label><ReportWorkbench issueControls={{documentInstance:doc.documentId,scopeId:navigation.report_scope_revision_sha256,onScopeChange:id=>doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),report_scope_revision_sha256:id}})),selectedId:navigation.report_issue_id,onSelect:id=>doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),report_issue_id:id}})),pending:doc.pendingReportIssues,onNavigate:setTab,onAction:async action=>{setReporting(true);try{return await doc.reportIssue(action,typst);}finally{setReporting(false);}}}} contentsProfile={navigation.report_contents_profile??'executive'} onContentsProfileChange={profile=>doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),report_contents_profile:profile}}))} path={doc.path} project={doc.project} a={aId} b={bId} typstDir={typst} htmlOnly={htmlOnly} disabled={disabled} completedOutput={doc.latestReport} onGenerate={report} onOpen={file=>invoke('energy_open_report',file)}/><DesignReports declaration={doc.designReportDrafts} key={doc.documentId} path={doc.path} project={doc.project} a={aId} b={bId} htmlOnly={htmlOnly} disabled={disabled} pending={doc.pendingDesignReports} onSelectPair={()=>setTab('compare')} onEditScope={()=>setTab('reference')} onAction={async action=>{setReporting(true);try{return await doc.designReport(action,typst);}finally{setReporting(false);}}}/></>}
      {tab==='weather'&&<><h2>Thermal weather and calendar</h2><p>8760 non-leap hourly EPW records, explicit thermal fields, fixed local standard time. Missing thermal fields are rejected, not inferred from daylight data.</p><pre>{JSON.stringify(design.study,null,2)}</pre><button disabled={disabled} onClick={()=>{if(!weatherOpen)setImportCalendar(structuredClone(design.study?.calendar??energy.workbench?.calendars[doc.alternative]??{start_weekday:'monday',holidays:[],utc_offset_minutes:0}));setWeatherOpen(!weatherOpen);}}>Import licensed EPW…</button>{weatherOpen&&<fieldset disabled={disabled||doc.energyLocked}><p>Import explicitly assigns this weather and calendar to both designs; review the effects before applying.</p><label>Weather admission<select value={weatherProfile} onChange={e=>setWeatherProfile(e.target.value as typeof weatherProfile)}><option value="explicit_fields_v1">Explicit thermal fields v1 · original strict policy</option><option value="dry_envelope_v1">Dry envelope v1 · explicit rain/snow-disabled topology</option></select></label>{weatherProfile==='dry_envelope_v1'&&<p role="status">Separate unassessed method: retains original missing albedo/precipitation tokens, uses declared 0.2 ground reflectance and disables rain/snow. Other required fields remain strict. It does not qualify nonconstant coil curves or repair old evidence.</p>}<label>January 1 weekday<select value={importCalendar.start_weekday} onChange={e=>setImportCalendar(c=>({...c,start_weekday:e.target.value as EnergyCalendar['start_weekday']}))}>{['monday','tuesday','wednesday','thursday','friday','saturday','sunday'].map(d=><option key={d}>{d}</option>)}</select></label><label>Fixed UTC offset (minutes)<input type="number" step="15" min="-720" max="840" value={importCalendar.utc_offset_minutes} onChange={e=>setImportCalendar(c=>({...c,utc_offset_minutes:e.target.valueAsNumber}))}/></label><p>Existing explicit holidays: {importCalendar.holidays.map(d=>`${d.month}/${d.day}`).join(', ')||'none'}. After import, edit complete holiday profiles in Properties → site and schedules.</p><label>EPW file<div className="energy-inline"><input value={weatherFile} readOnly/><button onClick={()=>void invoke<string|null>('dialog_import_epw',{initialPath:doc.path||null}).then(p=>{if(p)setWeatherFile(p);}).catch(doc.setError)}>Choose…</button></div></label>{(['citation','source_url','license','rights_note'] as const).map(field=><label key={field}>{readable(field)}<input value={source[field]??''} onChange={e=>setSource(s=>({...s,[field]:e.target.value||null}))}/></label>)}<label className="energy-check"><input type="checkbox" checked={source.synthetic_non_climatic} onChange={e=>setSource(s=>({...s,synthetic_non_climatic:e.target.checked}))}/>Synthetic, non-climatic data</label><label className="energy-check"><input type="checkbox" checked={applyLocation} onChange={e=>setApplyLocation(e.target.checked)}/>Explicitly set both model sites from this weather; calendar UTC offset must already match</label><button disabled={!weatherFile} onClick={()=>void doc.importEnergyWeather(weatherFile,source,importCalendar,applyLocation,weatherProfile)}>Validate original bytes and import for A/B</button></fieldset>}<p>Edit the start weekday, holidays and UTC offset in Properties → site before import; no operating-system timezone or silent location override is used.</p></>}
    </div>}</div>{tab==='reference'&&doc.project&&<><ThermalInspectorResizer presentation={doc.thermalPresentation}/><aside className="energy-inspector" style={{width:doc.thermalPresentation.value.inspector_width,flexShrink:0}}>{reference.error&&<p role="alert">{reference.error}</p>}<ProjectCapacity path={doc.path} project={doc.project} operation={{kind:'import_reference'}}/><ScopeRevisions doc={doc} reference={reference.overlay?.manifest??null} context={reference.context} selectedRevision={navigation.scope_revision_sha256} onSelectRevision={id=>doc.thermalPresentation.update(p=>({...p,workspace:{...(p.workspace??defaultThermalWorkspacePresentation()),scope_revision_sha256:id}}))} disabled={disabled}/><ReferenceWorkbench documentId={doc.project.id} reference={reference.overlay?.manifest??null} scope={doc.project.architecture?.scope??null} assessment={reference.assessment} context={reference.context} draft={doc.referenceDrafts.draft} onDraftChange={value=>value?doc.referenceDrafts.update(value):doc.referenceDrafts.discard()} onConsumeDraft={doc.referenceDrafts.consume} activeOccurrenceId={referenceSelection} inspectedOccurrence={referenceInspection} onInspectOccurrence={setReferenceInspection} onSelectOccurrence={setReferenceSelection} onFrameSelected={()=>viewCommands.current?.fitSelected()} onImport={doc.importReference} onAssess={scope=>invoke<ScopeAssessment>('reference_scope_assess',{path:doc.path,project:doc.project,scope})} onSaveScope={doc.commitReferenceScope} onClearScope={()=>doc.commitReferenceScope(null)} importProgress={doc.referenceProgress} onCancelImport={()=>void doc.cancelReferenceImport()} disabled={disabled}/></aside></>}{tab==='model'&&draft&&<><ThermalInspectorResizer presentation={doc.thermalPresentation}/><aside className="energy-inspector" style={{width:doc.thermalPresentation.value.inspector_width,flexShrink:0}}><ThermalEditor key={`${doc.documentId}:${doc.alternative}`} entry={draft!} target={inspectorTarget} zoneId={zoneId} disabled={disabled||doc.energyLocked} onChange={change=>doc.energyDrafts.update(doc.alternative,change)} onApply={()=>doc.energyDrafts.apply(doc.alternative)} onDiscard={()=>doc.energyDrafts.discard(doc.alternative)}/></aside></>}</div>
    {proposalOpen&&<DesignProposal project={doc.project!} selectedZone={zoneId} selectedTarget={inspectorTarget} onCommit={doc.commitEnergyProposal} onClose={()=>setProposalOpen(false)} onActivityChange={doc.setEnergyAuthoringOpen} registerLifecycle={doc.registerEnergyAuthoringLifecycle}/>}
    {authoring&&<GeometryAuthoring project={doc.project!} alternative={doc.alternative} selectedZone={zoneId} onCommit={doc.commitEnergyTransaction} onClose={()=>setAuthoring(false)} onActivityChange={doc.setEnergyAuthoringOpen} registerLifecycle={doc.registerEnergyAuthoringLifecycle}/>}
    {doc.energyNewOpen&&<NewEnergyProject doc={doc}/>}
  </section>;
}
