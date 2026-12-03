import scenario from '../scenarios/domain-change.json';
export type Origin = 'pc' | 'business' | 'internet';
export type Scope = 'company' | 'all' | 'none';
export type Rules = Record<Origin, Scope>;
export type Draft = { origin: Origin; from: string; to: string };
export type Event = { phase: string; device: string; message: string };
export type Transaction = Draft & { id: number; at: string; rules: Rules; accepted: boolean; local: boolean; rule: number; route: string[]; events: Event[] };
export type Entry = { id: number; at: string; kind: 'config' | 'send'; text: string; transactionId?: number; change?: {origin:Origin;scope:Scope} };
export type State = { version: 1; rules: Rules; transactions: Transaction[]; history: Entry[]; nextId: number };
export const originLabels: Record<Origin,string> = { pc:'PC-LAN', business:'業務サーバ', internet:'インターネット' };
export const scopeLabels: Record<Scope,string> = { company:'自社ドメインのみ', all:'全ドメイン', none:'拒否' };
export const initialState = (): State => ({version:1,rules:{internet:'company',pc:'all',business:'company'},transactions:[],history:[],nextId:1});
export function domain(address: string): string | null {
  const value=address.trim();
  if(value.length>254 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(value)) return null;
  return value.slice(value.lastIndexOf('@')+1).toLowerCase();
}
export function simulate(draft: Draft, rules: Rules, id: number, at: string): Transaction {
  const recipient = domain(draft.to);
  if(!domain(draft.from) || !recipient) throw new Error('送信元・宛先を user@example.net の形式で入力してください。');
  const local=recipient===scenario.domain;
  const scope=rules[draft.origin];
  const accepted=scope==='all' || (scope==='company' && local);
  const rule=accepted?({internet:1,pc:2,business:3}[draft.origin]):4;
  const inbound: Record<Origin,string[]> = {pc:['pc','fw','mail'],business:['business','switch','fw','mail'],internet:['external','internet','fw','mail']};
  const route=[...inbound[draft.origin],...(accepted && !local?['fw','internet','external']:[])];
  const events: Event[]=[
    {phase:'送信',device:draft.origin==='internet'?'社外メールサーバ':originLabels[draft.origin],message:`SMTP受付要求 ${draft.from} → ${draft.to}`},
    {phase:'経由',device:'ファイアウォール',message:'仮想経路を通過（FW制御の判定は対象外）'},
    {phase:accepted?'許可':'拒否',device:'メールサーバ',message:`表2対応ルール ${rule} / 接続元=${originLabels[draft.origin]} / 宛先=${recipient} / ${accepted?'転送許可':'中継拒否'}`},
  ];
  if(accepted)events.push({phase:local?'格納':'中継',device:'メールサーバ',message:local?'自社宛メールを仮想メールボックスに格納':'外部メールサーバへ仮想SMTP転送'});
  if(accepted)events.push({phase:'受信',device:local?'自社メールボックス':'社外メールサーバ',message:'仮想受信完了（実メール送信なし）'});
  return {...draft,from:draft.from.trim(),to:draft.to.trim(),id,at,rules:{...rules},accepted,local,rule,route,events};
}
export type Action = {type:'send';draft:Draft;at:string}|{type:'configure';origin:Origin;scope:Scope;at:string}|{type:'reset'};
export function reducer(state: State, action: Action): State {
  if(action.type==='reset')return initialState();
  if(action.type==='configure'){
    if(state.rules[action.origin]===action.scope)return state;
    return {...state,rules:{...state.rules,[action.origin]:action.scope},nextId:state.nextId+1,history:[...state.history,{id:state.nextId,at:action.at,kind:'config',change:{origin:action.origin,scope:action.scope},text:`${originLabels[action.origin]}：${scopeLabels[state.rules[action.origin]]} → ${scopeLabels[action.scope]}`} ]};
  }
  const tx=simulate(action.draft,state.rules,state.nextId,action.at);
  return {...state,nextId:state.nextId+1,transactions:[...state.transactions,tx],history:[...state.history,{id:tx.id,at:tx.at,kind:'send',transactionId:tx.id,text:`通信 #${tx.id} ${originLabels[tx.origin]} → ${tx.to}：${tx.accepted?'許可':'拒否'}`} ]};
}
export function progress(state: State): Record<string,boolean> {
  const tx=state.transactions;
  const permissive=tx.filter(t=>t.origin==='business'&&!t.local&&t.accepted&&t.rules.business==='all');
  return {
    businessAllowed:permissive.length>0,
    businessDenied:permissive.some(before=>tx.some(t=>t.id>before.id&&t.origin==='business'&&!t.accepted&&t.from===before.from&&t.to===before.to&&t.rules.business==='company')),
    pcAllowed:tx.some(t=>t.origin==='pc'&&!t.local&&t.accepted),
    incomingAllowed:tx.some(t=>t.origin==='internet'&&t.local&&t.accepted),
    thirdPartyDenied:tx.some(t=>t.origin==='internet'&&!t.local&&!t.accepted),
  };
}
export function isSafe(rules: Rules){return rules.internet==='company'&&rules.pc==='all'&&rules.business==='company';}
