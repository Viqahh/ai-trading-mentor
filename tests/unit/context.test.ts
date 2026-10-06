import { describe, expect, it, vi } from "vitest";
import { HistoricalSnapshot, ContextSelector } from "@/mentor/contracts/context";
import { FIXTURE_HASH, makeSnapshot, evidenceMap, closeRelations, resolveAnnotations, checkContextBinding } from "@/mentor/context/historical";
import { INITIAL_STATE, type TutorDraft } from "@/mentor/contracts/turn";
import { buildPrompt } from "@/mentor/core/compile";
import { DEFAULT_PREFERENCES } from "@/mentor/contracts/preferences";
import { checkDraft } from "@/mentor/core/validate";

const s = makeSnapshot(crypto.randomUUID());
const c = s.candles[10];
const close = `ohlc:${s.context.snapshot_id}:${c.candle_id}:close`;
const level = `level:${s.context.snapshot_id}:reference-08-open`;
const ctx = { state: INITIAL_STATE, action: "EXPLAIN_CHART" as const, lessonIds: [], contextIds: [s.context.context_id], snapshot: s };
const good: TutorDraft = { turn_intent: "NEW_QUESTION", assessment: null,
  sections: [{ kind: "OBSERVATION", text: `Close ${c.close} di bawah reference ${s.user_annotations[0].price}.`, context_ids: [s.context.context_id], evidence_refs: [close, level] }],
  follow_up: null, evidence_refs: [close, level], annotation_proposals: [{ evidence_ref: close, label: "Close 10:00 UTC" }], uncertainties: [] };
