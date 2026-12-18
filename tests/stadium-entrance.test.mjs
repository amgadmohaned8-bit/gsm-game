import test from 'node:test';
import assert from 'node:assert/strict';
import {createKickoffGate} from '../lib/stadiumKickoffGate.mjs';
test('cold or failed render calls the original on the same JavaScript stack',()=>{
 const trace=[]; const g=createKickoffGate(); trace.push('tap');
 assert.equal(g.request('match',false,()=>trace.push('original'),1000),'direct'); trace.push('return');
 assert.deepEqual(trace,['tap','original','return']);
});
test('warm click gates once; only explicit Start or Skip can commit',()=>{
 const g=createKickoffGate();let calls=0;
 assert.equal(g.request('a',true,()=>calls++,4000),'entrance');
 assert.equal(g.request('b',true,()=>calls+=25,4100),'ignored');
 assert.equal(calls,0); assert.equal(g.commit(19000),true); assert.equal(g.commit(19001),false);
 assert.equal(g.request('a',false,()=>calls++,19002),'ignored');assert.equal(calls,1);
});
test('back cancels without starting, a later attempt can work',()=>{
 const g=createKickoffGate();let calls=0;
 g.request('a',true,()=>calls++,5000);g.cancel(); assert.equal(g.commit(26000),false);
 assert.equal(g.request('a',false,()=>calls++,30000),'direct');assert.equal(calls,1);
});
