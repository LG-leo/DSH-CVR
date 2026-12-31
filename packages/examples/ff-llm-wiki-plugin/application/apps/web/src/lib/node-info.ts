import type { GraphEdge, GraphNode } from '@llmwiki/contracts'

export interface NodeInfo {
  degree: number
  sources: GraphNode[]
  topics: GraphNode[]
  pageTypes: GraphNode[]
  linkedPages: GraphNode[]
  connectedPages: GraphNode[]
}

function uniqueById(list: GraphNode[]): GraphNode[] {
  const seen = new Map<string, GraphNode>()
  for (const n of list) if (!seen.has(n.id)) seen.set(n.id, n)
  return [...seen.values()]
}

/**
 * Computes node relationship info from edges and a node map.
 * Returns degree, connected nodes by semantic type, and linked pages.
 */
export function computeNodeInfo(
  node: GraphNode | undefined,
  edges: GraphEdge[],
  nodeMap: Map<string, GraphNode>,
): NodeInfo | null {
  if (!node) return null
  const id = node.id
  const incident = edges.filter(e => e.source === id || e.target === id)
  const degree = incident.length
  const other = (e: GraphEdge) => nodeMap.get(e.source === id ? e.target : e.source)

  const sources = incident
    .filter(e => e.semantic === 'HAS_SOURCE')
    .map(other)
    .filter((n): n is GraphNode => n !== undefined && n.type === 'SOURCE')

  const topics = incident
    .filter(e => e.semantic === 'HAS_TOPIC')
    .map(other)
    .filter((n): n is GraphNode => n !== undefined && n.type === 'TOPIC')

  const pageTypes = incident
    .filter(e => e.semantic === 'HAS_TYPE')
    .map(other)
    .filter((n): n is GraphNode => n !== undefined && n.type === 'PAGE_TYPE')

  const linkedPages = incident
    .filter(e => e.semantic === 'LINKS_TO')
    .map(other)
    .filter((n): n is GraphNode => n !== undefined && n.type === 'PAGE')

  const connectedPages = incident
    .map(other)
    .filter((n): n is GraphNode => n !== undefined && n.type === 'PAGE')

  return {
    degree,
    sources: uniqueById(sources),
    topics: uniqueById(topics),
    pageTypes: uniqueById(pageTypes),
    linkedPages: uniqueById(linkedPages),
    connectedPages: uniqueById(connectedPages),
  }
}
