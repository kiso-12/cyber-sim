import { describe,it,expect } from 'vitest';
import { initialState,simulate,reducer,domain,progress,isSafe,type Draft,type Origin,type State } from './engine';
import {restore,serialize} from './storage';
const at='2026-12-03T03:00:00.000Z';
const draft=(origin:Origin='pc',to='user@outside.example',from='staff@a-sha.co.jp'):Draft=>({origin,from,to});
const send=(s:State,d:Draft)=>reducer(s,{type:'send',draft:d,at});
const config=(s:State,origin:Origin,scope:'all'|'company'|'none')=>reducer(s,{type:'configure',origin,scope,at});
describe('表1・表2の初期条件',()=>{
 it.each([
  ['internet','staff@a-sha.co.jp',true,1,true],
  ['internet','staff@outside.example',false,4,false],
  ['pc','staff@a-sha.co.jp',true,2,true],
  ['pc','staff@outside.example',true,2,false],
  ['business','staff@a-sha.co.jp',true,3,true],
  ['business','staff@outside.example',false,4,false],
 ] as const)('%s → %s', (origin,to,accepted,rule,local)=>{
  const t=simulate(draft(origin,to),initialState().rules,1,at);
  expect(t).toMatchObject({accepted,rule,local});
  expect(t.events.filter(e=>e.phase==='受信')).toHaveLength(accepted?1:0);
  expect(t.route[0]).toBe(origin==='internet'?'external':origin);
  expect(t.route.at(-1)).toBe(accepted&&!local?'external':'mail');
 });
 it('送信元を詐称しても接続元区分は変わらない',()=>{
  expect(simulate(draft('internet','target@outside.example','ceo@a-sha.co.jp'),initialState().rules,1,at).accepted).toBe(false);
 });
 it('自社ドメインは大文字小文字を区別せず完全一致、サブドメイン・類似名は含めない',()=>{
  expect(simulate(draft('internet',' A@A-SHA.CO.JP '),initialState().rules,1,at).local).toBe(true);
  for(const to of ['a@sub.a-sha.co.jp','a@evil-a-sha.co.jp','a@a-sha.co.jp.evil.example','a@z-sha.co.jp'])expect(simulate(draft('internet',to),initialState().rules,1,at).accepted).toBe(false);
 });
 it('判定は不正なメールアドレスを受け付けない',()=>{
  for(const a of ['','hello','a@b','a@@b.example','a b@c.example','a@-x.example','a@x..example','a@x.example\nINJECT'])expect(domain(a)).toBe(null);
  expect(()=>simulate(draft('pc','bad'),initialState().rules,1,at)).toThrow();
 });
});
describe('設定変更・ログ・状態',()=>{
 it('同じ通信の許否が変更され、過去の結果は送信時点のまま保持される',()=>{
  let s=initialState();s=config(s,'business','all');s=send(s,draft('business'));
  s=config(s,'business','company');s=send(s,draft('business'));
  expect(s.transactions.map(t=>t.accepted)).toEqual([true,false]);
  expect(s.transactions[0].rules.business).toBe('all');
  expect(s.transactions[1].rules.business).toBe('company');
  expect(s.history.map(e=>e.id)).toEqual([1,2,3,4]);
  expect(s.history.filter(h=>h.kind==='send').map(h=>h.transactionId)).toEqual(s.transactions.map(t=>t.id));
  expect(s.transactions[1].events.map(e=>e.phase)).toEqual(['送信','経由','拒否']);
 });
 it('第三者中継の許可・拒否の変化と全拒否を反映する',()=>{
  const all=config(initialState(),'internet','all');
  expect(simulate(draft('internet'),all.rules,1,at).accepted).toBe(true);
  const denied=config(all,'internet','none');
  expect(simulate(draft('internet','a@a-sha.co.jp'),denied.rules,2,at).rule).toBe(4);
 });
 it('純粋関数として入力状態を変更せず同じ設定は履歴を増やさない',()=>{
  const original=initialState();const snapshot=JSON.stringify(original);send(original,draft());
  expect(JSON.stringify(original)).toBe(snapshot);
  expect(config(original,'business','company')).toBe(original);
 });
 it('設定だけでは完了せず比較観察が必要',()=>{
  let s=initialState();expect(Object.values(progress(s)).some(Boolean)).toBe(false);
  s=config(s,'business','all');s=send(s,draft('business'));s=config(s,'business','company');s=send(s,draft('business'));
  s=send(s,draft('pc'));s=send(s,draft('internet','staff@a-sha.co.jp'));s=send(s,draft('internet'));
  expect(Object.values(progress(s)).every(Boolean)).toBe(true);expect(isSafe(s.rules)).toBe(true);
  s=config(s,'internet','all');expect(isSafe(s.rules)).toBe(false);
 });
 it('比較では同じ送信元・宛先と、許可の後の拒否が必要',()=>{
  let s=send(initialState(),draft('business'));s=config(s,'business','all');s=send(s,draft('business'));s=config(s,'business','company');
  s=send(s,draft('business','different@outside.example'));expect(progress(s).businessDenied).toBe(false);
  s=send(s,draft('business'));expect(progress(s).businessDenied).toBe(true);
 });
 it('リセットは全履歴・通信・進捗と設定を初期化する',()=>{
  const s=send(config(initialState(),'internet','all'),draft('internet'));
  expect(reducer(s,{type:'reset'})).toEqual(initialState());
 });
});
describe('localStorageの復元',()=>{
 it('操作ジャーナルから設定・ログ・通信・進捗を再構成する',()=>{
  let s=config(initialState(),'business','all');s=send(s,draft('business'));s=config(s,'business','company');s=send(s,draft('business'));
  expect(restore(serialize(s))).toEqual(s);
  expect(restore(serialize(initialState()))).toEqual(initialState());
 });
 it.each([null,'broken','{}','{"version":9,"actions":[]}','{"version":1,"actions":[null]}',JSON.stringify({version:1,actions:[{type:'configure',origin:'fake',scope:'all',at}]}),JSON.stringify({version:1,actions:[{type:'send',draft:draft('pc','bad'),at}]}),JSON.stringify({version:1,actions:[{type:'send',draft:draft(),at:'bad'}]})])('壊れたデータは安全に初期状態へ戻す: %s',raw=>{
  expect(restore(raw)).toEqual(initialState());
 });
});
