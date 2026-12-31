import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { CenterRequest } from "../components/TreeCanvas";
import { UnionNode, type UnionFlowNode } from "../components/UnionNode";
import { buildRenderGraph } from "../tree/buildRenderGraph";
import { layoutRenderGraph } from "../tree/layoutTree";
import type { CanonicalFamilyTree, LayoutResult } from "../tree/types";
import { DemoPersonNode, type DemoPersonFlowNode } from "./DemoPersonNode";

interface DemoTreeCanvasProps {
  tree: CanonicalFamilyTree;
  selectedPersonId: string | null;
  collapsedIds: readonly string[];
  centerRequest: CenterRequest | null;
  fitRequestNonce: number;
  showMiniMap: boolean;
  onSelectPerson: (personId: string) => void;
  onToggleCollapse: (personId: string) => void;
}

const nodeTypes = {
  person: DemoPersonNode,
  union: UnionNode,
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isPhoneViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 768;
}

function DemoTreeCanvasInner({
  tree,
  selectedPersonId,
  collapsedIds,
  centerRequest,
  fitRequestNonce,
  showMiniMap,
  onSelectPerson,
  onToggleCollapse,
}: DemoTreeCanvasProps) {
  const { zoomIn, zoomOut, fitView, setCenter, getZoom } = useReactFlow();
  const [layoutState, setLayoutState] = useState<{
    graph: ReturnType<typeof buildRenderGraph>;
    result: LayoutResult;
  } | null>(null);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [layoutRetryNonce, setLayoutRetryNonce] = useState(0);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const canvasFrameRef = useRef<HTMLDivElement | null>(null);
  const hasInitialFramingRef = useRef(false);
  const lastHandledCenterNonceRef = useRef<number | null>(null);
  const lastHandledFitNonceRef = useRef<number>(fitRequestNonce);

  const renderGraph = useMemo(
    () => buildRenderGraph(tree, { collapsedPersonIds: collapsedIds }),
    [tree, collapsedIds]
  );

  const layout = layoutState?.result ?? null;

  useEffect(() => {
    let active = true;
    setLayoutError(null);

    layoutRenderGraph(renderGraph)
      .then((res) => {
        if (active) setLayoutState({ graph: renderGraph, result: res });
      })
      .catch((err) => {
        if (active) {
          setLayoutError(
            err instanceof Error ? err.message : "Failed to compute tree layout"
          );
        }
      });

    return () => {
      active = false;
    };
  }, [renderGraph, layoutRetryNonce]);

  // Reset initial framing when tree scope changes significantly (e.g., Focused branch <-> Full tree or focused person branch)
  useEffect(() => {
    hasInitialFramingRef.current = false;
  }, [tree]);

  useEffect(() => {
    if (
      !layoutState ||
      layoutState.graph !== renderGraph ||
      hasInitialFramingRef.current
    ) {
      return;
    }
    hasInitialFramingRef.current = true;
    const currentLayout = layoutState.result;
    const timer = window.setTimeout(() => {
      if (isPhoneViewport() && selectedPersonId) {
        const node = currentLayout.nodes.find((n) => n.id === selectedPersonId);
        if (node) {
          // Pick the closest connected relative (prefer parent > partner > child) so BOTH cards + path frame cleanly.
          const findClosestConnected = (candidateIds: string[]) => {
            let best: (typeof currentLayout.nodes)[number] | null = null;
            let bestDist = Infinity;
            const nodeCenterX = node.x + node.width / 2;
            for (const cid of candidateIds) {
              const candidate = currentLayout.nodes.find(
                (n) => n.id === cid && n.kind === "person"
              );
              if (!candidate) continue;
              const dist = Math.abs(
                candidate.x + candidate.width / 2 - nodeCenterX
              );
              if (dist < bestDist) {
                bestDist = dist;
                best = candidate;
              }
            }
            return best;
          };

          const parentIds: string[] = [];
          const partnerIds: string[] = [];
          const childIds: string[] = [];
          for (const rel of tree.relationships) {
            if (rel.type === "parent_child") {
              if (rel.childId === node.id) parentIds.push(rel.parentId);
              else if (rel.parentId === node.id) childIds.push(rel.childId);
            } else if (rel.type === "partner") {
              if (rel.personAId === node.id) partnerIds.push(rel.personBId);
              else if (rel.personBId === node.id) partnerIds.push(rel.personAId);
            }
          }

          const pairNode =
            findClosestConnected(parentIds) ??
            findClosestConnected(partnerIds) ??
            findClosestConnected(childIds);

          const frameRect = canvasFrameRef.current?.getBoundingClientRect();
          const frameW = frameRect && frameRect.width > 0 ? frameRect.width : 310;
          const frameH = frameRect && frameRect.height > 0 ? frameRect.height : 316;

          const minX = pairNode ? Math.min(node.x, pairNode.x) : node.x;
          const maxX = pairNode
            ? Math.max(node.x + node.width, pairNode.x + pairNode.width)
            : node.x + node.width;
          const minY = pairNode ? Math.min(node.y, pairNode.y) : node.y;
          const maxY = pairNode
            ? Math.max(node.y + node.height, pairNode.y + pairNode.height)
            : node.y + node.height;

          const pairW = Math.max(1, maxX - minX);
          const pairH = Math.max(1, maxY - minY);
          const zoomToolbarOffset = 58; // reserve bottom space above zoom/Fit pill
          const usableW = Math.max(120, frameW - 36);
          const usableH = Math.max(120, frameH - zoomToolbarOffset - 24);
          const targetZoom = Number(
            Math.min(0.76, Math.max(0.56, Math.min(usableW / pairW, usableH / pairH))).toFixed(2)
          );

          const midX = (minX + maxX) / 2;
          const midY = (minY + maxY) / 2;
          const yShiftGraph = (zoomToolbarOffset / 2 - 4) / targetZoom;

          void setCenter(midX, midY + yShiftGraph, {
            zoom: targetZoom,
            duration: 0,
          });
          setZoomPercent(Math.round(targetZoom * 100));
          return;
        }
      }
      void fitView({ padding: 0.25, maxZoom: 0.82, duration: 0 });
      window.setTimeout(() => {
        setZoomPercent(Math.round(getZoom() * 100));
      }, 30);
    }, 30);
    return () => window.clearTimeout(timer);
  }, [
    layoutState,
    renderGraph,
    tree.relationships,
    selectedPersonId,
    fitView,
    setCenter,
    getZoom,
  ]);

  useEffect(() => {
    if (!layout || !centerRequest) return;
    if (lastHandledCenterNonceRef.current === centerRequest.nonce) return;
    const targetNode = layout.nodes.find((n) => n.id === centerRequest.personId);
    if (!targetNode) return;
    lastHandledCenterNonceRef.current = centerRequest.nonce;

    const currentZoom = getZoom();
    const targetZoom =
      Number.isFinite(currentZoom) && currentZoom >= 0.45 ? currentZoom : 0.85;
    void setCenter(
      targetNode.x + targetNode.width / 2,
      targetNode.y + targetNode.height / 2,
      {
        zoom: targetZoom,
        duration: prefersReducedMotion() ? 0 : 220,
      }
    );
    setZoomPercent(Math.round(targetZoom * 100));
  }, [layout, centerRequest, setCenter, getZoom]);

  useEffect(() => {
    if (fitRequestNonce === lastHandledFitNonceRef.current) return;
    lastHandledFitNonceRef.current = fitRequestNonce;
    const duration = prefersReducedMotion() ? 0 : 220;
    void fitView({ padding: 0.25, maxZoom: 0.82, duration });
    window.setTimeout(() => {
      setZoomPercent(Math.round(getZoom() * 100));
    }, duration + 30);
  }, [fitRequestNonce, fitView, getZoom]);

  const { flowNodes, flowEdges } = useMemo(() => {
    if (!layout) {
      return { flowNodes: [] as Node[], flowEdges: [] as Edge[] };
    }

    const nodes: Node[] = layout.nodes.map((node) => {
      if (node.kind === "person") {
        const flowNode: DemoPersonFlowNode = {
          id: node.id,
          type: "person",
          position: { x: node.x, y: node.y },
          data: {
            person: node.person,
            hasCollapsibleChildren: node.hasCollapsibleChildren,
            isCollapsed: node.isCollapsed,
            isSelected: selectedPersonId === node.id,
            onSelectPerson,
            onToggleCollapse,
          },
          width: node.width,
          height: node.height,
        };
        return flowNode;
      }

      const unionNode: UnionFlowNode = {
        id: node.id,
        type: "union",
        position: { x: node.x, y: node.y },
        data: { isCollapsed: node.isCollapsed },
        width: node.width,
        height: node.height,
        selectable: false,
        focusable: false,
      };
      return unionNode;
    });

    const edges: Edge[] = layout.edges.map((edge) => {
      const baseEdge: Edge = {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: "smoothstep",
        className:
          edge.relationshipKind === "adoptive"
            ? "bn-edge bn-edge--adoptive"
            : "bn-edge",
      };
      if (edge.kind === "union_to_child") {
        baseEdge.markerEnd = {
          type: MarkerType.ArrowClosed,
          width: 14,
          height: 14,
        };
      }
      return baseEdge;
    });

    return { flowNodes: nodes, flowEdges: edges };
  }, [layout, selectedPersonId, onSelectPerson, onToggleCollapse]);

  if (layoutError) {
    return (
      <div className="bn-canvas-error" role="alert">
        <p style={{ margin: "0 0 0.75rem" }}>
          Unable to lay out tree: {layoutError}
        </p>
        <button
          type="button"
          className="bn-control-btn bn-control-btn--accent"
          onClick={() => setLayoutRetryNonce((n) => n + 1)}
        >
          Retry layout
        </button>
      </div>
    );
  }

  return (
    <div className="bn-demo-canvas-wrap">
      <div
        ref={canvasFrameRef}
        className="bn-demo-canvas-frame"
        aria-label="Interactive family tree canvas"
      >
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable
          zoomOnPinch
          panOnDrag
          minZoom={0.3}
          maxZoom={2}
          onMoveEnd={(_evt, viewport) => {
            setZoomPercent(Math.round(viewport.zoom * 100));
          }}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={28} size={1} color="var(--bn-grid-dot)" />
          {showMiniMap && (
            <MiniMap
              className="bn-minimap"
              nodeStrokeWidth={2}
              pannable
              zoomable
              nodeColor="var(--bn-forest-green)"
              maskColor="var(--bn-minimap-mask)"
              bgColor="var(--bn-minimap-bg)"
            />
          )}
        </ReactFlow>

        <div
          className="bn-demo-zoom-corner"
          role="toolbar"
          aria-label="Canvas zoom controls"
        >
          <button
            type="button"
            className="bn-demo-zoom-btn"
            aria-label="Zoom out"
            onClick={() => {
              void zoomOut({ duration: prefersReducedMotion() ? 0 : 180 });
            }}
          >
            −
          </button>
          <span className="bn-demo-zoom-pct" aria-live="polite">
            {zoomPercent}%
          </span>
          <button
            type="button"
            className="bn-demo-zoom-btn"
            aria-label="Zoom in"
            onClick={() => {
              void zoomIn({ duration: prefersReducedMotion() ? 0 : 180 });
            }}
          >
            +
          </button>
          <button
            type="button"
            className="bn-demo-zoom-fit bn-demo-mobile-only"
            aria-label="Fit tree to view"
            onClick={() => {
              void fitView({
                padding: 0.25,
                maxZoom: 1,
                duration: prefersReducedMotion() ? 0 : 220,
              });
            }}
          >
            Fit
          </button>
        </div>
      </div>

      <div className="bn-demo-canvas-hint bn-demo-desktop-only" aria-hidden="true">
        Drag to pan · Scroll to zoom · Select a card for details
      </div>
    </div>
  );
}

export function DemoTreeCanvas(props: DemoTreeCanvasProps) {
  return (
    <ReactFlowProvider>
      <DemoTreeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
