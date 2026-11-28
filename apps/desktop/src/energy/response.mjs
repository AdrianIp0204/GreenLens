import {assertIssueInspection} from './report-issue-response.mjs';
import {assertDesignReportInspection} from './design-report-response.mjs';
function hasPanelAssessment({assessment}){
  const science=assessment?.scientific;
  if(!science||!Array.isArray(science.evidence_ids))return false;
  const fields=[
    assessment.execution,assessment.evidence_integrity,assessment.current_physical_inputs,
    assessment.current_processed_results,assessment.current_derived_results,science.status,
    science.reason,science.tested_scope,science.method?.method_id,science.method?.engine_version
  ];
  return fields.every(field=>typeof field==='string')&&science.evidence_ids.every(id=>typeof id==='string');
}
// Identity/IPC shape guards only. Rust computes and validates scientific values.
export function assertEnergyResponse(command,request,value){
  if(command==='design_report_inspect')return assertDesignReportInspection(request,value);
  if(command==='report_issue_inspect')return assertIssueInspection(request,value);
  if(command==='report_issue_product'){
    if(!['open','save_copy','reveal','preview','preview_pdf'].includes(request.action))throw Error('Unsupported product action.');
    const delivery=['open','save_copy','reveal'].includes(request.action);
    const preview=request.action==='preview_pdf'?value?.media_type==='application/pdf':['image/svg+xml','image/png'].includes(value?.media_type);
    const delivered=delivery&&value?.integrity==='verified'&&value?.viewer_display==='not_observed'&&(value.status==='cancelled'&&value.copy==='not_prepared'&&value.handoff==='not_requested'&&value.prepared===undefined||value.status==='prepared'&&value.copy==='verified'&&typeof value.prepared?.path==='string'&&value.prepared.sha256===value.sha256&&typeof value.prepared.reused==='boolean'&&Number.isSafeInteger(value.prepared.bytes)&&value.prepared.bytes>0&&value.prepared.bytes<=64*1024*1024&&['requested','failed','not_requested'].includes(value.handoff));
    if(!value||value.issue_id!==request.id||value.path!==request.product||typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||(delivery?!delivered:!preview)||'opened' in value)throw Error('Product response differs from the selected immutable issue.');
  }
  if(command==='energy_copy_design_preview'&&(!value||value.schema_version!=='greenlens.energy-design-copy-preview.v1'||value.source!==request.source||value.target!==request.target||value.source===value.target||!['A','B'].includes(value.source)||!['A','B'].includes(value.target)||typeof value.valid!=='boolean'||!/^[0-9a-f]{64}$/.test(value.preview_sha256)))throw new Error('Design copy preview does not bind the requested source, destination and reviewed identity.');
  if(command==='energy_sensitivity_inspect'){
    const reference=request.project?.energy?.workbench?.sensitivity?.find(r=>r.id===request.id);
    if(!reference||value?.reference?.id!==reference.id||value.reference.plan_sha256!==reference.plan_sha256||!Array.isArray(value?.plan?.slots)||value.plan.slots.length>4)throw new Error('Sensitivity response does not bind the selected immutable declaration.');
  }
  const summary=id=>request.project?.energy?.runs.find(r=>r.id===id);
  const caseMatches=(c,id)=>c?.run_id===id&&typeof c?.record_sha256==='string'&&c.record_sha256===summary(id)?.record_sha256;
  if(command==='energy_default_runs'&&(!value||typeof value!=='object'||Array.isArray(value)||Object.entries(value).some(([alternative,id])=>!['A','B'].includes(alternative)||summary(id)?.alternative_id!==alternative)))throw new Error('Automatic energy snapshot selection differs from the retained alternatives.');
  if(command==='energy_result'&&!caseMatches(value?.case,request.runId))throw new Error('Energy response does not bind the selected immutable run.');
  if(command==='energy_compare'){
    const cases=value?.incompatible??value?.data;
    if(!caseMatches(cases?.baseline,request.a)||!caseMatches(cases?.proposed,request.b))throw new Error('Energy comparison does not bind both selected immutable runs.');
    if(!hasPanelAssessment(cases.baseline)||!hasPanelAssessment(cases.proposed))throw new Error('Energy comparison omits a selected run assessment.');
    if(value.incompatible&&('data' in value||typeof cases.reason!=='string'||!cases.reason.trim()))throw new Error('Incomplete incompatible-pair assessment.');
  }
  if(command==='energy_rows'&&(value?.run_id!==request.runId||value.start!==request.start||!Array.isArray(value.rows)||value.rows.length>request.count||!value.series?.channels?.length||value.rows.some(row=>!Array.isArray(row)||row.length!==value.series.channels.length||row.some(v=>!Number.isFinite(v)))||!Array.isArray(value.demand_10min)||value.demand_10min.length>value.rows.length||value.demand_10min.some(r=>!Number.isFinite(r.facility_kw)||!r.end_uses_kw||Object.values(r.end_uses_kw).some(v=>!Number.isFinite(v))||!r.timestamp||!Number.isInteger(r.timestamp.interval_index)||r.timestamp.interval_index<0||r.timestamp.interval_index>=52560)))throw new Error('Energy interval response shape or snapshot differs.');
  return value;
}
