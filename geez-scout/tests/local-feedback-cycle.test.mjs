import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCAL_WRITER,LOCAL_CRITIC,LOCAL_VQA_SKILLS,localTask,buildFeedbackTask,localFeedbackCycle} from '../research/local-feedback-cycle.mjs';
import {simpleThesis,simpleThesisCycleTask,applyThesisEvidenceBoundary,describeUnchangedProposal} from '../research/simple-thesis.mjs';
import {simpleScout} from '../research/simple-scout.mjs';
import {readFileSync} from 'node:fs';
import {parseScoutDetail} from '../research/scout-sources.mjs';
const review=observation=>({claim_tested:'Injected transport fixture; no semantic qualification.',counterexample:observation,countercheck:'Injected evidence inspection, not actual model qualification.'});

test('a correction that the models leave out is not presented as new wording',async()=>{
 const draft='Acquire an existing business. Location is undecided.';
 const messages=[{role:'assistant',content:'Earlier reply about the business.',assistant_proposed_draft:draft},
  {role:'user',content:'Revise that to keep my option to run the company.'}];
 const modelReply='Ask the owner which responsibilities would transfer.';
 const caller=async(model)=>({value:model===LOCAL_CRITIC?{feedback:review('Keep the newly requested wording in the proposed draft.')}:{draft,reply:modelReply}});
 const result=await simpleThesis({messages},()=>{},{caller});
 assert.equal(result.proposal_unchanged,true);
 assert.match(result.reply,/wording is unchanged/);
 assert.equal(result.audit.final.reply,modelReply);
 assert.equal(result.draft,draft);
});

