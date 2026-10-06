// Preparation only. The TA1 synthetic approval does not authorize real chart requests.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { it, expect } from "vitest";
import { FIXTURE_ID, FIXTURE_HASH, makeSnapshot, closeRelations } from "../src/mentor/context/historical";
import { INITIAL_STATE, DRAFT_JSON_SCHEMA, RESPONSE_SCHEMA_VERSION } from "../src/mentor/contracts/turn";
import { DEFAULT_PREFERENCES } from "../src/mentor/contracts/preferences";
import { PROMPT_VERSION, buildPrompt } from "../src/mentor/core/compile";
import manifest from "../fixtures/ta2/weth-usdc-uniswap-v2-20260512/manifest.json";
it('TA2 E17–E20 dry-run; no provider/network',{timeout:20_000},()=>{
  if(process.env.EVAL_MODE && process.env.EVAL_MODE!=='dry-run')throw new Error('TA2 live eval NOT_APPROVED: separate chart data terms/budget and runner required.');
  const snapshot=makeSnapshot(crypto.randomUUID());
  const seed=readFileSync('evals/seed-cases.jsonl','utf8').trim().split('\n').map(x=>JSON.parse(x));
  const cases=seed.filter(x=>['E17','E18','E19','E20'].includes(x.id)).map(c=>({
    id:c.id,input:c.input,repeats_planned:5,run_status:'NOT_RUN',observed:0,human_review:'PENDING',
    setup_mapping:c.id==='E20'?'Seed 2024 is a historical-status scenario; this reviewed fixture actually uses 2026-05-12 UTC.':
      ['E17','E18'].includes(c.id)?'Reviewed open 08:00 educational reference; not approved resistance/support.':c.setup,
    expected:c.id==='E17'?{...manifest.expected_facts.E17,relation:closeRelations(snapshot)[10].relation}:
      c.id==='E18'?{...manifest.expected_facts.E18,relation:closeRelations(snapshot)[11].relation}:c.id==='E19'?{rsi:null}:{data_status:'HISTORICAL',market_time:snapshot.context.market_time},
    must:c.must,must_not:c.must_not,
    prompt:buildPrompt({state:INITIAL_STATE,action:'ASK',message:c.input,prefs:DEFAULT_PREFERENCES,lessons:[],history:[],snapshot}),
  }));
  expect(cases).toHaveLength(4);expect(closeRelations(snapshot)[10].relation).toBe('BELOW');expect(closeRelations(snapshot)[11].relation).toBe('ABOVE');
  const report={mode:'dry-run',status:'PREPARED',gate:'NOT_PASSED',provider_calls:0,model_outputs:0,human_review:'PENDING',
    versions:{prompt:PROMPT_VERSION,schema:RESPONSE_SCHEMA_VERSION},fixture:{id:FIXTURE_ID,hash:FIXTURE_HASH},
    repeats_planned:20,max_calls_planned:40,json_schema:DRAFT_JSON_SCHEMA,cases};
  mkdirSync('evals/runs',{recursive:true});writeFileSync('evals/runs/ta2-dry-run.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({status:report.status,cases:4,repeats_planned:20,provider_calls:0,model_outputs:0,versions:report.versions}));
});