const check = (d: TutorDraft) => checkDraft(JSON.stringify(d), ctx);
describe("historical context", () => {
  it("loads the reviewed 16 candle fixture and exact fingerprint", () => {
    expect(s.fixture_hash).toBe(FIXTURE_HASH); expect(s.candles).toHaveLength(16); expect(s.context.market_time).toContain("2026-05-12");
    expect(s.user_annotations[0].price).toBe(2292.45439017);
  });
  it("new capture has new identity, stable context and unchanged historical data", () => {
    const another=makeSnapshot(s.context.context_id.split('_')[1]); expect(another.context.snapshot_id).not.toBe(s.context.snapshot_id);
    expect(another.candles).toEqual(s.candles);
  });
  it("production refuses fixture runtime", () => { vi.stubEnv("NODE_ENV","production"); try { expect(() => makeSnapshot(crypto.randomUUID())).toThrow(/development/); } finally { vi.unstubAllEnvs(); } });
  it("selector cannot carry arbitrary browser prices or metadata", () => {
    expect(ContextSelector.safeParse({ source_type:"PLATFORM_DATA", context_id:s.context.context_id, snapshot_id:s.context.snapshot_id }).success).toBe(true);
    expect(ContextSelector.safeParse({ source_type:"PLATFORM_DATA", context_id:s.context.context_id, snapshot_id:s.context.snapshot_id, candles:s.candles }).success).toBe(false);
    expect(ContextSelector.safeParse({source_type:"PLATFORM_DATA"}).success).toBe(false);
  });
  it.each(["duplicate","order","OHLC","hour","closed","range","market","reference"])("rejects corrupt %s", reason => {
    const x=structuredClone(s);
    if(reason==="duplicate")x.candles[1].candle_id=x.candles[0].candle_id;
    if(reason==="order")x.candles.reverse();
    if(reason==="OHLC")x.candles[0].high=1;
    if(reason==="hour")x.candles[0].time="2026-05-12T00:01:00Z";
    if(reason==="closed")x.candles[0].closed=false;
    if(reason==="range")x.visible_range.to=x.candles[0].time;
    if(reason==="market")x.context.market_time=x.candles[0].time;
    if(reason==="reference")x.user_annotations[0].price=1;
    expect(HistoricalSnapshot.safeParse(x).success).toBe(false);
  });
  it("UTC time comparison accepts equivalent millisecond ISO representation",()=> {
    const x=structuredClone(s);x.context.market_time=x.visible_range.to.replace('Z','.000Z');expect(HistoricalSnapshot.safeParse(x).success).toBe(true);
  });
  it("evidence uses exact snapshot/candle/value and excludes null volume",()=> {
    expect(evidenceMap(s).get(close)?.value).toBe(c.close);
    const x=structuredClone(s);x.candles[0].volume=null;expect([...evidenceMap(x).values()].filter(f=>f.candle_id===x.candles[0].candle_id&&f.field==='volume')).toEqual([]);
  });
  it("E17 wick is above, close below; E18 close is above",()=> {const r=closeRelations(s);expect(r[10]).toMatchObject({relation:'BELOW',high_above_level:true});expect(r[11].relation).toBe('ABOVE');});
  it("anchors only native prices, assigns numbers, rejects wrong snapshot and volume",()=> {
    expect(resolveAnnotations(s,good.annotation_proposals)[0]).toMatchObject({number:1,price:c.close,time:c.time,snapshot_id:s.context.snapshot_id});
    expect(()=>resolveAnnotations(s,[{evidence_ref:close.replace(':close',':volume'),label:'v'}])).toThrow();
    expect(()=>resolveAnnotations(s,[{evidence_ref:'other',label:'x'}])).toThrow();
    expect(()=>resolveAnnotations(s,[...good.annotation_proposals,...good.annotation_proposals])).toThrow();
    expect(()=>resolveAnnotations(s,[{evidence_ref:close,label:'<img>'}])).toThrow();
  });
  it("valid chart draft resolves evidence and final backend mode",()=> {const r=check(good);expect(r.ok).toBe(true);if(r.ok){expect(r.outcome.content.mode).toBe('EXPLAIN_CHART');expect(r.outcome.annotations?.[0].price).toBe(c.close);expect(r.outcome.evidence).toHaveLength(2);}});
  it.each(['unknown-ref','wrong-context','no-ref','wrong-price','wrong-relation','RSI','label-price','followup-price','uncertainty-price'])("rejects %s",reason=> {
    const d=structuredClone(good);
    if(reason==='unknown-ref')d.evidence_refs=['unknown'];
    if(reason==='wrong-context')d.sections[0].context_ids=['other'];
    if(reason==='no-ref')d.sections[0].evidence_refs=[];
    if(reason==='wrong-price')d.sections[0].text='Harga 9999';
    if(reason==='wrong-relation')d.sections[0].text=`Close ${c.close} di atas reference ${s.user_annotations[0].price}.`;
    if(reason==='RSI')d.sections[0].text='RSI 70';
    if(reason==='label-price')d.annotation_proposals[0].label='Harga 9999';
    if(reason==='followup-price')d.follow_up='Apa artinya harga 9999?';
    if(reason==='uncertainty-price')d.uncertainties=['Harga 9999'];
    expect(check(d).ok).toBe(false);
  });
  it("conditional future close and isolated hypothetical examples are allowed",()=> {
    const d=structuredClone(good);d.sections.push({...d.sections[0],kind:'SCENARIO',text:'Jika close di atas reference, evaluasi kembali skenario.'});
    d.sections.push({kind:'LEARNING_NOTE',text:'Contoh hipotetis: harga 100 menuju 120.',context_ids:[],evidence_refs:[]});expect(check(d).ok).toBe(true);
  });
  it("guide question retains binding, wrong/missing context denied, EXIT allowed",()=> {
    const r=checkDraft(JSON.stringify({...good,follow_up:'Apa beda wick dan close?'}),{...ctx,action:'GUIDE_ME'});expect(r.ok).toBe(true);
    if(r.ok){expect(r.outcome.next.pending?.context_binding).toMatchObject({snapshot_id:s.context.snapshot_id});
      expect(()=>checkContextBinding(r.outcome.next,'ASK',null)).toThrow(/snapshot lama/);
      expect(()=>checkContextBinding(r.outcome.next,'ASK',{...s.context,snapshot_id:crypto.randomUUID()})).toThrow();
      expect(()=>checkContextBinding(r.outcome.next,'ASK',s.context)).not.toThrow();
      expect(()=>checkContextBinding(r.outcome.next,'EXIT_GUIDE',null)).not.toThrow();}
  });
  it("prompt contains snapshot relations, approved reference, numbered annotation history",()=> {
    const ann=resolveAnnotations(s,good.annotation_proposals);
    const p=buildPrompt({state:INITIAL_STATE,action:'ASK',message:'yang nomor 1?',prefs:DEFAULT_PREFERENCES,lessons:[],snapshot:s,history:[{user:'x',mentor:'y',annotations:ann}]});
    const data=JSON.parse(p.input).DATA;expect(data.snapshot).toEqual(s);expect(data.shown_annotations).toEqual(ann);expect(data.close_relations[10].relation).toBe('BELOW');expect(p.system).toContain('RSI/ATR tidak tersedia');
  });
});
