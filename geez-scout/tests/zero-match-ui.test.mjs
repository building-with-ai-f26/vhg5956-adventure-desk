import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Runs the real render/handler with a deliberately small DOM fixture. This is
// functional UI logic evidence, not browser layout or live inference evidence.
const path=process.env.GEEZ_UI_TEST_SOURCE || new URL('../demo/thesis-app.js',import.meta.url);
const source=readFileSync(path,'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^init\(\);\r?$/m,'');
const draft='CURRENT <office> thesis — NJ 🧭';
function fixture(status='completed',result={kind:'source_preview',cards:[],coverage:'Bounded <coverage>',notice:'Unverified'}){
 const nodes=new Map(),calls=[];
 function node(id){let html='';return {id,value:'',disabled:false,textContent:'',get innerHTML(){return html;},set innerHTML(value){html=value;if(id==='output'){for(const key of [...nodes.keys()])if(key.startsWith('output:'))nodes.delete(key);for(const match of value.matchAll(/id="([^"]+)"/g))nodes.set('output:'+match[1],node(match[1]));}},focus(){calls.push(['focus',id]);},scrollIntoView(options){calls.push(['scroll',id,options]);}};}
 for(const id of ['app','output','idea','notes','category','chat-message','chat-status','error'])nodes.set(id,node(id));
 nodes.get('idea').value=draft;
 const state={draft,notes:'Exclude healthcare',category:'Search fund',chat:'Unsaved chat',messages:[{role:'user',content:'Keep exclusions'}],pending:{draft:'Unaccepted proposal'},accepted:{draft:'Earlier accepted'},lastThesisJob:'old',retry:{key:'keep'}};
 const job={id:'saved-run',status,kind:'research',query:'SAVED <script>alert(1)</script>',notes:'Exclude <hospital>',created_at:Date.now(),error:'FAILED <network>',result};
 const context=vm.createContext({document:{querySelector:()=>nodes.get('app'),getElementById:id=>nodes.get('output:'+id)||nodes.get(id)||null,addEventListener(){}},window:{},track(){},trackOnce(){},mountReplayNotice(){},trackDeskPageView(){},fetch(){calls.push(['fetch']);throw Error('No network allowed in UI fixture');},setTimeout(){calls.push(['timer']);},clearTimeout(){},URLSearchParams,structuredClone,console,__state:state,__job:job});
 vm.runInContext(source,context,{filename:String(path)});
 vm.runInContext('state=structuredClone(__state);job=structuredClone(__job);render();',context);
 return {context,nodes,calls,html:()=>nodes.get('output').innerHTML,snapshot:()=>vm.runInContext('JSON.stringify({state,job})',context)};
}
test('zero completion explains evidence boundary and edits current thesis without mutation or inference',()=>{
 const f=fixture(),html=f.html();
 assert.match(html,/No supported match in the sources checked/i);
 assert.match(html,/keep the conditions that matter/i);
 assert.match(html,/current draft and notes stay in place/i);
 assert.match(html,/Choose .*Research this thesis.*when you are ready/i);
 assert.match(html,/saved (request|result)/i);
 const edit=[...f.nodes.values()].find(n=>n.id==='edit-empty-thesis');
 assert.ok(edit,'zero result exposes Edit working thesis action');
 const before=f.snapshot(),value=f.nodes.get('idea').value;
 edit.onclick();edit.onclick();
 assert.equal(f.snapshot(),before);
 assert.equal(f.nodes.get('idea').value,value);
 assert.equal(f.nodes.get('idea').value,draft);
 assert.equal(f.calls.filter(c=>c[0]==='fetch'||c[0]==='timer').length,0);
 assert.ok(f.calls.some(c=>c[0]==='focus'&&c[1]==='idea'));
 assert.ok(f.calls.some(c=>c[0]==='scroll'&&c[1]==='idea'));
 assert.doesNotMatch(html,/<script>|<hospital>|<coverage>/);
 assert.match(html,/&lt;script&gt;/);
});
test('positive completion retains real card and excludes zero guidance',()=>{
 const card={source:{kind:'company_prospect',title:'Real source',location:'NJ',url:'https://example.com',source_receipt:{accessed_at:'2026-11-29'}},excerpts:[{quote:'Actual excerpt'}],operating_clues:[]};
 const f=fixture('completed',{kind:'source_preview',cards:[card],coverage:'Bounded',notice:'Unverified'});
 assert.match(f.html(),/Real source/);assert.match(f.html(),/Actual excerpt/);
 assert.doesNotMatch(f.html(),/edit-empty-thesis|No company selection was supported/);
});
// Local demo/server.mjs creates running directly; queued is a public API state.
const supportsQueued=Boolean(process.env.GEEZ_UI_TEST_SOURCE);
for(const status of ['failed','queued','running'])test(status+' is never presented as a completed zero result',{skip:status==='queued'&&!supportsQueued?'Local server creates running directly; queued is not in its API contract':false},()=>{
 const f=fixture(status);assert.doesNotMatch(f.html(),/edit-empty-thesis|No company selection was supported/);
 assert.match(f.html(),status==='failed'?/This run needs attention/:/Reading the sources locally/);
});
test('onboarding and thesis output do not show zero research guidance',()=>{
 const blank=fixture('completed',{kind:'source_preview',onboarding:true,cards:[]});assert.match(blank.html(),/Start anywhere/);assert.doesNotMatch(blank.html(),/edit-empty-thesis/);
 const thesis=fixture('completed',{kind:'baseline_thesis',onboarding:false});assert.equal(thesis.html(),'');
});
