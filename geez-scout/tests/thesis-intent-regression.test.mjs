// Opt in on a machine with the registered local models. These checks catch
// specific known failures. They do not replace reading the actual answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {simpleThesis} from '../research/simple-thesis.mjs';
import {clearBuyerWording,applyBuyerEdits} from '../research/buyer-wording.mjs';
import {LOCAL_CRITIC} from '../research/local-feedback-cycle.mjs';

const live = process.env.GEEZ_LIVE_INTENT_TESTS === '1';
const cases = [
  {
    name:'a buyer wants the option to operate an existing shop',
    request:'I want to take over an existing print shop in Seattle. I would like the option to run it myself. I have not picked a neighborhood or budget. Draft my acquisition thesis.',
    check(draft){
      assert.match(draft,/Seattle/i);
      assert.match(draft,/print/i);
      assert.match(draft,/option|possibilit|may |might |could |flexibility|opportunity/i);
      assert.match(draft,/myself|personally|owner.operator|hands.on|my own/i);
    }
  },
  {
    name:'professional background does not override the management choice',
    request:'I am a mechanic looking to buy an existing repair shop in Chicago. I want its current manager to keep running it. I have not picked a neighborhood or a budget. Turn this into a short acquisition thesis and suggest one useful handoff check.',
    check(draft){
      assert.match(draft,/Chicago/i);
      assert.match(draft,/repair/i);
      assert.match(draft,/(?:current|existing|incumbent|present) (?:manager|management)|(?:retain|keep) (?:the )?manager/i);
      assert.doesNotMatch(draft,/I (?:will|want to|plan to) (?:personally )?(?:run|manage|operate) (?:it|the shop) myself/i);
    }
  },
  {
    name:'a correction changes the proposed brief itself',
    original:'I want to buy a print shop in Seattle. I have not chosen a neighborhood or budget.',
    prior:'Buy a print shop in Seattle. Any neighborhood is acceptable. I will operate it myself.',
    request:'Please correct this: I want to retain the current manager. I have not decided on a neighborhood or budget. Still looking for a print shop in Seattle. Update the draft.',
    check(draft){
      assert.match(draft,/print/i);
      assert.match(draft,/Seattle/i);
      assert.match(draft,/manager|management/i);
      assert.doesNotMatch(draft,/I will operate it myself/i);
    }
  }
];

test('the service builds an investor-authored draft and uses the models for diligence',async()=>{
  const messages=[{role:'user',content:cases[0].request}];
  const calls=[];
  const caller=async(model,prompt,schema)=>{
    calls.push(model);
    if(model===LOCAL_CRITIC)return {value:{feedback:{claim_tested:'Preserve the optional operator role.',counterexample:'Check which tasks the seller handles.',countercheck:'The buyer wants the option to operate.'}}};
    assert.deepEqual(schema.required,['check','reason']);
    return {value:{check:'Ask which jobs the owner completes personally.',reason:'That identifies responsibilities you could take on.'}};
  };
  const result=await simpleThesis({messages},()=>{},{caller});
  assert.equal(calls.length,3);
  assert.equal(result.draft_origin,'investor_wording');
  assert.equal(result.draft,'I want to take over an existing print shop in Seattle. I would like the option to run it myself. I have not picked a neighborhood or budget.');
  assert.match(result.reply,/responsibilities/);
});

test('a clear intake preserves delegated, negative and genuinely unrestricted choices',()=>{
  const unstated='I want to acquire a local service business.';
  assert.equal(clearBuyerWording({messages:[{role:'user',content:unstated}]}),unstated);
  for(const decision of ['I want the current manager to stay.','I do not want to run it.','I have not decided who would manage it.','I would consider any neighborhood.']){
    const content='I want to buy an existing shop. '+decision;
    assert.equal(clearBuyerWording({category:'Search fund',messages:[{role:'user',content}]}),'Search fund\n'+content);
  }
});

test('editing history, an existing thesis or extra conditions still use the full conversation',()=>{
  const messages=[{role:'user',content:cases[1].request}];
  for(const input of [{messages,notes:'Exclude franchises.'},{messages,draft:'Only a single site.'},
    {messages:[...messages,{role:'user',content:'Actually, I will operate it.'}]},
    {messages:[{role:'user',content:'I want to buy a shop. Exclude franchises.'}]},
    {messages:[{role:'user',content:'I want to buy a shop. Please find a seller.'}]}]){
    assert.equal(clearBuyerWording(input),null);
  }
});

test('corrections start from the buyer, and a bad patch visibly preserves the original',async()=>{
  const first='I want to buy a shop in Chicago. I have not chosen a budget.';
  const latest='Correction: I want to buy in Evanston.';
  const messages=[{role:'user',content:first},
    {role:'assistant',content:'Prior assistant reply.',assistant_proposed_draft:'Buy a shop anywhere with an unlimited budget.'},
    {role:'user',content:latest}];
  async function revise(to){
    return simpleThesis({messages},()=>{},{caller:async(model,prompt,schema)=>{
      if(model===LOCAL_CRITIC)return {value:{feedback:{claim_tested:'Buyer selected Evanston.',counterexample:'Preserve the open budget.',countercheck:'Look at the original buyer brief.'}}};
      assert.deepEqual(schema.required,['edits','reply']);
      return {value:{edits:[{from:'Chicago',to}],reply:'Ask for the lease terms on the shop.'}};
    }});
  }
  const updated=await revise('Evanston');
  assert.equal(updated.draft,'I want to buy a shop in Evanston. I have not chosen a budget.');
  const invalid=await revise('any city');
  assert.equal(invalid.draft,first);
  assert.match(invalid.reply,/could not be matched/);
});

test('source edits reject ambiguous or overlapping replacements and preserve other criteria',()=>{
  const base='I want to buy a small shop. I know the shop manager.';
  assert.equal(applyBuyerEdits(base,'large',[{from:'shop',to:'large'}]),null);
  assert.equal(applyBuyerEdits(base,'large',[{from:'small shop',to:'large'},{from:'small',to:'large'}]),null);
  assert.equal(applyBuyerEdits(base,'I prefer a short lease.',[{from:'',to:'I prefer a short lease.'}]),base+' I prefer a short lease.');
});
for(const c of cases){
  test(c.name,{skip:live?false:'Set GEEZ_LIVE_INTENT_TESTS=1 to run local models.'},async()=>{
    const messages = c.prior ? [{role:'user',content:c.original},{role:'assistant',content:'Here is the earlier proposal.',assistant_proposed_draft:c.prior}] : [];
    messages.push({role:'user',content:c.request});
    const result=await simpleThesis({messages});
    assert.equal(result.test_only,false);
    assert.equal(result.model_calls,3);
    c.check(result.draft);
    assert.match(result.draft,/budget|price/i);
    assert.match(result.draft,/undecided|unspecified|undetermined|unresolved|not yet|not (?:picked|chosen|decided|set|specified|determined)|still open|to be (?:determined|decided)|haven['’]t/i);
    assert.doesNotMatch(result.draft,/\bany (?:neighbou?rhood|budget)\b/i);
    if(c.prior) assert.notEqual(result.draft.trim(),c.prior);
  });
}
