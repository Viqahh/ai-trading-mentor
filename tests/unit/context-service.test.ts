import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { getSnapshot, runTurn } from "@/mentor/service";
import { makeSnapshot } from "@/mentor/context/historical";
import { INITIAL_STATE } from "@/mentor/contracts/turn";
import { loadConfig } from "@/mentor/core/config";

const owner=crypto.randomUUID(), conversation=crypto.randomUUID();
const s=makeSnapshot(conversation);
const req={client_turn_id:crypto.randomUUID(),expected_state_version:0,preferences_revision:0,action:'EXPLAIN_CHART',message:'',
  contexts:[{source_type:'PLATFORM_DATA',context_id:s.context.context_id,snapshot_id:s.context.snapshot_id}]};
function mockDb(rows: unknown[][]) {
  const fetch=vi.fn(async(url: RequestInfo | URL)=>{ if(!String(url).includes('/rest/v1/')) throw new Error('Unexpected request'); return new Response(JSON.stringify(rows.shift()??[]),{headers:{'content-type':'application/json'}}); });
  return {db:createClient('http://127.0.0.1:54321','test-service-key',{global:{fetch},auth:{persistSession:false}}),fetch};
}
describe('snapshot service boundaries',()=>{
  it('lookup applies owner and conversation filters; missing/foreign resource is NOT_FOUND',async()=>{
    const {db,fetch}=mockDb([]);await expect(getSnapshot(db,owner,s.context.snapshot_id,conversation)).rejects.toMatchObject({code:'NOT_FOUND'});
    const url=new URL(String(fetch.mock.calls[0][0]));expect(url.searchParams.get('owner_id')).toBe(`eq.${owner}`);expect(url.searchParams.get('conversation_id')).toBe(`eq.${conversation}`);
  });
  it('real chart provider guard runs before claim/quota and provider call',async()=>{
    const {db,fetch}=mockDb([[{id:conversation,state:INITIAL_STATE,state_version:0}],[],[{payload:s}]]);
    const provider=vi.fn();await expect(runTurn(db,owner,conversation,req,{provider,cfg:loadConfig({}),requestId:crypto.randomUUID()})).rejects.toMatchObject({code:'FEATURE_UNAVAILABLE'});
    expect(provider).not.toHaveBeenCalled();expect(fetch.mock.calls).toHaveLength(3);expect(fetch.mock.calls.map(c=>String(c[0])).join()).not.toContain('/rpc/');
  });
  it('browser cannot submit OHLC or a context without a snapshot',async()=>{
    const {db,fetch}=mockDb([]);const deps={provider:null,cfg:loadConfig({}),requestId:crypto.randomUUID()};
    await expect(runTurn(db,owner,conversation,{...req,contexts:[{...req.contexts[0],candles:s.candles}]},deps)).rejects.toMatchObject({code:'INVALID_INPUT'});
    await expect(runTurn(db,owner,conversation,{...req,contexts:[{source_type:'PLATFORM_DATA'}]},deps)).rejects.toMatchObject({code:'INVALID_INPUT'});
    expect(fetch).not.toHaveBeenCalled();
  });
});
