// Actual React/chart components, all mentor HTTP endpoints mocked. No Supabase/Auth integration claim.
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createServer, type ViteDevServer, type InlineConfig } from "vite";
import { chromium, expect as browserExpect, type Browser, type Page } from "@playwright/test";
import { beforeAll, afterAll, beforeEach, afterEach, it, describe, expect } from "vitest";
import { INITIAL_STATE, TEXT_ONLY_CONTEXT, RESPONSE_SCHEMA_VERSION, TurnRequest, type Envelope, type LearningState } from "@/mentor/contracts/turn";
import { makeSnapshot, checkContextBinding, bindOutcomeState } from "@/mentor/context/historical";
import { DEFAULT_PREFERENCES, PreferencesPut } from "@/mentor/contracts/preferences";
import { buildPrompt } from "@/mentor/core/compile";
import { checkDraft } from "@/mentor/core/validate";
import { needsProvider, deterministicOutcome } from "@/mentor/core/state";
import { testDoubleProvider } from "@/mentor/providers/test-double";

let server: ViteDevServer, browser: Browser, page: Page, dir: string, url: string;
let state: LearningState, version: number, turns: object[], providerCalls: number, captures: number;
let convId: string, snapshot: ReturnType<typeof makeSnapshot>;
let pageErrors: string[];
beforeAll(async()=>{
  dir=mkdtempSync(path.resolve('.ta2-ui-'));
  writeFileSync(path.join(dir,'index.html'),'<div id="root"></div><script type="module" src="./app.tsx"></script>');
  writeFileSync(path.join(dir,'app.tsx'),`import React from 'react';import {createRoot} from 'react-dom/client';import MentorApp from '../src/mentor/ui/MentorApp';import '../src/app/globals.css';createRoot(document.getElementById('root')!).render(<React.StrictMode><MentorApp testProvider={true} imageEnabled={location.search.includes('production=1')} historicalEnabled={new URLSearchParams(location.search).get('historical') !== 'off'} liveScope={location.search.includes('production=1')?'production':null} liveAccess={location.search.includes('production=1')?{flows:['TEXT','CHART','IMAGE','CONFIRM'],conversationId:null,reason:null,production:true}:null}/></React.StrictMode>);`);
  const config: InlineConfig={configFile:false,root:process.cwd(),resolve:{alias:{'@':path.resolve('src')}},
    define:{'process.env.NEXT_PUBLIC_SUPABASE_URL':JSON.stringify('http://127.0.0.1:54321'),'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':JSON.stringify('test-anon-key')},
    oxc:{jsx:{runtime:'automatic'}},server:{host:'127.0.0.1',port:0}};
  server=await createServer(config);
  await server.listen();const address=server.httpServer!.address();if(!address||typeof address==='string')throw new Error('No server address');
  url=`http://127.0.0.1:${address.port}/${path.basename(dir)}/index.html`;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
},60_000);
afterAll(async()=>{await browser?.close();await server?.close();if(dir)rmSync(dir,{recursive:true,force:true});});
beforeEach(async()=>{
  convId=crypto.randomUUID();snapshot=makeSnapshot(convId);state=structuredClone(INITIAL_STATE);version=0;turns=[];providerCalls=0;captures=0;pageErrors=[];
  page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',e=>pageErrors.push(e.message));
  await page.route('**/api/mentor/**',async route=>{
    const req=route.request(),p=new URL(req.url()).pathname;
    const reply=(body:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    const conversation=()=>({conversation_id:convId,state,state_version:version,turns,next_cursor:null});
    try{
      if(p.endsWith('/live'))return reply({flows:['TEXT','CHART','IMAGE','CONFIRM'],conversationId:null,reason:null,production:true});
      if(p.endsWith('/preferences'))return reply({config:DEFAULT_PREFERENCES,revision:0});
      if(p.endsWith('/snapshots')&&req.method()==='POST'){captures++;return reply(snapshot);}
      if(p.includes('/snapshots/'))return reply(snapshot);
      if(p.endsWith('/conversations'))return reply(conversation());
      if(p.endsWith('/turns')){
        const r=TurnRequest.parse(req.postDataJSON());const hasChart=r.contexts.some(c=>c.source_type==='PLATFORM_DATA');
        checkContextBinding(state,r.action,hasChart?snapshot.context:null);
        let outcome;
        if(needsProvider(r.action,r.message,hasChart)){
          providerCalls++;const prompt=buildPrompt({state,action:r.action,message:r.message,prefs:DEFAULT_PREFERENCES,lessons:[],history:[],snapshot:hasChart?snapshot:null});
          const d=await testDoubleProvider({...prompt,model:'mock',jsonSchema:{},maxOutputTokens:1200,timeoutMs:1000});
          const check=checkDraft(d.text,{state,action:r.action,lessonIds:[],contextIds:[hasChart?snapshot.context.context_id:'ctx_text'],snapshot:hasChart?snapshot:null});
          if(!check.ok)throw new Error(check.errors.join('; '));outcome=check.outcome;
        }else{outcome=deterministicOutcome(state,r.action);outcome.next=bindOutcomeState(state,outcome.next,hasChart?snapshot.context:null);}
        state=outcome.next;version++;
        const envelope:Envelope={request_id:crypto.randomUUID(),turn_id:crypto.randomUUID(),conversation_id:convId,status:outcome.status,
          contexts:[hasChart?snapshot.context:TEXT_ONLY_CONTEXT],preferences_revision:0,knowledge_version:'mock',response_schema_version:RESPONSE_SCHEMA_VERSION,
          content:outcome.content,annotations:outcome.annotations??[],evidence:outcome.evidence,state,state_version:version,error:null};
        turns.push({turn_id:envelope.turn_id,client_turn_id:r.client_turn_id,action:r.action,user_message:r.message,status:outcome.status,envelope,contexts:envelope.contexts,error:null});
        return reply(envelope);
      }
      return reply(conversation());
    }catch(e){const x=e as {code?:string;message:string};return reply({code:x.code??'INTERNAL',message:x.message,retryable:false},x.code==='CONTEXT_CHANGED'?409:500);}
  });
  await page.goto(url);await browserExpect(page.getByRole('button',{name:'Contoh chart untuk belajar'})).toBeEnabled();
});
afterEach(async()=>{expect(pageErrors).toEqual([]);await page?.close();});
// D-99/D-103: no opening Explain Chart shortcut; the selected chart offers the same suggestion as an image (fills the composer, Kirim sends).
async function explain(){await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();await browserExpect(page.getByRole('button',{name:'Jelaskan chart ini'})).toBeEnabled();await page.getByRole('button',{name:'Jelaskan chart ini'}).click();expect(providerCalls).toBe(0);await page.getByRole('button',{name:'Kirim',exact:true}).click();await browserExpect(page.getByText('Observasi',{exact:true})).toBeVisible();}
it('shows the actual Production image restriction while text remains available',async()=>{
  const reason='Sisa anggaran biaya AI tidak cukup untuk analisis gambar baru. Ganti percakapan tidak menambah jatah.';
  await page.route('**/api/mentor/live',route=>route.fulfill({json:{flows:['TEXT','CHART','CONFIRM'],conversationId:null,reason,production:true,left:{http:12,generations:91,usd:0.1478566}}}));
  await page.goto(`${url}?production=1`);
  await browserExpect(page.getByRole('status',{name:'Status AI'}).getByText(reason,{exact:true})).toBeVisible();
  await page.getByText('AI tersedia · 12 request API tersisa',{exact:true}).click();
  await browserExpect(page.getByText(/dipakai bersama oleh semua akun beta dan berlaku bersamaan; AI berhenti saat salah satunya tidak cukup, meskipun saldo provider masih ada/)).toBeVisible(); // D-85
  await browserExpect(page.getByRole('button',{name:'Upload image',exact:true})).toBeDisabled();
  await browserExpect(page.getByRole('button',{name:'Upload image',exact:true})).toHaveAttribute('title',reason);
  await browserExpect(page.getByRole('button',{name:'Guide Me',exact:true})).toBeEnabled();
  expect(providerCalls).toBe(0);
});
it('does not describe a Production chart budget refusal as a Preview restriction',async()=>{
  const reason='Sisa jatah AI tidak cukup. Ganti percakapan tidak menambah jatah.';
  await page.route('**/api/mentor/live',route=>route.fulfill({json:{flows:['TEXT'],conversationId:null,reason,production:true}}));
  await page.goto(`${url}?production=1`);
  await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();
  await browserExpect(page.getByText(/Pesan seperti ini \(chart historis\) sedang tidak tersedia/)).toBeVisible();
  await browserExpect(page.getByText(/Chart historis tidak memakai AI nyata di preview ini/)).toHaveCount(0);
  expect(providerCalls).toBe(0);
});
it('does not offer an unavailable historical chart when the server denies display access',async()=>{
  await page.goto(`${url}?historical=off`);
  await browserExpect(page.getByRole('button',{name:'Contoh chart untuk belajar'})).toHaveCount(0);
  await browserExpect(page.getByText('Chart historis belum tersedia untuk akun ini. Kamu tetap bisa belajar konsep lewat mentor.')).toBeVisible();
  await browserExpect(page.getByRole('button',{name:'Guide Me',exact:true})).toBeEnabled();
  expect(captures).toBe(0);
});
it('default demo Guide progresses through distinct questions, completes, and supports Keluar',async()=>{
  const card=page.getByLabel('Pertanyaan aktif');
  await page.getByRole('button',{name:'Guide Me',exact:true}).click();
  const questions=new Set<string>();
  for(let step=1;step<=5;step++){
    await browserExpect(card.getByText(`Langkah ${step}`,{exact:true})).toBeVisible();
    questions.add((await card.locator('p').innerText()).trim());
    await page.getByLabel('Pesan',{exact:true}).fill('Jawaban demo');
    await page.getByRole('button',{name:'Kirim',exact:true}).click();
  }
  await browserExpect(card).toHaveCount(0);
  await browserExpect(page.getByText(/Panduan demo selesai:/)).toBeVisible();
  expect(questions.size).toBe(5);expect(state.learning_state).toBe('COMPLETE');
  await page.reload();await browserExpect(page.getByText(/Panduan demo selesai:/)).toBeVisible();await browserExpect(card).toHaveCount(0);
  await page.getByRole('button',{name:/Pilih mode/}).click(); // Mode is a Toggle since c1a6c29 (was <details>)
  await page.getByRole('button',{name:'Guide Me',exact:true}).click();
  await browserExpect(card.getByText('Langkah 1',{exact:true})).toBeVisible();
  const calls=providerCalls;
  await card.getByRole('button',{name:'Keluar',exact:true}).click();
  await browserExpect(card).toHaveCount(0);expect(state.learning_state).toBe('READY');expect(providerCalls).toBe(calls);
});
it('loads selected snapshot, renders chart and resolves exact evidence/numbered marker',async()=>{
  await browserExpect(page.getByRole('button',{name:'Jelaskan chart ini'})).toHaveCount(0);await explain();
  await browserExpect(page.locator('.historical-canvas canvas').first()).toBeVisible();
  await page.getByText('Bukti chart',{exact:true}).click();await browserExpect(page.getByText(/close: 2281.48455224/)).toBeVisible();
  await browserExpect(page.locator('.conversation').getByText(/#1 Close candle 10:00 UTC/)).toBeVisible();expect(providerCalls).toBe(1);
});
it('refresh restores the same snapshot and validated history without recapture',async()=>{
  await explain();const id=snapshot.context.snapshot_id;await page.reload();
  await browserExpect(page.getByText('Observasi',{exact:true})).toBeVisible();await browserExpect(page.locator('.historical-canvas canvas').first()).toBeVisible();
  expect(snapshot.context.snapshot_id).toBe(id);expect(captures).toBe(1);expect(providerCalls).toBe(1);
});
it('guide binding refuses text-only answer before provider, restores and exits',async()=>{
  await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();await page.getByRole('button',{name:'Guide Me',exact:true}).click();
  await browserExpect(page.getByLabel('Pertanyaan aktif')).toBeVisible();await page.getByRole('button',{name:'Belajar tanpa chart'}).click();
  await page.getByLabel('Pesan',{exact:true}).fill('Wick berbeda dari close');await page.getByRole('button',{name:'Kirim',exact:true}).click();
  await browserExpect(page.getByRole('alert').filter({hasText:'snapshot lama'}).first()).toBeVisible();expect(providerCalls).toBe(1);
  await page.getByRole('button',{name:'Pulihkan chart panduan'}).click();await page.getByRole('button',{name:'Kirim',exact:true}).click();
  await browserExpect(page.getByText('Langkah 2',{exact:true})).toBeVisible();expect(providerCalls).toBe(2);
  await page.getByRole('button',{name:'Keluar',exact:true}).click();await browserExpect(page.getByLabel('Pertanyaan aktif')).toHaveCount(0);
});
async function assertSendBlocked(message: string, requests: () => number, expectedRequests: number) {
  const input=page.getByLabel('Pesan',{exact:true});
  await input.fill(message);
  await browserExpect(page.getByRole('button',{name:'Kirim',exact:true})).toBeDisabled();
  await browserExpect(page.getByRole('status').filter({hasText:'Memuat chart'})).toBeVisible();
  await input.press('Enter');
  // Exercise the shared post guard even when a script submits the form directly.
  await page.locator('form.composer').evaluate((form:HTMLFormElement)=>form.requestSubmit());
  await browserExpect(input).toHaveValue(message);
  expect(requests()).toBe(expectedRequests);
}
it('delayed chart capture blocks button, Enter and direct submit without losing the draft',async()=>{
  let requests=0,release!:()=>void;
  page.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/turns'))requests++;});
  const wait=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/mentor/snapshots',async route=>{await wait;await route.fallback();});
  await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();
  await assertSendBlocked('Apa itu support?',()=>requests,0);
  expect(providerCalls).toBe(0);
  release();await browserExpect(page.getByRole('button',{name:'Jelaskan chart ini'})).toBeEnabled();
  await browserExpect(page.getByRole('button',{name:'Kirim',exact:true})).toBeEnabled();
  expect(captures).toBe(1);expect(requests).toBe(0);
});
it('delayed guide restore blocks sends, then assesses the preserved draft with the bound snapshot',async()=>{
  let requests=0,release!:()=>void;
  page.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/turns'))requests++;});
  await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();
  await browserExpect(page.getByRole('button',{name:'Belajar tanpa chart'})).toBeEnabled();
  await page.getByRole('button',{name:'Guide Me',exact:true}).click();
  await browserExpect(page.getByLabel('Pertanyaan aktif')).toBeVisible();
  await page.getByRole('button',{name:'Belajar tanpa chart'}).click();
  const wait=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/mentor/snapshots/*',async route=>{await wait;await route.fallback();});
  await page.getByRole('button',{name:'Pulihkan chart panduan'}).click();
  await assertSendBlocked('Wick berbeda dari close',()=>requests,1);
  expect(providerCalls).toBe(1);expect(state.pending?.step).toBe(1);
  release();await browserExpect(page.getByRole('button',{name:'Pulihkan chart panduan'})).toHaveCount(0);
  await page.getByRole('button',{name:'Kirim',exact:true}).click();
  await browserExpect(page.getByText('Langkah 2',{exact:true})).toBeVisible();
  expect(providerCalls).toBe(2);expect(requests).toBe(2);
});
it('refresh waits for the bound snapshot before accepting a new message',async()=>{
  await explain();let requests=0,release!:()=>void;
  page.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/turns'))requests++;});
  const wait=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/mentor/snapshots/*',async route=>{await wait;await route.fallback();});
  await page.reload();
  await assertSendBlocked('Jelaskan close candle',()=>requests,0);
  release();await browserExpect(page.getByRole('button',{name:'Kirim',exact:true})).toBeEnabled();
  await browserExpect(page.locator('.historical-canvas canvas').first()).toBeVisible();
  expect(captures).toBe(1);expect(providerCalls).toBe(1);expect(requests).toBe(0);
});
it('resume waits for its snapshot, then submits exactly once without dropping the resume action',async()=>{
  let requests=0,release!:()=>void;
  page.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/turns'))requests++;});
  await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();
  await browserExpect(page.getByRole('button',{name:'Belajar tanpa chart'})).toBeEnabled();
  await page.getByRole('button',{name:'Guide Me',exact:true}).click();
  await browserExpect(page.getByLabel('Pertanyaan aktif')).toBeVisible();
  await page.getByLabel('Pesan',{exact:true}).fill('Pertanyaan lain: apa itu margin?');
  await page.getByRole('button',{name:'Kirim',exact:true}).click();
  const resume=page.getByRole('button',{name:'Lanjutkan panduan (langkah 1)',exact:true});
  await browserExpect(resume).toBeEnabled();
  await page.getByRole('button',{name:'Belajar tanpa chart'}).click();
  const wait=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/mentor/snapshots/*',async route=>{await wait;await route.fallback();});
  await resume.click();
  await assertSendBlocked('Wick berbeda dari close',()=>requests,2);
  release();await browserExpect(page.getByLabel('Pertanyaan aktif')).toBeVisible();
  expect(requests).toBe(3);expect(providerCalls).toBe(2);
  await page.getByRole('button',{name:'Kirim',exact:true}).click();
  await browserExpect(page.getByText('Langkah 2',{exact:true})).toBeVisible();expect(providerCalls).toBe(3);
});
it('failed restore unlocks controls, keeps draft/pending, and permits a successful restore retry',async()=>{
  await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();
  await browserExpect(page.getByRole('button',{name:'Belajar tanpa chart'})).toBeEnabled();
  await page.getByRole('button',{name:'Guide Me',exact:true}).click();
  await browserExpect(page.getByLabel('Pertanyaan aktif')).toBeVisible();
  await page.getByRole('button',{name:'Belajar tanpa chart'}).click();
  const input=page.getByLabel('Pesan',{exact:true});await input.fill('Wick berbeda dari close');
  await page.route('**/api/mentor/snapshots/*',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'PROVIDER_UNAVAILABLE',message:'Simulasi gagal memuat snapshot',retryable:true})}),{times:1});
  await page.getByRole('button',{name:'Pulihkan chart panduan'}).click();
  await browserExpect(page.getByText('Simulasi gagal memuat snapshot',{exact:true})).toBeVisible();
  await browserExpect(page.getByRole('button',{name:'Pulihkan chart panduan'})).toBeEnabled();
  await browserExpect(page.getByRole('button',{name:'Keluar',exact:true})).toBeEnabled();
  await browserExpect(input).toHaveValue('Wick berbeda dari close');
  expect(state.pending?.step).toBe(1);expect(providerCalls).toBe(1);
  await page.getByRole('button',{name:'Pulihkan chart panduan'}).click();
  await browserExpect(page.getByRole('button',{name:'Pulihkan chart panduan'})).toHaveCount(0);
  await browserExpect(page.getByText('Simulasi gagal memuat snapshot',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Kirim',exact:true}).click();
  await browserExpect(page.getByText('Langkah 2',{exact:true})).toBeVisible();expect(providerCalls).toBe(2);
});
describe.each([{width:1440,height:900},{width:1024,height:768},{width:390,height:844}])('viewport $width×$height',size=>{
  it('chart resize, keyboard candle details and composer stay usable',async()=>{
    await page.setViewportSize(size);await explain();
    await browserExpect.poll(()=>page.locator('.conversation').evaluate(e=>e.scrollTop+e.clientHeight>=e.scrollHeight-2)).toBe(true);
    await page.getByText('Data candle dan sumber',{exact:true}).focus();await page.keyboard.press('Enter');
    await browserExpect(page.locator('.candle-table table')).toBeVisible();await browserExpect(page.getByRole('link',{name:'TradingView Lightweight Charts™'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await page.keyboard.press('Enter'); // collapse before viewport measurement/screenshot
    await page.getByLabel('Pesan',{exact:true}).scrollIntoViewIfNeeded();await browserExpect(page.getByLabel('Pesan',{exact:true})).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    mkdirSync('docs/uat/ta2',{recursive:true});await page.screenshot({path:`docs/uat/ta2/${size.width}x${size.height}.png`,fullPage:true});
    await page.setViewportSize({width:size.width-20,height:size.height});await page.waitForTimeout(50);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  });
});

it('Production permits chart actions without the Preview hash-only instructions',async()=>{
  await page.goto(`${url}?production=1`);
  await page.getByRole('button',{name:'Contoh chart untuk belajar'}).click();
  await browserExpect(page.getByRole('button',{name:'Jelaskan chart ini'})).toBeEnabled();
  await page.getByRole('button',{name:'Jelaskan chart ini'}).click();await page.getByRole('button',{name:'Kirim',exact:true}).click();
  await browserExpect(page.getByText('Observasi',{exact:true})).toBeVisible();
  await browserExpect(page.getByRole('link',{name:'Unduh gambar uji (clear.png)'})).toHaveCount(0);
  expect(providerCalls).toBe(1);
});

it('learning level saves with Custom Rules, survives reload, and does not call the model',async()=>{
  let saved={config:{...DEFAULT_PREFERENCES},revision:0};
  await page.route('**/api/mentor/preferences',async route=>{
    if(route.request().method()==='PUT'){
      const input=PreferencesPut.parse(route.request().postDataJSON());
      expect(input.expected_revision).toBe(saved.revision);
      saved={config:input.config,revision:saved.revision+1};
    }
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(saved)});
  });
  for(const [value,label] of [['intermediate','Intermediate — Menengah'],['expert','Expert — Lanjutan'],['beginner','Beginner — Pemula']] as const){
    await page.getByRole('button',{name:'Custom Rules',exact:true}).click();
    // D-101: the drawer states where each preference applies; it never claims free-form rules on market numbers or news
    await browserExpect(page.getByTestId('rules-scope')).toContainText('angka dan keputusan skenario tetap dari hitungan server');
    await browserExpect(page.getByTestId('rules-scope')).toContainText('Instruksi tambahan hanya dipakai pada penjelasan konsep dan gambar');
    await page.getByRole('radio',{name:label,exact:true}).check();
    await page.getByRole('textbox',{name:'Instruksi tambahan (opsional)'}).fill('Gunakan analogi dan contoh crypto.');
    await page.getByRole('button',{name:'Simpan',exact:true}).click();
    await browserExpect(page.getByRole('dialog')).toHaveCount(0);
    expect(saved.config.learning_level).toBe(value);
    expect(saved.config.additional_instruction).toBe('Gunakan analogi dan contoh crypto.');
    await page.reload();
    await page.getByRole('button',{name:'Custom Rules',exact:true}).click();
    await browserExpect(page.getByRole('radio',{name:label,exact:true})).toBeChecked();
    await browserExpect(page.getByRole('textbox',{name:'Instruksi tambahan (opsional)'})).toHaveValue('Gunakan analogi dan contoh crypto.');
    await page.getByRole('button',{name:'Batal',exact:true}).click();
  }
  expect(providerCalls).toBe(0);
});

