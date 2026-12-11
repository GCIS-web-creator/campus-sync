'use client';

import { useMemo, type ReactNode } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';

export type PlanetResearchFlowBranch = {
  id: string;
  branchId: string;
  title: string;
  description: string;
  costMp: number;
  requiredStage: number;
  state: 'available' | 'stage_locked' | 'parent_locked' | 'purchased';
  action: ReactNode;
  onOpen: () => void;
};

type ResearchNodeData = {
  title: string;
  description: string;
  kind: 'root' | 'branch';
  stateLabel: string;
  costMp?: number;
  requiredStage?: number;
  purchased: boolean;
  action?: ReactNode;
};

type ResearchNode = Node<ResearchNodeData, 'research'>;

function ResearchNodeCard({ data }: NodeProps<ResearchNode>) {
  const root = data.kind === 'root';
  return (
    <article className={'w-[248px] rounded-2xl border p-3 shadow-lg ' + (root
      ? 'border-cyan-400/60 bg-gradient-to-br from-cyan-950 to-slate-900 text-white'
      : data.purchased
        ? 'border-emerald-500/40 bg-emerald-950/90 text-white'
        : 'border-slate-500/50 bg-slate-900 text-white')}>
      <Handle type="target" position={Position.Top} className="!h-2.5 !w-2.5 !border-2 !border-slate-950 !bg-cyan-400" />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[9px] font-black tracking-widest text-cyan-300">{root ? 'RESEARCH FOUNDATION' : 'RESEARCH FIELD'}</p>
          <h4 className="mt-1 text-xs font-black leading-5">{data.title}</h4>
        </div>
        <span className={'shrink-0 rounded-full px-2 py-1 text-[8px] font-black ' + (data.purchased ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/10 text-slate-200')}>
          {data.stateLabel}
        </span>
      </div>
      <p className="mt-1.5 line-clamp-2 text-[9px] leading-4 text-slate-300">{data.description}</p>
      {!root && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[9px] font-bold text-slate-300">{data.costMp?.toLocaleString('ja-JP')} MP · Stage {data.requiredStage}</span>
        </div>
      )}
      {data.action && <div className="nodrag nopan mt-2">{data.action}</div>}
      <Handle type="source" position={Position.Bottom} className="!h-2.5 !w-2.5 !border-2 !border-slate-950 !bg-cyan-400" />
    </article>
  );
}

const nodeTypes = { research: ResearchNodeCard };

export default function PlanetResearchFlow({
  branches,
  isDarkMode = false,
}: {
  branches: PlanetResearchFlowBranch[];
  isDarkMode?: boolean;
}) {
  const nodes = useMemo<ResearchNode[]>(() => {
    const root: ResearchNode = {
      id: 'research-root',
      type: 'research',
      position: { x: 390, y: 8 },
      data: {
        title: '基礎研究の確立',
        description: '13の研究分野につながる文明研究の起点',
        kind: 'root',
        stateLabel: '解放済み',
        purchased: true,
      },
      draggable: false,
    };
    const items = branches.map((branch, index): ResearchNode => ({
      id: branch.id,
      type: 'research',
      position: { x: 24 + (index % 3) * 330, y: 150 + Math.floor(index / 3) * 145 },
      data: {
        title: branch.title,
        description: branch.description,
        kind: 'branch',
        stateLabel: branch.state === 'purchased'
          ? '解放済み'
          : branch.state === 'available'
            ? '研究可能'
            : branch.state === 'stage_locked'
              ? 'Stage待ち'
              : '前提研究待ち',
        costMp: branch.costMp,
        requiredStage: branch.requiredStage,
        purchased: branch.state === 'purchased',
        action: branch.action,
      },
      draggable: false,
    }));
    return [root, ...items];
  }, [branches]);

  const edges = useMemo<Edge[]>(() => branches.map(branch => ({
    id: 'research-edge-' + branch.id,
    source: 'research-root',
    target: branch.id,
    type: 'smoothstep',
    style: {
      stroke: branch.state === 'purchased' ? '#10b981' : '#64748b',
      strokeWidth: branch.state === 'purchased' ? 2.2 : 1.2,
      opacity: branch.state === 'purchased' ? 0.9 : 0.55,
    },
  })), [branches]);

  return (
    <div className={'overflow-hidden rounded-2xl border ' + (isDarkMode ? 'border-slate-700 bg-slate-950' : 'border-slate-200 bg-slate-950')}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 px-3 py-2 text-[10px] text-slate-300">
        <span>研究ノードを選択して分野を開放・研究できます。</span>
        <span>ドラッグで移動 · ホイールで拡大・縮小</span>
      </div>
      <div className="h-[760px] w-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.14, minZoom: 0.36, maxZoom: 0.9 }}
          minZoom={0.32}
          maxZoom={1.35}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          panOnDrag
          zoomOnScroll
          zoomOnPinch
          proOptions={{ hideAttribution: false }}
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#334155" />
          <MiniMap pannable zoomable position="bottom-left" maskColor="rgba(2,6,23,.62)"
            nodeColor={node => node.data && (node.data as ResearchNodeData).purchased ? '#10b981' : '#64748b'} />
          <Controls position="bottom-right" />
        </ReactFlow>
      </div>
    </div>
  );
}
