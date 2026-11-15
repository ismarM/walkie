import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preparationTimeMessage, preparationTopics } from '../src/preparation-presentation';
import { preparationFixture } from './preparation-fixtures';

test('Phase 2B topics leave equipment in its checklist and retain exact tips without mutation', () => {
  const suggestions = {...preparationFixture().suggestions,
    equipment:[{item:'Voda (1,5 l)',reason:'Količino prilagodite razmeram.'},{item:'Komplet prve pomoči',reason:'Preverite vsebino.'}],
    tips:['Vzemite prigrizek.','Pred odhodom preverite načrt.']};
  const before = JSON.stringify(suggestions);
  assert.deepEqual(preparationTopics(suggestions), {
    food:['Vzemite prigrizek.'],
    firstAid:[],
    tips:['Pred odhodom preverite načrt.'],
  });
  assert.equal(JSON.stringify(suggestions),before);
});
test('Phase 2B topics ignore waterproof clothing and guides rather than invent hydration recommendations', () => {
  const suggestions = {...preparationFixture().suggestions,
    equipment:[{item:'Vodoodporna jakna',reason:'Preverite vodnik.'}],tips:['Sledite vodniku.']};
  assert.deepEqual(preparationTopics(suggestions),{food:[],firstAid:[],tips:['Sledite vodniku.']});
});
test('Phase 2B ambiguous multi-topic tips remain general instead of appearing twice', () => {
  const suggestions = {...preparationFixture().suggestions,
    equipment:[{item:'Nahrbtnik',reason:'Vzemite HRANO in obliže.'}],
    tips:['Preverite vodo in komplet PRVE POMOČI.']};
  assert.deepEqual(preparationTopics(suggestions),{
    food:[],firstAid:[],tips:['Preverite vodo in komplet PRVE POMOČI.'],
  });
});
test('Phase 2B grouping does not consume, rewrite or move any warning or limitation', () => {
  const suggestions = {...preparationFixture().suggestions,warnings:['Ne nadaljujte ob zapori poti.'],limitations:['Ni ocene varnosti.']};
  assert.deepEqual(preparationTopics(suggestions),{food:[],firstAid:[],tips:['Pred odhodom preverite načrt.']});
  assert.deepEqual(suggestions.warnings,['Ne nadaljujte ob zapori poti.']);
  assert.deepEqual(suggestions.limitations,['Ni ocene varnosti.']);
});

for (const [seconds,minutes,message] of [
  [7800,70,'Manjka 1 h 0 min. Izberite krajšo pot ali si zagotovite več časa.'],
  [7800,130,'Za odmore in morebitne zamude ni časovne rezerve. Izberite krajšo pot ali si zagotovite več časa.'],
  [7800,160,'Časovna rezerva: 30 min. Upoštevajte še odmore in morebitne zamude.'],
  [7800,null,'Razpoložljivi čas ni določen. Dodajte čas za odmore.'],
  [7801,130,'Manjka manj kot 1 min. Izberite krajšo pot ali si zagotovite več časa.'],
] as const) test(`Recovery compact time message ${seconds}/${minutes} retains exact deficit without repeated route metrics`,()=>{
  assert.equal(preparationTimeMessage(seconds,minutes),message);
});
test('Recovery groups explicit Unicode topics once and removes exact text already present in warnings or checklist reasons',()=>{
  const suggestions={...preparationFixture().suggestions,
    tips:['Vzemite VODO.','Preverite prvo pomoč.','Preverite načrt.','Preverite načrt.','Opozorilo.','Razlog opreme.'],
    warnings:['Opozorilo.'],equipment:[{item:'Obutev',reason:'Razlog opreme.'}]};
  assert.deepEqual(preparationTopics(suggestions),{food:['Vzemite VODO.'],firstAid:['Preverite prvo pomoč.'],tips:['Preverite načrt.']});
});