// D-83: page scroll moves between two cards; the bounded history scrolls independently.
describe.each([{width:390,height:844},{width:375,height:560}])('mobile cards $width×$height',size=>{
  it('keeps a large chart, bounded readable history, and independent page/history scrolling',async()=>{
    await page.setViewportSize(size);
    await page.route('**/api/mentor/live',route=>route.fulfill({json:{flows:['TEXT','CHART','IMAGE','CONFIRM'],conversationId:null,reason:null,production:true,left:{http:12,generations:91,usd:0.1479}}}));
    await page.goto(`${url}?production=1`);
    await explain();
    const seed=turns[0] as {envelope:Envelope};
    const historySize=(count:number)=>{
      turns=Array.from({length:count},(_,i)=>{
        const id=crypto.randomUUID();
        return {...seed,turn_id:id,client_turn_id:crypto.randomUUID(),user_message:`Riwayat mobile ${i+1}`,
          envelope:{...seed.envelope,turn_id:id,state_version:i+1}};
      });
      version=count;
    };
    historySize(2);await page.reload();
    await browserExpect(page.locator('.msg.ai')).toHaveCount(2);
    await browserExpect(page.locator('.historical-canvas')).toBeVisible();
    const dimensions=()=>page.evaluate(()=>({page:document.documentElement.scrollHeight,
      chat:document.querySelector('.conversation')!.getBoundingClientRect().height,
      canvas:document.querySelector('.historical-canvas')!.getBoundingClientRect().height}));
    const before=await dimensions();
    historySize(12);await page.reload();
    await browserExpect(page.locator('.msg.ai')).toHaveCount(12);
    await browserExpect(page.locator('.historical-canvas')).toBeVisible();
    const after=await dimensions();
    expect(Math.abs(after.page-before.page)).toBeLessThanOrEqual(2); // history must not lengthen the page
    expect(after.chat).toBeGreaterThanOrEqual(360);expect(after.chat).toBeLessThanOrEqual(600);
    expect(after.canvas).toBeGreaterThanOrEqual(320);
    expect(after.page).toBeGreaterThan(size.height);
    const history=page.getByRole('region',{name:'Riwayat percakapan'});
    const reading=await history.evaluate(e=>({height:e.clientHeight,content:e.scrollHeight,font:parseFloat(getComputedStyle(e).fontSize),line:parseFloat(getComputedStyle(e).lineHeight)}));
    expect(reading.content).toBeGreaterThan(reading.height+100);
    expect(reading.font).toBeGreaterThanOrEqual(17);expect(reading.line).toBeGreaterThanOrEqual(27);
    await history.scrollIntoViewIfNeeded();await history.focus();await history.press('Home');
    await browserExpect.poll(()=>history.evaluate(e=>e.scrollTop)).toBe(0);
    await browserExpect(page.getByText('Riwayat mobile 1',{exact:true})).toBeInViewport();
    const pageY=await page.evaluate(()=>scrollY),box=(await history.boundingBox())!;
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.wheel(0,240);
    await browserExpect.poll(()=>history.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);
    expect(await page.evaluate(()=>scrollY)).toBe(pageY); // wheel inside chat moves history, not the page
    await history.press('Home');await browserExpect.poll(()=>history.evaluate(e=>e.scrollTop)).toBe(0);
    mkdirSync('.scratch/mobile-reading',{recursive:true});
    await page.screenshot({path:`.scratch/mobile-reading/${size.width}x${size.height}-older.png`});
    await page.mouse.move(2,size.height/2);await page.mouse.wheel(0,-240);
    await browserExpect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(pageY);
    expect(await history.evaluate(e=>e.scrollTop)).toBe(0); // page scroll leaves the history position alone
    await page.locator('.chart').scrollIntoViewIfNeeded();
    await browserExpect(page.getByRole('button',{name:'Sembunyikan chart'})).toBeVisible();
    await page.screenshot({path:`.scratch/mobile-reading/${size.width}x${size.height}-chart.png`});
    await history.scrollIntoViewIfNeeded();await history.focus();await history.press('End');
    await browserExpect.poll(()=>history.evaluate(e=>e.scrollTop+e.clientHeight>=e.scrollHeight-2)).toBe(true);
    await browserExpect(page.locator('.msg.ai').last()).toBeInViewport();
    await browserExpect(page.locator('.ai-budget summary')).toHaveText('AI tersedia · 12 request API tersisa');
    await browserExpect(page.locator('.ai-budget p')).toBeHidden();await page.locator('.ai-budget summary').click();
    await browserExpect(page.locator('.ai-budget p')).toContainText('USD 0.1479');await page.locator('.ai-budget summary').click();
    await page.getByRole('button',{name:/Pilih mode/}).click();
    await browserExpect(page.locator('.chart')).toBeVisible();
    await page.getByRole('button',{name:'Guide Me',exact:true}).click();
    const active=page.getByLabel('Pertanyaan aktif');await browserExpect(active).toContainText('Langkah 1');
    expect(await active.locator('p').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(17);
    await active.scrollIntoViewIfNeeded();await browserExpect(active).toBeInViewport();
    await page.getByRole('button',{name:'Kirim',exact:true}).scrollIntoViewIfNeeded();
    await browserExpect(page.getByLabel('Pesan',{exact:true})).toBeInViewport();
    await browserExpect(page.getByRole('button',{name:'Kirim',exact:true})).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`.scratch/mobile-reading/${size.width}x${size.height}.png`,fullPage:true});
    expect(pageErrors).toEqual([]);
  });
});
