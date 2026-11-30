// State/handoff only: every thesis and criterion is authored by a local model or
// entered by the investor. This module does not invent investment strategy.
export function clearThesisProposal(state){state.pending=null;state.accepted=null;}
export function thesisConversationMessages(messages){
 return messages.map(m=>({role:m.role,content:m.content,...(m.role==='assistant'&&m.draft?{assistant_proposed_draft:m.draft}:{})}));
}
export function acceptThesisProposal(state){
 if(!state.pending?.draft)throw Error('Choose a completed thesis proposal first.');
 state.draft=state.pending.draft;
 state.accepted={draft:state.draft,originalNotes:state.notes,category:state.category};
 // Explicit acceptance folds prior notes into the self-contained AI brief.
 // Keeping superseded notes as active filters could reverse a user correction.
 // Original notes remain in the saved model job and this accepted-state receipt.
 state.notes='';
 state.pending=null;
}
export function thesisResearchRequest(state){
 const notes=state.notes||'';
 if(notes.length>10000)throw Error('The complete criteria and notes exceed the local request limit. Shorten the notes or edit the working thesis; nothing was discarded.');
 return {query:state.draft||'',notes,category:state.category||''};
}

// Optional editorial prompts. These describe evidence to seek; none asserts a company fact.
const thesisEdits=[
 {match:/\b(recurring|subscriptions?|renewals?|contracted revenue)\b/i,title:'Define recurring revenue',text:'When assessing recurring revenue, distinguish signed recurring contracts from repeat orders. Record which type the source supports and leave the mix open when undisclosed.',reason:'Repeat purchases and contracted revenue can look alike in a short company description.'},
 {match:/\b(repeat orders?|repeat purchases?|repeat customers?)\b/i,title:'Test repeat demand',text:'For repeat demand, look for evidence that the same buyers return. Record purchase frequency when disclosed and leave contract status open.',reason:'Repeat orders alone do not establish a subscription or a contract.'},
 {match:/\b(i know|my background|i have (?:[\w-]+ ){0,8}experience|experience in|i can handle|i understand)\b/i,title:'Separate your experience from the target',text:'Use my operating experience to assess where I can contribute. Only treat an activity as a target requirement when I explicitly choose it.',reason:'This keeps a skill you bring from narrowing which businesses qualify.'},
 {match:/\b(exclude|avoid|excluding|no healthcare|no hospitals|no franchises)\b/i,title:'Make exclusions testable',text:'Check each stated exclusion against the source description. Flag ambiguous cases for review before including them.',reason:'A vague description can hide a conflict with a hard exclusion.'},
 {match:/\b(customers?|b2b|business buyers|offices)\b/i,title:'Verify who buys',text:'For each prospect, identify the buyer and the service or product purchased. Keep the buyer unverified unless a source identifies them.',reason:'A buyer and a specific purchase give you a concrete way to compare prospects.'}
];
const generalEdit={title:'Define what a match would show',text:'For each possible match, cite one source passage connecting its actual work to my thesis and identify one important fact still to verify.',reason:'A reviewer can check why a prospect belongs and what diligence remains.'};
export function thesisSuggestions(draft='',notes=''){
 const input=(draft+'\n'+notes).trim();
 if(!input)return [];
 const original=input.split('\n').filter(line=>![...thesisEdits,generalEdit].some(edit=>line.trim()===edit.text)).join('\n');
 const candidates=thesisEdits.filter(edit=>edit.match.test(original));
 return [...candidates,generalEdit].filter(edit=>!input.includes(edit.text) && draft.length+(draft ? (draft.endsWith('\n') ? 1 : 2) : 0)+edit.text.length<=2000).slice(0,3).map(({title,text,reason})=>({title,text,reason}));
}
export function applyThesisSuggestion(state,text){
 if(!thesisSuggestions(state.draft,state.notes).some(edit=>edit.text===text))return false;
 const next=state.draft?state.draft+(state.draft.endsWith('\n')?'\n':'\n\n')+text:text;
 state.draft=next;
 clearThesisProposal(state);
 return true;
}
