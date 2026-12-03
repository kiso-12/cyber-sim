import {useMemo, useEffect} from 'react';
import {ReactFlow, Background, Controls, MiniMap, useNodesState, useEdgesState, type Node, type Edge} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import scenario from '../scenarios/domain-change.json';
import type {Transaction} from '../simulation/engine';
export function DeviceIcon({kind}:{kind:string}) {
  return <svg viewBox="0 0 32 32" width="27" height="27" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">{kind==='cloud'?<path d="M8 24a6 6 0 0 1-1-12 9 9 0 0 1 17-1 6.5 6.5 0 0 1 0 13Z"/>:kind==='client'?<><rect x="4" y="5" width="24" height="17" rx="2"/><path d="M16 22v5M10 27h12"/></>:kind==='gateway'?<><path d="M16 3 27 7v9c0 7-11 13-11 13S5 23 5 16V7Z"/><path d="m11 16 4 4 7-9"/></>:<><rect x="5" y="4" width="22" height="24" rx="3"/><path d="M5 12h22M5 20h22M9 8h2m-2 8h2m-2 8h2"/>{kind==='mail'&&<path d="m16 14 3 3 4-3"/>}</>}</svg>;
}
export function Network({selected,onSelect,tx}:{selected:string;onSelect:(id:string)=>void;tx?:Transaction}){
 const initial=useMemo(()=>scenario.devices.map(d=>({id:d.id,position:{x:d.x,y:d.y},data:{label:<div className="device"><DeviceIcon kind={d.kind}/><div><strong>{d.label}</strong><span>{d.zone}</span></div></div>},style:{width:196},ariaLabel:d.label,selected:d.id===selected})),[]);
 const [nodes,setNodes,onNodesChange]=useNodesState<Node>(initial);
 const [edges,setEdges,onEdgesChange]=useEdgesState<Edge>([]);
 useEffect(()=>setNodes(ns=>ns.map(n=>({...n,selected:n.id===selected}))),[selected,setNodes]);
 useEffect(()=>setEdges(scenario.links.map(([source,target])=>{
   const active=tx?.route.some((n,i)=>i>0&&((tx.route[i-1]===source&&n===target)||(tx.route[i-1]===target&&n===source)));
   return {id:`${source}-${target}`,source,target,type:'straight',animated:!!active,label:active?'SMTP':undefined,style:{stroke:active?(tx?.accepted?'#32b8ac':'#e49b51'):'#405568',strokeWidth:active?3:1.5},markerEnd:undefined};
 })),[tx,setEdges]);
 return <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onNodeClick={(_,node)=>onSelect(node.id)} fitView fitViewOptions={{padding:0.18}} minZoom={0.35} maxZoom={1.8} nodesConnectable={false} deleteKeyCode={null} colorMode="dark" proOptions={{hideAttribution:false}} aria-label="仮想ネットワーク構成図"><Background color="#293d4b" gap={24}/><Controls showInteractive={false}/><MiniMap pannable zoomable nodeColor={n=>n.id===selected?'#32b8ac':'#456072'} maskColor="rgba(9,20,29,.6)"/><span className="graph-note">ドラッグで配置・移動 / スクロールでズーム</span></ReactFlow>;
}