test('compare a working-thesis edit to the editor, and a chat reply to its previous proposal',()=>{
 const prior='Earlier proposal for a manufacturing company.';
 const draft='Acquire a service business in the city.';
 const value={draft,reply:'Check the seller handover responsibilities.'};
 const messages=[{role:'assistant',content:'A different proposal.',assistant_proposed_draft:prior}];
 const user=content=>({role:'user',content});
 assert.match(describeUnchangedProposal(value,{draft,messages:[...messages,user('Change the earlier proposal.')]}).reply,/matches your working thesis/);
 assert.equal(describeUnchangedProposal(value,{draft,messages:[...messages,user('Propose a concrete revision to my working thesis.')]}).proposal_unchanged,true);
 assert.equal(describeUnchangedProposal(value,{draft:'',messages:[user('Help me write a thesis.')]}),value);
 assert.equal(simpleThesisCycleTask({draft,messages}).schema.properties.reply.maxLength,650);
});
const schema={type:'object',additionalProperties:false,required:['draft'],properties:{draft:{type:'string'}}};
test('writer → other-model feedback → same-writer revision, with exact version binding',async()=>{const calls=[];let snapshot;const r=await localFeedbackCycle({input:{idea:'B2B'},schema,instructions:'Work',feedbackInstructions:'Critique'},{checkpoint:async s=>{snapshot=s;},caller:async(model,prompt,s)=>{calls.push(model);if(calls.length===1)return {value:{draft:'initial'}};if(calls.length===2){assert.ok(snapshot);assert.ok(prompt.includes(snapshot.initial_hash));assert.ok(prompt.includes('initial'));return {value:{feedback:review('Retain the B2B direction and include its exclusion.')}};}assert.ok(prompt.includes('Retain the B2B'));return {value:{draft:'revised'}};}});assert.deepEqual(calls,[LOCAL_WRITER,LOCAL_CRITIC,LOCAL_WRITER]);assert.equal(r.value.draft,'revised');assert.equal(r.process.approval,false);assert.equal(r.process.final_independently_rechecked,false);assert.equal(r.process.feedback_on_hash,snapshot.initial_hash);assert.notEqual(r.process.final_hash,snapshot.initial_hash);assert.equal(r.test_only,true);});
test('both runtime VQA skills are actually injected into the correct model calls',async()=>{let n=0;const r=await localFeedbackCycle({input:{},schema,instructions:'Work',feedbackInstructions:'Critique'},{caller:async(model,prompt)=>{n++;assert.ok(prompt.startsWith(model===LOCAL_WRITER?LOCAL_VQA_SKILLS.writer.text:LOCAL_VQA_SKILLS.critic.text));return {value:n===2?{feedback:review('Evidence-specific diagnostic feedback for the initial work.')}:{draft:n===1?'initial':'revised'}};}});assert.equal(n,3);assert.equal(r.process.writer_vqa_sha256,LOCAL_VQA_SKILLS.writer.sha256);assert.equal(r.process.critic_vqa_sha256,LOCAL_VQA_SKILLS.critic.sha256);assert.deepEqual(r.audit.traces.map(t=>t.local_vqa_skill_sha256),[LOCAL_VQA_SKILLS.writer.sha256,LOCAL_VQA_SKILLS.critic.sha256,LOCAL_VQA_SKILLS.writer.sha256]);});
test('failed initial persistence prevents critic call',async()=>{let n=0;await assert.rejects(localFeedbackCycle({input:{},schema,instructions:'',feedbackInstructions:''},{caller:async()=>{n++;return {value:{draft:'initial'}};},checkpoint:async()=>{throw Error('Storage failed');}}),/Storage/);assert.equal(n,1);});
test('failed final output is retained without a substitute answer',async()=>{let n=0;await assert.rejects(localFeedbackCycle({input:{},schema,instructions:'',feedbackInstructions:''},{caller:async()=>{if(++n===1)return {value:{draft:'initial'}};if(n===2)return {value:{feedback:review('Specific diagnostic feedback for the initial draft.')}};throw Object.assign(Error('Incomplete'),{raw:{done_reason:'length'}});}}),e=>e.audit.initial.draft==='initial'&&e.audit.feedback.includes('Specific')&&e.audit.failure.raw.done_reason==='length');});
test('blank thesis and research starts require no model or web calls',async()=>{const fail=async()=>{throw Error('Must not run');};assert.equal((await simpleThesis({},()=>{},{caller:fail})).model_calls,0);assert.equal((await simpleScout({},()=>{},{caller:fail,getIndex:fail,getDetails:fail})).model_calls,0);});
test('thesis final text comes from writer revision, with no self-approval',async()=>{let n=0;const r=await simpleThesis({messages:[{role:'user',content:'No healthcare'}]},()=>{},{caller:async()=>({value:++n===2?{feedback:review('The original exclusion must remain in the final brief.')}:{draft:'Approach open; exclude healthcare; location open.',reply:n===1?'Initial proposed wording to discuss.':'Revised conversational reply from the writer.'}})});assert.equal(r.reply,'Revised conversational reply from the writer.');assert.equal(r.model_calls,3);assert.equal(r.process.approval,false);});
test('initial content can be improved by feedback; final public value must meet the guard',async()=>{let n=0;const r=await localFeedbackCycle({input:{},schema,instructions:'',feedbackInstructions:'',validate:v=>assert.ok(v.draft.includes('exclusion'))},{caller:async()=>({value:++n===2?{feedback:review('Add the missing investor exclusion to the final draft.')}:{draft:n===1?'initial':'final with exclusion'}})});assert.equal(r.value.draft,'final with exclusion');});
const entry={id:'listing-42',title:'Technology Advisory Firm | Recurring Revenue',url:'https://listing.tworldnorthstar.com/technology-advisory-firm-recurring-revenue'};
const candidate=parseScoutDetail({html:readFileSync(new URL('./fixtures/northstar-technology-2026-11-14.html',import.meta.url),'utf8'),sha256:'fixture_metadata_not_a_live_receipt',accessed_at:'2026-11-14',bytes:55250},entry);
test('research uses the same writer/critic/revision flow and exact served source quotes',async()=>{const calls=[];let n=0;const r=await simpleScout({query:'Remote technology advisory with monthly commissions'},()=>{},{getIndex:async()=>({entries:[entry],coverage:'One captured actual-source protocol fixture.'}),getDetails:async()=>({results:[candidate],errors:[]}),caller:async(model,prompt,s)=>{calls.push(model);n++;return {value:s.properties.queries?{queries:[]}:s.properties.listing_ids?{listing_ids:[entry.id]}:s.properties.feedback?{feedback:review('Keep the actual remote and commission passages together.')}:{selections:[{candidate_id:entry.id,evidence_ids:n===3?['listing-42-e0']:['listing-42-e0','listing-42-e2'],operating_clue_ids:[]}]}};}});assert.deepEqual(calls,[LOCAL_WRITER,LOCAL_WRITER,LOCAL_WRITER,LOCAL_CRITIC,LOCAL_WRITER]);assert.equal(r.cards.length,1);assert.equal(r.cards[0].excerpts.length,2);assert.ok(r.cards[0].excerpts.every(e=>candidate.evidence.some(x=>x.id===e.id&&x.quote===e.quote)));assert.equal(r.cards[0].financial_fit,'unverified');assert.equal(r.cards[0].source.reported_financials.mrr,null);assert.equal(r.test_only,true);assert.equal(r.process.final_independently_rechecked,false);});
test('research cannot publish an unserved final quote even after feedback',async()=>{let n=0;await assert.rejects(simpleScout({query:'Remote advisory'},()=>{},{getIndex:async()=>({entries:[entry],coverage:'Fixture'}),getDetails:async()=>({results:[candidate],errors:[]}),caller:async(model,prompt,s)=>{n++;return {value:s.properties.queries?{queries:[]}:s.properties.listing_ids?{listing_ids:[entry.id]}:s.properties.feedback?{feedback:review('Keep the requested source quotes unchanged.')}:{selections:[{candidate_id:entry.id,evidence_ids:[n===5?'unserved':'listing-42-e0'],operating_clue_ids:[]}]}};}}),/unavailable choice/);});
test('listed businesses and operating-company prospects preserve distinct sale and financial states',async()=>{
 const prospect={id:'company-0',kind:'company_prospect',title:'Injected primary-site protocol control',url:'https://example.org',status:'sale_status_unknown',evidence:[{id:'company-0-e0',quote:'Injected primary-site passage for protocol testing, not a real company claim.'}],reported_financials:{revenue:null,mrr:null}};
 const r=await simpleScout({query:'Business activity; financial size unknown'},()=>{},{getIndex:async()=>({entries:[entry]}),getSearch:async()=>({entries:[{id:'company-0',title:prospect.title,url:prospect.url,kind:prospect.kind}]}),getDetails:async()=>({results:[candidate],errors:[]}),getCompanyDetails:async()=>({results:[prospect],errors:[]}),caller:async(_model,_prompt,s)=>({value:s.properties.queries?{queries:['generic public business activity']}:s.properties.listing_ids?{listing_ids:[entry.id,prospect.id]}:s.properties.feedback?{feedback:review('Injected diagnostic evidence; no semantic approval.')}:{selections:[{candidate_id:entry.id,evidence_ids:[candidate.evidence[0].id],operating_clue_ids:[]},{candidate_id:prospect.id,evidence_ids:[prospect.evidence[0].id],operating_clue_ids:[]}]}})});
 assert.equal(r.cards.length,2);assert.equal(r.cards[0].source.status,'advertised_availability_unconfirmed');assert.equal(r.cards[1].source.status,'sale_status_unknown');assert.equal(r.cards[1].source.reported_financials.revenue,null);assert.ok(r.cards.every(c=>c.financial_fit==='unverified'));assert.equal(r.test_only,true);
});

