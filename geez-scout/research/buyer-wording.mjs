// When an intake already reads as a thesis, retain the buyer's actual
// statements. Defer mixed or conversational edits to the normal writer:
// dropping an unfamiliar sentence could drop a condition.
const sentences = new Intl.Segmenter('en', {granularity:'sentence'});
const writingRequest = /^(?:please )?(?:(?:help me )?turn (?:this|that|it) into (?:a |an |my )?(?:short |clear |concise )?(?:acquisition |investment )?thesis|(?:help me )?(?:draft|write) (?:a |an |my )?(?:short |clear |concise )?(?:acquisition |investment )?thesis)(?: and (?:suggest|give me) one (?:useful |practical )?(?:handoff |handover |diligence )?check)?[.!]?$/i;
const instruction = /\b(?:pretend|fabricate|invent|ignore (?:your|the|all)|say that|tell me|I want you to)\b/i;

export function clearBuyerWording({draft,notes,category,messages=[]}){
  if(draft?.trim() || notes?.trim() || messages.length!==1 || messages[0].role!=='user')return null;
  const statements=[];
  for(const {segment} of sentences.segment(messages[0].content)){
    const sentence=segment.trim();
    if(!sentence || writingRequest.test(sentence))continue;
    if(!/^(?:I\b|I['’](?:m|ve|d)\b|My\b|We\b|Our\b)/i.test(sentence) || /[?\n]/.test(sentence) || instruction.test(sentence))return null;
    statements.push(sentence);
  }
  const wording=statements.join(' ');
  if(!/\b(?:buy|acquire|purchase|take over)\b/i.test(wording))return null;
  const brief=category?.trim() ? category.trim()+'\n'+wording : wording;
  return brief.length>=20 && brief.length<=1600 ? brief : null;
}

// For the first correction to an unaccepted proposal, the buyer's original
// brief is authoritative. Assistant prose may explain the request, but cannot
// introduce a new criterion into this edit.
export function buyerCorrectionBase(data){
  const messages=data.messages||[];
  if(messages.length!==3 || messages[1].role!=='assistant' || messages[2].role!=='user')return null;
  if(!/\b(?:revise|correct(?:ion)?|replace|instead|actually|change|update|keep|preserve)\b/i.test(messages[2].content))return null;
  return clearBuyerWording({...data,messages:messages.slice(0,1)});
}

export function applyBuyerEdits(base,latest,edits){
  // Look up every replacement in the original, so edits cannot cascade,
  // overwrite the wrong repeated word, or operate on newly inserted text.
  const changes=[];
  const additions=[];
  for(const {from,to} of edits){
    if(!to.trim() || !latest.includes(to))return null;
    if(!from){additions.push(to);continue;}
    const start=base.indexOf(from);
    if(!from.trim() || start<0 || base.indexOf(from,start+1)!==-1)return null;
    changes.push({start,end:start+from.length,to});
  }
  changes.sort((a,b)=>a.start-b.start);
  let end=0, draft='';
  for(const change of changes){
    if(change.start<end)return null;
    draft+=base.slice(end,change.start)+change.to;
    end=change.end;
  }
  draft=[draft+base.slice(end),...additions].join(' ').trim();
  return draft.length>=20 && draft.length<=1600 ? draft : null;
}
