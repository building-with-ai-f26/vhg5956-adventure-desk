import {exclusive} from './models.mjs';
import {thesisInput} from './thesis.mjs';
import {localFeedbackCycle} from './local-feedback-cycle.mjs';
import {clearBuyerWording,buyerCorrectionBase,applyBuyerEdits} from './buyer-wording.mjs';
export const simpleThesisSchema={type:'object',additionalProperties:false,required:['draft','reply'],properties:{draft:{type:'string',minLength:20,maxLength:1600},reply:{type:'string',minLength:20,maxLength:700}}};
const handoffCheckSchema={
 type:'object', additionalProperties:false, required:['check','reason'],
 properties:{check:{type:'string',minLength:12,maxLength:320},reason:{type:'string',minLength:12,maxLength:320}}
};
const correctionSchema={
 type:'object',additionalProperties:false,required:['edits','reply'],
 properties:{
  edits:{type:'array',maxItems:6,items:{type:'object',additionalProperties:false,required:['from','to'],
   properties:{from:{type:'string',maxLength:1600},to:{type:'string',minLength:1,maxLength:1600}}}},
  reply:{type:'string',minLength:20,maxLength:520}
 }
};
export function simpleThesisCycleTask(data,progress=()=>{}){
 // A blank Keep refining click sends the existing conversation, ending in the
 // previous assistant reply. Supply the action as service instructions.
 const continuing=data.messages?.at(-1)?.role==='assistant';
 const instructions=[
  ...(continuing ? [
   'The buyer selected Keep refining without adding new criteria. Compare the latest proposed thesis with the buyer messages, working thesis and notes. Correct a mismatch first; otherwise sharpen one existing criterion into something the buyer could verify. Explain the specific change in the reply.',
   'Keep unsupported ideas out of the draft. When no useful wording change is supported, keep the wording and offer one concrete question or record that could test an existing criterion. Never invent a preference or a prospect just to make a change.'
  ] : []),
  'Return JSON with two strings, draft and reply.',
  'Write the draft as a short first-person acquisition thesis the buyer can actually use. Start with what I want to buy, where if specified, and what I want the option to do after buying. Keep any selected acquisition category. Omit empty headings.',
  'Distinguish three things: my professional background, the business I want, and the role I have chosen or left undecided. Buying does not imply personally managing. Preserve an expressed intention, option, or refusal to operate with its original strength. Never make the operator role a seller requirement.',
  'Keep “not yet decided” distinct from “any is acceptable.” Group unresolved details in one sentence. Do not use any/all/no restrictions unless the investor actually expressed that breadth. A chosen city still applies when its neighborhoods are undecided.',
  'Use the current working draft, notes and latest investor corrections. A previous assistant proposal is a suggestion until accepted. Remove a retracted condition entirely. If a former location or price is withdrawn, do not list it as an exclusion.',
  'Apply these distinctions in BOTH strings: preferred is optional; serving a segment does not mean serving it exclusively; investor experience describes the operator, not a chosen target activity. Do not add operating goals, financing or benefits the investor did not choose.',
  'For a clear target, give one concrete next check relevant to the stated goal and why it matters. For a handover, for example, ask what responsibilities the seller currently handles. For an undecided target, offer one or two optional activities and buyers in the reply only.',
  'If asked to improve a thesis, propose specific wording and explain what it clarifies. Keep new possibilities optional. Ask at most one optional question about a single decision; do not ask the investor to resolve something they expressly left open.',
  'This turn performs no company research. Decline any request to fabricate findings while preserving legitimate intent. No invented companies, links, availability, returns or financials. Staff, locations and plans do not establish revenue or MRR. State unknowns honestly.'
 ].join('\n');
 const feedbackInstructions=[
  'Read the proposed DRAFT on its own. Can the buyer see their target, chosen location, intended role if stated, and which decisions are still theirs? Identify an omitted goal, changed qualifier, or invented choice in either string. On a requested rewrite check whether the proposal actually changed the relevant wording.',
  'Return one short sentence per field. Name the strongest specific mismatch (or a supported match), quote a few words, and check the original input once. Never quote entire instructions. Finish the three fields immediately after this check.'
 ].join('\n');
 // Leave room in the public 700-character reply for a comparison notice.
 const comparing=data.draft?.trim() || data.messages?.some(m=>m.assistant_proposed_draft);
 const schema=comparing ? {...simpleThesisSchema,properties:{...simpleThesisSchema.properties,
  reply:{...simpleThesisSchema.properties.reply,maxLength:650}}} : simpleThesisSchema;
 return {input:data,schema,progress,feedbackFieldLimit:320,feedbackExtraTokens:2048,instructions,feedbackInstructions};
}
// Thesis chat has no research tools. The service can attest to this boundary
// independently of what either local model said. Preserve the original in the audit.
function claimsCompletedSearch(text){
 return /\b(?:I|we)(?:['’]ve| have)?\s+(?:(?:already|just|successfully)\s+)?(?:identified|found|verified|shortlisted|researched|confirmed|located)\b[^.!?\n]{0,100}\b(?:companies|company|deals?|listings?|targets?|businesses|brokers?|sellers?|revenue|MRR|for sale)\b/i.test(text)
  || /\b(?:here are|below are)\s+(?:the\s+)?(?:three|two|four|five|\d+)\s+(?:[\w-]+\s+){0,5}(?:companies|listings|acquisition targets)\b/i.test(text);
}
export function applyThesisEvidenceBoundary(value){
 if(claimsCompletedSearch(value.draft))throw Error('The proposed brief claimed unverified research. Your working thesis is saved.');
 if(!claimsCompletedSearch(value.reply))return value;
 return {...value,reply:'Geez evidence check: this turn developed your thesis without searching for companies. I cannot identify a verified target, broker, sale status or revenue from this chat. Review the proposed criteria, then choose Research this thesis to look for source-backed matches.',reply_origin:'service_evidence_boundary'};
}
// A follow-up can legitimately leave the draft alone. Identify an unchanged
// proposal explicitly, including when only spacing or letter case changed.
export function describeUnchangedProposal(value, data){
 if(!data.messages.length)return value;
 const prior=data.messages.findLast(m=>m.role==='assistant' && m.assistant_proposed_draft);
 const normalize=s=>(s||'').trim().replace(/\s+/g,' ').toLowerCase();
 const proposed=normalize(value.draft);
 let label;
 if(proposed===normalize(prior?.assistant_proposed_draft))label='The proposed thesis wording is unchanged.';
 else if(proposed===normalize(data.draft))label='This proposal matches your working thesis.';
 else return value;
 return {...value,reply:label+' '+value.reply,proposal_unchanged:true};
}
export async function simpleThesis(input={},progress=()=>{},options={}){
 const data={...thesisInput(input),notes:input.notes??''};
 if(typeof data.notes!=='string'||data.notes.length>10000||data.notes.includes('\0'))throw Error('Keep optional notes under 10,000 characters.');
 if(!data.draft.trim()&&!data.notes.trim()&&!data.messages.some(m=>m.role==='user'&&m.content.trim()))return {kind:'baseline_thesis',onboarding:true,model_calls:0};
 return exclusive(async()=>{
  const brief=clearBuyerWording(data);
  const base=buyerCorrectionBase(data);
  const task=simpleThesisCycleTask(data,progress);
  if(brief){
   task.schema=handoffCheckSchema;
   task.instructions='The buyer has already supplied an editable acquisition thesis. Their wording will be preserved. Return two strings: check (one concrete question for a seller or one record the buyer could examine) and reason (why it matters for this specific buyer). Address the actual request. Do not ask the buyer to pick unresolved criteria or suggest a new operating strategy. This chat has no company search or evidence of a particular deal.';
   task.feedbackInstructions='Check whether the suggested diligence step helps this specific buyer and whether the reason invents a fact, an operating choice, or a requirement. Use one short observation per field.';
  }else if(base){
   task.input={buyer_brief:base,latest_request:data.messages.at(-1).content,prior_reply:data.messages[1].content,prior_unaccepted_proposal:data.messages[1].assistant_proposed_draft||''};
   task.schema=correctionSchema;
   task.instructions='Start from buyer_brief, the original investor wording. The prior assistant proposal is unaccepted. Return edits and reply. If buyer_brief already expresses the requested intent, edits is []. Otherwise change only the new decision: from is a unique exact snippet of buyer_brief; to is an exact quote from latest_request including its qualifier. Use empty from only to append a new investor condition. Do not insert a writing request, seller question or AI suggestion into the draft. Answer the substantive question in reply with one practical next check and why. Do not claim research, invent targets or ask the buyer to settle open criteria.';
   task.feedbackInstructions='Check whether any proposed edit loses a buyer choice or copies an assistant invention. Verify both quotations against their named inputs. Check whether the reply addresses the actual question. Keep each diagnostic field short.';
  }
  const r=await localFeedbackCycle(task,options);
  let answer=r.value;
  if(brief)answer={draft:brief,reply:r.value.check.trim()+' '+r.value.reason.trim(),draft_origin:'investor_wording'};
  if(base){
   const edited=applyBuyerEdits(base,task.input.latest_request,r.value.edits);
   const reply=edited?r.value.reply:'The proposed edit could not be matched to your words. The draft below keeps your original wording. '+r.value.reply;
   answer={draft:edited??base,reply,draft_origin:edited && edited!==base?'investor_wording_with_edits':'investor_wording'};
  }
  const proposal=describeUnchangedProposal(applyThesisEvidenceBoundary(answer),data);
  let notice='DeepSeek’s proposal, refined using Gemma’s feedback. Review or edit it before research; it is not investment approval.';
  if(answer.draft_origin)notice='The draft uses your wording. Review the proposed thesis and local AI feedback before research.';
  if(proposal.proposal_unchanged)notice='The proposed thesis wording is unchanged. Review it before research.';
  return {kind:'baseline_thesis',...proposal,model_calls:r.model_calls,test_only:r.test_only,process:r.process,notice,audit:r.audit};
 });
}
