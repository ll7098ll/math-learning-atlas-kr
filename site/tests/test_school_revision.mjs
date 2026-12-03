import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {buildNetwork} from '../dist/modules/network-model.mjs';
import {layoutInternalNetwork} from '../dist/modules/internal-layout.mjs';
const dist=path.resolve(import.meta.dirname,'../dist');
const read=async p=>JSON.parse(await fs.readFile(path.join(dist,p),'utf8'));
globalThis.fetch=async raw=>({ok:true,json:()=>read(decodeURIComponent(String(raw).split('?')[0]))});
globalThis.window={};
const store=await import('../dist/modules/store.mjs');await store.initialize();
const catalog=store.catalog,flows=await store.conceptFlows(),connections=await store.connections();
assert.equal(catalog.meta.classroomManuscripts,435);
assert.equal(catalog.meta.analysisManuscripts,435);
const {renderConceptPathway}=await import('../dist/modules/concept-pathways.mjs');
const {flowOverview}=await import('../dist/modules/flows.mjs');
const {standardPage}=await import('../dist/modules/detail.mjs');
const {markdown}=await import('../dist/modules/ui.mjs');
const probabilityTable=markdown('| 질문 | 설명 |\n|---|---|\n| P(A\\|B) | P(B\\|A)와 구별 |');
assert(probabilityTable.includes('P(A|B)')&&probabilityTable.includes('P(B|A)'));
assert.equal((probabilityTable.match(/<td>/g)||[]).length,2,'conditional bars stay inside their table cells');
assert(!probabilityTable.includes('\\|'),'Markdown escape is not visible to the reader');
assert((await standardPage(new URLSearchParams({code:'6수04-04'}))).includes('P(A|B)'));
const index=await store.conceptPathwaysIndex();
let states=0;
for(const [scope,level,count] of [['e','초등학교',121],['m','중학교',60],['h','고등학교',254]]){
 const standards=catalog.standards.filter(s=>s.level===level);
 assert.equal(standards.length,count);
 const model=layoutInternalNetwork(buildNetwork({...catalog,standards},flows,connections));
 assert.equal(model.nodes.length,count);
 assert(model.edges.every(e=>model.byCode.has(e.from)&&model.byCode.has(e.to)));
 assert.equal(new Set(model.nodes.map(n=>n.x+','+n.y)).size,count,'school nodes do not overlap');
 for(const e of model.edges.filter(e=>['generalizes','requires_for_task'].includes(e.type)&&e.records.some(r=>r.review_state==='self_checked'))){
  const a=model.byCode.get(e.from),b=model.byCode.get(e.to);
  if(a.stage!==model.stages.length-1&&b.stage!==model.stages.length-1)assert(a.x<b.x,'authored direction controls rank');
 }
 globalThis.atlasSchoolScope=scope;const overview=await flowOverview(new URLSearchParams({scope,expanded:'all'}));for(const m of overview.matchAll(/data-standard="([^"]+)"/g))assert.equal(catalog.standards.find(s=>s.code===m[1]).level,level);
 for(const g of index.groups){
  const data=await store.conceptPathway(g.id),original=JSON.stringify(data);
  const html=renderConceptPathway(new URLSearchParams({concept:g.id,scope}),data,index);
  assert.equal(JSON.stringify(data),original,'render cannot mutate cached scope data');
  assert(!html.includes('undefined'));
  for(const match of html.matchAll(/data-cp-node="([^"]+)"/g))assert.equal(catalog.standards.find(s=>s.code===match[1]).level,level);
  states++;
 }
}
globalThis.atlasSchoolScope='all';
const coverage=[];
const classroomFields=['workedExample','question','expected','followup'];
const authored=new Map(['summary', ...classroomFields].map(field => [field,new Set()]));
const detailedFields=new Map([['reasoning',new Set()],['diagnosticInterpretation',new Set()]]);
for(const s of catalog.standards){
 const a=await store.detail(s.code);assert.equal(a.schemaVersion,2,s.code+' must be individually migrated');
 assert.equal(a.sections.length,12,s.code);assert.equal(new Set(a.sections.map(x=>x.id)).size,12);
 assert(a.sections.every(x=>x.body.trim()),s.code);
 assert.deepEqual(a.probes, a.probeObjects.map(probe =>
  ["question","expected","interpretation","followup"].map(field => probe[field] ?? "")), s.code + " diagnostic rows");
 assert.deepEqual(Object.keys(a.lessonManuscript).sort(),[...classroomFields].sort(),s.code);
 if(a.revision){
  assert.equal(a.lead,a.revision.summary,s.code);
  assert.deepEqual(a.lessonManuscript,a.revision.lessonManuscript,s.code);
 }
 assert(a.sections[1].body.includes(a.lead),s.code+' authored summary');
 for(const [field,section] of [['workedExample',2],['question',7],['expected',7],['followup',8]]){
  const value=a.lessonManuscript[field];
  assert(value.trim()&&a.sections[section].body.includes(value),s.code+' '+field);
  assert(!authored.get(field).has(value),s.code+' duplicate '+field);
  authored.get(field).add(value);
 }
 assert(!authored.get('summary').has(a.lead),s.code+' duplicate summary');
 authored.get('summary').add(a.lead);
 assert(a.probeObjects.every(probe=>probe.question!==a.lessonManuscript.question),s.code+' new primary question');
 const sections=new Map(a.sections.map(section=>[section.id,section.body]));
 for(const [field,section] of [['reasoning','mathematics'],['diagnosticInterpretation','diagnosis']]){
  const paragraph=a.analysisManuscript[field];
  assert(paragraph.trim() && sections.get(section).includes(paragraph),s.code+' '+field);
  assert(!detailedFields.get(field).has(paragraph),s.code+' duplicate '+field);
  detailedFields.get(field).add(paragraph);
 }
 for(const p of a.probeObjects){
  for(const value of [p.question,p.expected,p.interpretation,p.followup].filter(Boolean)){
   assert(sections.get('diagnosis').includes(value),s.code+' missing prior diagnostic material');
  }
 }
 const html=await standardPage(new URLSearchParams({code:s.code}));assert(!html.includes('undefined'));
 assert.equal((html.match(/class="reading-section"/g)||[]).length,12);
 assert(html.includes('개념이 성립하는 이유'));
 assert(html.includes('학생의 설명을 어떻게 읽을까'));
 assert(html.includes(s.statement.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')));
 coverage.push(s.code);
}
const factor=await store.detail('9수01-01');
assert(factor.markdown.includes('2²×3×5'));assert(!factor.markdown.includes('근호 안의 수'));
for(const code of ['9수03-06','9수03-08']){const a=await store.detail(code);assert(!JSON.stringify(a.paths).includes('옮겨 담기'));}
const originalCorpus=JSON.parse(await fs.readFile(path.resolve(dist,'../../data/relations.json'),'utf8'));
const originalIds=new Set(originalCorpus.relations.filter(r=>r.from.startsWith('standard:')&&r.to.startsWith('standard:')).map(r=>r.id));
const originalRelations=connections.relations.filter(r=>originalIds.has(r.id)&&r.from.startsWith('standard:')&&r.to.startsWith('standard:'));
assert.equal(originalRelations.length,1518,'all original records retained');assert.deepEqual(new Set(originalRelations.map(r=>r.id)),originalIds);
console.log(JSON.stringify({status:'pass',standards:coverage.length,classroomManuscripts:authored.get('summary').size,analysisManuscripts:detailedFields.get('reasoning').size,scopeConceptStates:states,sourceRelations:originalRelations.length,relations:connections.relations.length,checks:'school isolation, stable cache, unique placement, authored directions, full 12-section corpus, individual reasoning and diagnosis, original statements and question bank, specific regression cases'}));
