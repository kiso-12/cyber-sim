import {useEffect} from 'react';
import {ReactFlow, Background, Controls, MiniMap, MarkerType, useNodesState, useEdgesState, type Node, type Edge} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import scenario from '../scenarios/domain-change.json';
import type {Transaction} from '../simulation/engine';
export function DeviceIcon({kind}:{kind:string}) {
  return <svg viewBox="0 0 32 32" width="27" height="27" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">{kind==='cloud'?<path d="M8 24a6 6 0 0 1-1-12 9 9 0 0 1 17-1 6.5 6.5 0 0 1 0 13Z"/>:kind==='client'?<><rect x="4" y="5" width="24" height="17" rx="2"/><path d="M16 22v5M10 27h12"/></>:kind==='gateway'?<><path d="M16 3 27 7v9c0 7-11 13-11 13S5 23 5 16V7Z"/><path d="m11 16 4 4 7-9"/></>:<><rect x="5" y="4" width="22" height="24" rx="3"/><path d="M5 12h22M5 20h22M9 8h2m-2 8h2m-2 8h2"/>{kind==='mail'&&<path d="m16 14 3 3 4-3"/>}</>}</svg>;
}
const mailDevices = new Set(['pc', 'mail', 'fw', 'internet', 'external']);

export function Network({ selected, onSelect, tx, training, highlight }: {
  selected: string; onSelect: (id: string) => void; tx?: Transaction; training?: boolean; highlight?: string;
}) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(
    scenario.devices.filter(d => !training || mailDevices.has(d.id)).map(d => ({
      id: d.id,
      position: training && d.id === 'external' ? { x: 550, y: 20 } : { x: d.x, y: d.y },
      data: { label: <div className="device"><DeviceIcon kind={d.kind} /><div><strong>{d.label}</strong><span>{d.zone}</span></div></div> },
      style: { width: 206 },
      ariaLabel: d.label,
    })),
  );

  useEffect(() => setNodes(nodes => nodes.map(node => ({
    ...node, selected: node.id === selected, className: node.id === highlight ? 'guide-node' : undefined,
  }))), [selected, highlight, setNodes]);

  const edges: Edge[] = scenario.links
    .filter(([a, b]) => !training || (mailDevices.has(a) && mailDevices.has(b)))
    .map(([source, target]) => {
      const route = tx?.route ?? [];
      const forward = route.some((id, i) => id === source && route[i + 1] === target);
      const reverse = route.some((id, i) => id === target && route[i + 1] === source);
      const active = forward || reverse;
      const color = active ? (tx?.accepted ? '#087f70' : '#b64e20') : '#78929e';
      const marker = { type: MarkerType.ArrowClosed, color };
      return {
        id: `${source}-${target}`, source, target, type: 'straight', animated: active,
        style: { stroke: color, strokeWidth: active ? 3 : 1.5 },
        markerEnd: forward ? marker : undefined,
        markerStart: reverse ? marker : undefined,
      };
    });

  return (
    <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange}
      onNodeClick={(_, node) => onSelect(node.id)}
      fitView fitViewOptions={{ padding: 0.17 }} minZoom={0.25} maxZoom={1.8} nodesConnectable={false}
      deleteKeyCode={null} colorMode="light" aria-label="仮想ネットワーク構成図"
      ariaLabelConfig={{ 'controls.zoomIn.ariaLabel': '構成図を拡大', 'controls.zoomOut.ariaLabel': '構成図を縮小', 'controls.fitView.ariaLabel': '構成図全体を表示' }}>
      <Background color="#d4e1e6" gap={24} />
      <Controls showInteractive={false} />
      {!training && <MiniMap pannable zoomable nodeColor={node => node.id === selected ? '#087f70' : '#9db5c1'} maskColor="#e5eef1a0" />}
    </ReactFlow>
  );
}
