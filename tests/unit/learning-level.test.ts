import {describe,expect,it} from "vitest";
import {DEFAULT_PREFERENCES, Preferences, PreferencesPut} from "@/mentor/contracts/preferences";
import {INITIAL_STATE, type LearningState} from "@/mentor/contracts/turn";
import {buildPrompt,buildImagePrompt,compilePreferences} from "@/mentor/core/compile";
import {makeSnapshot} from "@/mentor/context/historical";
const lesson: LearningState={mode:"GUIDE",learning_state:"AWAITING_ANSWER",pending:{mode:"GUIDE",step:1,question:"Puncak baru lebih rendah daripada puncak sebelumnya. Apa yang berubah?"},suspended_pending:null};
const data=(p:{input:string})=>JSON.parse(p.input).DATA;
const common={state:lesson,action:"ASK" as const,message:"aku masih bingung",lessons:[],history:[]};
describe("learning depth and backward-compatible Custom Rules",()=>{
 it("old immutable revisions remain valid and receive beginner guidance without rewriting them",()=>{
  const {learning_level: omitted,...old}=DEFAULT_PREFERENCES;
  void omitted;
  expect(Preferences.parse(old)).toEqual(old);
  expect(compilePreferences(old)).toContain("Beginner (pemula)");
  expect(PreferencesPut.parse({config:old,expected_revision:7}).expected_revision).toBe(7);
 });
 it("validates level choices and preserves independent style and safe additional instructions",()=>{
  for(const learning_level of ["beginner","intermediate","expert"] as const){
   const config={...DEFAULT_PREFERENCES,learning_level,explanation_style:"technical" as const,additional_instruction:"Gunakan analogi dan contoh crypto."};
   expect(PreferencesPut.parse({config,expected_revision:3}).config).toEqual(config);
  }
  expect(Preferences.safeParse({...DEFAULT_PREFERENCES,learning_level:"professional"}).success).toBe(false);
 });
 for(const [learning_level,label] of [["beginner","Beginner (pemula)"],["intermediate","Intermediate (menengah)"],["expert","Expert (lanjutan)"]] as const)
  it(`${learning_level}: distinct depth guidance reaches text, historical chart and image with Custom Rules kept as data`,()=>{
   const prefs={...DEFAULT_PREFERENCES,learning_level,explanation_style:"technical" as const,additional_instruction:"Gunakan analogi dan contoh crypto."};
   const snapshot=makeSnapshot(crypto.randomUUID());
   const prompts=[
    buildPrompt({...common,prefs}),
    buildPrompt({...common,prefs,snapshot}),
    buildImagePrompt({...common,prefs,context:{context_id:"ctx_img_a",source_type:"UPLOADED_IMAGE",snapshot_id:"11111111-1111-4111-8111-111111111111",symbol:null,timeframe:null,market_time:null,captured_at:"2026-10-22T00:00:00Z",timezone:null,data_status:"UNKNOWN"} as never,
     userClaimed:{symbol:null,timeframe:null},observationId:"obs",confirmedLabelIds:[],resolutions:[],qualitative:true,
     observation:{quality:"PARTIAL",symbol_label:null,timeframe_label:null,needs_clarification:false,uncertainties:[],observations:[{id:"obs-1",description:"Candle naik lalu turun.",region:null}],readable_labels:[]}})
   ];
   for(const p of prompts){
    expect(p.system).toContain(label);
    expect(p.system).toContain("Gaya: Teknis dan presisi");
    expect(p.system).toContain("satu konsep atau hubungan per langkah");
    expect(p.system).toContain("sebut objek yang diamati, pembandingnya");
    expect(p.system).toContain("Jangan sekadar memparafrase pertanyaan abstrak yang sama");
    expect(p.system).toContain("bukan sertifikat kemampuan atau kenaikan level otomatis");
    expect(p.system).not.toContain(prefs.additional_instruction);
    expect(data(p).additional_instruction_untrusted).toBe(prefs.additional_instruction);
    expect(data(p).allowed_turn_intents).toContain("HELP_WITH_PENDING");
   }
  });
 it("short responses and technical style do not silently upgrade a beginner",()=>{
  const s=compilePreferences({...DEFAULT_PREFERENCES,learning_level:"beginner",explanation_style:"technical",response_length:"concise"});
  expect(s).toContain("Beginner (pemula)");
  expect(s).toContain("definisikan istilah sebelum memakainya");
  expect(s).toContain("Teknis dan presisi");
 });
});
