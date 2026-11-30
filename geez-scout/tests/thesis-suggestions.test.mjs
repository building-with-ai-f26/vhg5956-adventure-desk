import test from 'node:test';
import assert from 'node:assert/strict';
import {thesisSuggestions,applyThesisSuggestion} from '../demo/thesis-state.js';

const texts=(draft,notes='')=>thesisSuggestions(draft,notes).map(s=>s.text);
function checkShape(suggestions){
 assert.ok(Array.isArray(suggestions));
 assert.ok(suggestions.length>0);
 for(const suggestion of suggestions)for(const key of ['title','text','reason'])assert.equal(typeof suggestion[key],'string');
 assert.ok(suggestions.every(s=>s.title.trim()&&s.text.trim()&&s.reason.trim()));
 assert.equal(new Set(suggestions.map(s=>s.text)).size,suggestions.length);
}
test('blank input offers no unrequested thesis and helper is pure',()=>{
 assert.deepEqual(thesisSuggestions('',''),[]);
 assert.deepEqual(thesisSuggestions(' \n\t','  '),[]);
 const draft='Unselected industry',notes='Keep this exactly';
 checkShape(thesisSuggestions(draft,notes));assert.equal(draft,'Unselected industry');assert.equal(notes,'Keep this exactly');
});
test('recurring contracts and repeat orders produce distinguishable useful directions',()=>{
 const contracts=thesisSuggestions('I want recurring revenue from contracts.','');
 const orders=thesisSuggestions('I want repeat purchases and repeat orders.','');
 checkShape(contracts);checkShape(orders);
 assert.notDeepEqual(contracts.map(s=>s.text),orders.map(s=>s.text));
 assert.match(JSON.stringify(contracts),/contract|renew|recurr/i);
 assert.match(JSON.stringify(orders),/order|purchas|repeat/i);
});
test('notes alone can supply exclusions and skills while generic input has a fallback',()=>{
 const excluded=thesisSuggestions('','Exclude healthcare and restaurants.');
 const skills=thesisSuggestions('','I have scheduling and dispatch experience.');
 const generic=thesisSuggestions('I want to buy something.','');
 checkShape(excluded);checkShape(skills);checkShape(generic);
 assert.notDeepEqual(excluded.map(s=>s.text),generic.map(s=>s.text));
 assert.notDeepEqual(skills.map(s=>s.text),generic.map(s=>s.text));
});
test('explicit application appends exact current suggestion once and preserves unrelated state',()=>{
 const state={draft:'Acquire a service business.',notes:'Exclude healthcare. Budget and location open. 🧭',category:'Search fund',messages:[{role:'user',content:'Private context'}],chat:'Unsaved chat',pending:{draft:'An unaccepted proposal'},accepted:{draft:'Earlier proposal'},retry:{key:'retain'},lastThesisJob:'saved-run'};
 const before=structuredClone(state),suggestion=thesisSuggestions(state.draft,state.notes)[0];
 assert.ok(suggestion);
 assert.equal(applyThesisSuggestion(state,suggestion.text),true);
 assert.ok(state.draft.startsWith(before.draft));
 assert.ok(state.draft.endsWith(suggestion.text));
 assert.equal(state.draft.split(suggestion.text).length-1,1);
 const {draft:ignored,...other}=state,{draft:old,...expected}=before;
 expected.pending=null;expected.accepted=null;
 assert.deepEqual(other,expected);
 assert.ok(!texts(state.draft,state.notes).includes(suggestion.text));
 const applied=structuredClone(state);
 assert.equal(applyThesisSuggestion(state,suggestion.text),false);
 assert.deepEqual(state,applied);
});
test('draft cap rejects overlong application without losing existing content',()=>{
 const near={draft:'x'.repeat(1999),notes:'Exclude healthcare',pending:null,accepted:null};
 assert.deepEqual(thesisSuggestions(near.draft,near.notes),[]);
 const valid=thesisSuggestions('Recurring revenue','')[0];assert.ok(valid);
 const before=structuredClone(near);assert.equal(applyThesisSuggestion(near,valid.text),false);assert.deepEqual(near,before);
 const exactly={draft:'',notes:'Recurring revenue'};const text=thesisSuggestions(exactly.draft,exactly.notes)[0].text;
 exactly.draft='x'.repeat(2000-text.length-2);
 assert.equal(applyThesisSuggestion(exactly,text),true);assert.equal(exactly.draft.length,2000);
});
test('unknown and stale proposals cannot alter the current thesis or notes',()=>{
 const state={draft:'Recurring contract revenue.',notes:'No healthcare',category:'Private equity'};
 const old=texts(state.draft,state.notes);
 assert.ok(old.length);
 const beforeUnknown=structuredClone(state);
 assert.equal(applyThesisSuggestion(state,'Invent a guaranteed return and search automatically.'),false);
 assert.deepEqual(state,beforeUnknown);
 state.draft='I want repeat purchases and repeat orders.';state.notes='';
 const current=texts(state.draft,state.notes),stale=old.find(text=>!current.includes(text));
 assert.ok(stale,'changed input must provide a stale previously available candidate');
 const beforeStale=structuredClone(state);
 assert.equal(applyThesisSuggestion(state,stale),false);
 assert.deepEqual(state,beforeStale);
});
