import assert from 'node:assert/strict';
import {heightComparison} from '../../dist/school3d/tree/height-compare.js';
const input={reference:12.9,steps:11,length:1,eye:1.3,confirmed:true,level:true,calibrated:true};
const result=heightComparison(input);
assert.equal(result.measured,12.3);assert.ok(Math.abs(result.difference+.6)<1e-10);
assert.ok(Math.abs(result.percent-(-.6/12.9*100))<1e-10);
for(const key of ['reference','steps','length','eye'])assert.equal(heightComparison({...input,[key]:null}),null);
for(const key of ['confirmed','level','calibrated'])assert.equal(heightComparison({...input,[key]:false}),null);
assert.equal(heightComparison({...input,steps:11.6}).difference,0);
console.log('PASS: independent field measurement, signed comparison and observation gates');

