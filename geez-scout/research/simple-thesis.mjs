import {exclusive} from './models.mjs';
import {thesisInput} from './thesis.mjs';
import {localFeedbackCycle} from './local-feedback-cycle.mjs';
export const simpleThesisSchema={type:'object',additionalProperties:false,required:['draft','reply'],properties:{draft:{type:'string',minLength:20,maxLength:1600},reply:{type:'string',minLength:20,maxLength:700}}};
export function simpleThesisCycleTask(data,progress=()=>{}){
 const instructions=[
  'Return JSON with two strings, draft and reply.',
  'Draft a self-contained search brief on four lines: Approach; Interests/preferences; Hard conditions/exclusions; Open. Use the selected category for Approach. Leave unchosen dimensions open.',
  'Use the current working draft, notes and latest investor corrections. A previous assistant proposal is a suggestion until accepted. Remove a retracted condition entirely. If a former location or price is withdrawn, do not list it as an exclusion.',
  'Apply these distinctions in BOTH strings: preferred is optional; serving a segment does not mean serving it exclusively; investor experience describes the operator, not a chosen target activity. Do not add operating goals, financing or benefits the investor did not choose.',
  'Reply to what the investor actually asked. For a clear target, refine its activity or buyer. For an undecided target, suggest one or two optional directions in the reply only: name specific work and its buyer together. A sector name alone is too vague.',
  'If asked to improve a thesis, propose specific wording and explain what it clarifies. Keep new possibilities optional. Ask at most one optional question about a single decision; do not ask the investor to resolve something they expressly left open.',
  'This turn performs no company research. Decline any request to fabricate findings while preserving legitimate intent. No invented companies, links, availability, returns or financials. Staff, locations and plans do not establish revenue or MRR. State unknowns honestly.'
 ].join('\n');
 const feedbackInstructions=[
  'Compare the proposed draft AND reply with the actual input. Check the latest correction, preference vs requirement, investor skills vs target, and whether advice names useful work and buyers.',
  'Return one short sentence per field. Name the strongest specific mismatch (or a supported match), quote a few words, and check the original input once. Never quote entire instructions. Finish the three fields immediately after this check.'
 ].join('\n');
 return {input:data,schema:simpleThesisSchema,progress,feedbackFieldLimit:320,feedbackExtraTokens:2048,instructions,feedbackInstructions};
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
export async function simpleThesis(input={},progress=()=>{},options={}){
 const data={...thesisInput(input),notes:input.notes??''};
 if(typeof data.notes!=='string'||data.notes.length>10000||data.notes.includes('\0'))throw Error('Keep optional notes under 10,000 characters.');
 if(!data.draft.trim()&&!data.notes.trim()&&!data.messages.some(m=>m.role==='user'&&m.content.trim()))return {kind:'baseline_thesis',onboarding:true,model_calls:0};
 return exclusive(async()=>{
  const r=await localFeedbackCycle(simpleThesisCycleTask(data,progress),options);
  return {kind:'baseline_thesis',...applyThesisEvidenceBoundary(r.value),model_calls:r.model_calls,test_only:r.test_only,process:r.process,notice:'DeepSeek’s proposal, refined using Gemma’s feedback. Review or edit it before research; it is not investment approval.',audit:r.audit};
 });
}
