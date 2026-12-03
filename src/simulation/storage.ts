import { initialState, reducer, type State, type Origin, type Scope } from './engine';
export const STORAGE_KEY='cybersim:r06-autumn-q2:phase1:v1';
const origins=['pc','business','internet']; const scopes=['all','company','none'];
// Rebuild from validated actions, so saved derived results are never authoritative.
export function restore(raw: string | null): State {
  if(!raw)return initialState();
  try {
    const data=JSON.parse(raw);
    if(data.version!==1 || !Array.isArray(data.actions))return initialState();
    let state=initialState();
    for(const a of data.actions){
      if(!a || !['send','configure'].includes(a.type) || typeof a.at!=='string' || !Number.isFinite(Date.parse(a.at)))throw Error();
      if(a.type==='configure'){
        if(!origins.includes(a.origin)||!scopes.includes(a.scope))throw Error();
        state=reducer(state,{type:'configure',origin:a.origin as Origin,scope:a.scope as Scope,at:a.at});
      }else{
        if(!a.draft||!origins.includes(a.draft.origin)||typeof a.draft.from!=='string'||typeof a.draft.to!=='string')throw Error();
        state=reducer(state,{type:'send',draft:a.draft,at:a.at});
      }
    }
    return state;
  } catch {return initialState();}
}
export function serialize(state: State): string {
  return JSON.stringify({version:1,actions:state.history.map(h=>{
    if(h.kind==='config')return {type:'configure',at:h.at,...h.change};
    const t=state.transactions.find(t=>t.id===h.transactionId)!;
    return {type:'send',at:h.at,draft:{origin:t.origin,from:t.from,to:t.to}};
  })});
}