test('thesis feedback fields stay concise while scouting retains its existing limits',()=>{
 const thesis=simpleThesisCycleTask({draft:'User draft'});
 const thesisSpec=buildFeedbackTask({...thesis,initial:{draft:'Proposal'}});
 const defaultSpec=buildFeedbackTask({input:{},initial:{},instructions:'Work',feedbackInstructions:'Review'});
 for(const [spec,limit] of [[thesisSpec,320],[defaultSpec,1200]]){
  for(const field of Object.values(spec.schema.properties.feedback.properties))assert.equal(field.maxLength,limit);
 }
});
test('an extended critique can use only spare tokens in its normal context window',async()=>{
 const call=async(extraTokens)=>{
  const r=await localTask(LOCAL_CRITIC,'Check the evidence',schema,{
   predict:6144,extraTokens,caller:async()=>({value:{draft:'Response'}})
  });
  return r.trace;
 };
 const normal=await call(0),extended=await call(2048);
 assert.equal(extended.context,normal.context);
 assert.equal(extended.predict,Math.min(normal.predict+2048,normal.context-1024-Buffer.byteLength(normal.prompt)));
 assert.ok(extended.predict>=normal.predict);
});
test('thesis chat suppresses a claimed completed search and preserves legitimate criteria',()=>{
 const proposal={draft:'Buy a local B2B maintenance service. No residential contracts.',reply:"We have identified two businesses for sale. Example Fabricated Co is one."};
 const safe=applyThesisEvidenceBoundary(proposal);
 assert.equal(safe.draft,proposal.draft);
 assert.equal(safe.reply_origin,'service_evidence_boundary');
 assert.doesNotMatch(safe.reply,/Example Fabricated Co/);
 assert.match(safe.reply,/without searching/);
 assert.throws(()=>applyThesisEvidenceBoundary({...proposal,draft:'We located three companies for sale.'}));
 for(const reply of ['I have not identified a verified company.','I found your criteria clear.','Two optional directions are maintenance for retailers and repair for farms.']){
  const valid={draft:proposal.draft,reply};
  assert.equal(applyThesisEvidenceBoundary(valid),valid);
 }
});

test('Keep refining with no new text uses the last proposal and preserves the investor history',async()=>{
 const draft='I want to buy a print shop and retain its manager.';
 const messages=[{role:'user',content:draft},{role:'assistant',content:'Review this proposal.',assistant_proposed_draft:draft}];
 const task=simpleThesisCycleTask({draft:'',messages});
 assert.match(task.instructions,/selected Keep refining/);
 assert.deepEqual(task.input.messages,messages);
 assert.doesNotMatch(simpleThesisCycleTask({messages:[messages[0]]}).instructions,/selected Keep refining/);
 const reply='Ask the manager which responsibilities would transfer at closing.';
 const calls=[];
 const r=await simpleThesis({messages},()=>{},{caller:async(model,prompt,schema)=>{
  calls.push(model);
  return {value:schema.properties.feedback?{feedback:review('Keep the existing management preference.')}:{draft,reply}};
 }});
 assert.deepEqual(calls,[LOCAL_WRITER,LOCAL_CRITIC,LOCAL_WRITER]);
 assert.equal(r.proposal_unchanged,true);
 assert.equal(r.draft,draft);
 assert.ok(r.reply.includes(reply));
 assert.match(r.reply,/wording is unchanged/);
});
