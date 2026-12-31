import { useMemo } from 'react'
import type { GraphEdge, GraphNode } from '@llmwiki/contracts'
import { computeNodeInfo } from '../lib/node-info'

export interface NodeDetailProps {
  node: GraphNode | undefined
  edges: GraphEdge[]
  nodeMap: Map<string, GraphNode>
  onSelectNode: (id: string) => void
}

/** Memoizes the relationship details shared by graph detail panels. */
export function useNodeInfo(node: GraphNode | undefined, edges: GraphEdge[], nodeMap: Map<string, GraphNode>) {
  return useMemo(() => computeNodeInfo(node, edges, nodeMap), [node, edges, nodeMap])
}
