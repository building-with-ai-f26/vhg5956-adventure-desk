import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as helpers from '../demo/thesis-state.js';

const path=process.env.GEEZ_UI_TEST_SOURCE||new URL('../demo/thesis-app.js',import.meta.url);
const code=readFileSync(path,'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^init\(\);\r?$/m,'');
function setup(draft='Recurring revenue service business.',notes='No healthcare'){
 const nodes=new Map(),calls=[];
 function node(id){let html='';return {id,value:'',disabled:false,dataset:{},textContent:'',children:[],get innerHTML(){return html;},set innerHTML(text){html=text;this.children=[];for(const match of text.matchAll(/id="([^"]+)"/g))nodes.set(match[1],node(match[1]));for(const match of text.matchAll(/data-edit="(\d+)"/g)){const button=node('edit-'+match[1]);button.dataset.edit=match[1];this.children.push(button);}},querySelectorAll(){return this.children;},focus(){calls.push(['focus',id]);},scrollIntoView(){}};}
 nodes.set('app',node('app'));
 const state={draft,notes,category:'Search fund',chat:'Unsent text',messages:[{role:'user',content:'Keep my exclusions.'}],pending:null,accepted:null};
 const context=vm.createContext({...helpers,document:{querySelector:()=>nodes.get('app'),getElementById:id=>nodes.get(id)||null,addEventListener(){},querySelectorAll(){return[];}},window:{},track(){},trackOnce(){},mountReplayNotice(){},trackDeskPageView(){},localStorage:{setItem(){calls.push(['save']);}},fetch(){throw Error('Unexpected network');},clearTimeout(){},setTimeout(){throw Error('Unexpected timer');},__state:state,__calls:calls,structuredClone});
 vm.runInContext(code,context);
 vm.runInContext('state=structuredClone(__state);session={id:"test"};globalThis.__renderProposal=drawProposal;drawMessages=()=>{};drawProposal=()=>{};render=()=>{};busy=()=>{};history=()=>{};if(typeof refreshConnection!=="undefined")refreshConnection=()=>{};start=async(path,body)=>{__calls.push(["start",path,structuredClone(body)]);};desk();',context);
 return {nodes,calls,context,state:()=>JSON.parse(vm.runInContext('JSON.stringify(state)',context))};
}
test('Ask local AI explicitly submits exact current thesis and preserves notes/category/unsent chat',async()=>{
 const f=setup(),before=f.state();assert.equal(f.calls.filter(c=>c[0]==='start').length,0);
 await f.nodes.get('ask-revision').onclick();
 const starts=f.calls.filter(c=>c[0]==='start');assert.equal(starts.length,1);assert.equal(starts[0][1],'/api/thesis');
 const packet=starts[0][2];assert.equal(packet.draft,before.draft);assert.equal(packet.notes,before.notes);assert.equal(packet.category,before.category);
 assert.match(packet.messages.at(-1).content,/concrete revision|suggested wording/i);
 assert.equal(f.state().chat,before.chat);assert.equal(f.state().draft,before.draft);assert.equal(f.state().notes,before.notes);
});
test('Ask local AI guards blank, disabled and conversation limit without submitting',async()=>{
 const blank=setup('','');await blank.nodes.get('ask-revision').onclick();assert.equal(blank.calls.filter(c=>c[0]==='start').length,0);assert.ok(blank.calls.some(c=>c[0]==='focus'&&c[1]==='idea'));
 const busy=setup();busy.nodes.get('idea').disabled=true;const before=busy.state();await busy.nodes.get('ask-revision').onclick();assert.deepEqual(busy.state(),before);assert.equal(busy.calls.filter(c=>c[0]==='start').length,0);
 const full=setup();vm.runInContext('state.messages=Array.from({length:11},()=>({role:"user",content:"Earlier"}));',full.context);await full.nodes.get('ask-revision').onclick();assert.equal(full.calls.filter(c=>c[0]==='start').length,0);
});
test('visible suggestion adds only on explicit click and respects disabled input',()=>{
 const f=setup(),before=f.state();vm.runInContext('drawSuggestions();',f.context);
 assert.equal(f.state().draft,before.draft);assert.equal(f.calls.filter(c=>c[0]==='start').length,0);
 let button=f.nodes.get('thesis-suggestions').children[0];assert.ok(button);
 f.nodes.get('idea').disabled=true;button.onclick();assert.deepEqual(f.state(),before);
 f.nodes.get('idea').disabled=false;button.onclick();assert.ok(f.state().draft.startsWith(before.draft));assert.notEqual(f.state().draft,before.draft);assert.equal(f.state().notes,before.notes);assert.equal(f.state().category,before.category);assert.equal(f.calls.filter(c=>c[0]==='start').length,0);
});
test('comparison renders distinct escaped current and proposed text without applying it',()=>{
 const f=setup('Current <script>old()</script>','Keep notes');
 vm.runInContext('state.pending={draft:"Proposed <img src=x onerror=bad()>"};',f.context);
 const before=f.state();vm.runInContext('__renderProposal();',f.context);
 const html=f.nodes.get('proposal').innerHTML;
 assert.match(html,/Compare with your current thesis/);
 assert.match(html,/Current &lt;script&gt;old\(\)&lt;\/script&gt;/);
 assert.match(html,/Proposed &lt;img src=x onerror=bad\(\)&gt;/);
 assert.doesNotMatch(html,/<script>|<img/);
 assert.deepEqual(f.state(),before);assert.equal(f.calls.filter(c=>c[0]==='start').length,0);
 assert.ok(f.nodes.get('accept-thesis').onclick,'accept remains an explicit separate action');
 const blank=setup('','Notes');vm.runInContext('state.pending={draft:"Proposal"};__renderProposal();',blank.context);
 assert.doesNotMatch(blank.nodes.get('proposal').innerHTML,/Compare with your current thesis/);
});

test('copy shares only the exact visible working thesis, including unsaved wording',async()=>{
 const f=setup(),copied=[];
 f.context.navigator={clipboard:{writeText:async text=>copied.push(text)}};
 f.nodes.get('idea').value='  Current draft\nwith an edit.  ';
 const before=f.state();
 await f.nodes.get('copy-working').onclick();
 assert.deepEqual(copied,['  Current draft\nwith an edit.  ']);
 assert.deepEqual(f.state(),before);assert.equal(f.calls.some(c=>c[0]==='start'),false);
 assert.match(f.nodes.get('copy-status').textContent,/copied/);
});
test('copy handles empty text and selects the working editor if clipboard access fails',async()=>{
 const f=setup();const editor=f.nodes.get('idea');let selected=0;
 editor.select=()=>{selected++};editor.value='  ';
 await f.nodes.get('copy-working').onclick();assert.equal(selected,0);
 assert.match(f.nodes.get('copy-status').textContent,/Enter/);
 editor.value='Current editable thesis';
 f.context.navigator={clipboard:{writeText:async()=>{throw Error('denied')}}};
 await f.nodes.get('copy-working').onclick();assert.equal(selected,1);
 assert.match(f.nodes.get('copy-status').textContent,/selected/);
});