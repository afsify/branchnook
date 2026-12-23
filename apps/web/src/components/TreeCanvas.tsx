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
import { buildRenderGraph } from "../tree/buildRenderGraph";
import { layoutRenderGraph } from "../tree/layoutTree";
import type { CanonicalFamilyTree, LayoutResult } from "../tree/types";
import { PersonNode, type PersonFlowNode } from "./PersonNode";
import { UnionNode, type UnionFlowNode } from "./UnionNode";

export interface CenterRequest {
  personId: string;
  nonce: number;
}

interface TreeCanvasProps {
  tree: CanonicalFamilyTree;
  selectedPersonId: string | null;
  collapsedIds: readonly string[];
  centerRequest: CenterRequest | null;
  onSelectPerson: (personId: string) => void;
  onToggleCollapse: (personId: string) => void;
}

const nodeTypes = {
  person: PersonNode,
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

function TreeCanvasInner({
  tree,
  selectedPersonId,
  collapsedIds,
  centerRequest,
  onSelectPerson,
  onToggleCollapse,
}: TreeCanvasProps) {
  const { zoomIn, zoomOut, fitView, setCenter, getZoom } = useReactFlow();
  const [layout, setLayout] = useState<LayoutResult | null>(null);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [showMiniMap, setShowMiniMap] = useState<boolean>(
    () => !isPhoneViewport()
  );
  const hasInitialFitRef = useRef(false);
  const lastHandledCenterNonceRef = useRef<number | null>(null);

  const renderGraph = useMemo(
    () => buildRenderGraph(tree, { collapsedPersonIds: collapsedIds }),
    [tree, collapsedIds]
  );

  useEffect(() => {
    let active = true;
    setLayoutError(null);

    layoutRenderGraph(renderGraph)
      .then((result) => {
        if (!active) return;
        setLayout(result);
      })
      .catch((err) => {
        if (!active) return;
        setLayoutError(
          err instanceof Error ? err.message : "Failed to lay out tree"
        );
      });

    return () => {
      active = false;
    };
  }, [renderGraph]);

  // Fit tree once on initial layout only—never reset viewport on selection or collapse/expand.
  useEffect(() => {
    if (!layout || hasInitialFitRef.current) return;
    hasInitialFitRef.current = true;
    const raf = requestAnimationFrame(() => {
      void fitView({ padding: 0.16, duration: 0 });
    });
    return () => cancelAnimationFrame(raf);
  }, [layout, fitView]);

  // Center on explicitly requested person (search or "Open on tree") at current zoom.
  useEffect(() => {
    if (!centerRequest || !layout) return;
    if (lastHandledCenterNonceRef.current === centerRequest.nonce) return;

    const targetNode = layout.nodes.find(
      (n) => n.kind === "person" && n.id === centerRequest.personId
    );
    if (!targetNode) return;

    lastHandledCenterNonceRef.current = centerRequest.nonce;
    const duration = prefersReducedMotion() ? 0 : 180;
    const currentZoom = getZoom();
    void setCenter(
      targetNode.x + targetNode.width / 2,
      targetNode.y + targetNode.height / 2,
      { zoom: currentZoom, duration }
    );
  }, [centerRequest, layout, setCenter, getZoom]);

  const flowNodes: Node[] = useMemo(() => {
    if (!layout) return [];
    return layout.nodes.map((node) => {
      if (node.kind === "person") {
        const flowNode: PersonFlowNode = {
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
  }, [layout, selectedPersonId, onSelectPerson, onToggleCollapse]);

  const flowEdges: Edge[] = useMemo(() => {
    if (!layout) return [];
    return layout.edges.map((edge) => {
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
  }, [layout]);

  const motionDuration = prefersReducedMotion() ? 0 : 180;

  return (
    <div className="bn-canvas-section">
      <div className="bn-toolbar" role="toolbar" aria-label="Tree controls">
        <div className="bn-toolbar-group">
          <button
            type="button"
            className="bn-control-btn"
            onClick={() => void zoomIn({ duration: motionDuration })}
            aria-label="Zoom in"
          >
            Zoom +
          </button>
          <button
            type="button"
            className="bn-control-btn"
            onClick={() => void zoomOut({ duration: motionDuration })}
            aria-label="Zoom out"
          >
            Zoom −
          </button>
          <button
            type="button"
            className="bn-control-btn bn-control-btn--accent"
            onClick={() =>
              void fitView({ padding: 0.16, duration: motionDuration })
            }
            aria-label="Fit tree"
          >
            Fit tree
          </button>
        </div>

        <button
          type="button"
          className="bn-control-btn"
          onClick={() => setShowMiniMap((prev) => !prev)}
          aria-pressed={showMiniMap}
        >
          {showMiniMap ? "Hide mini-map" : "Show mini-map"}
        </button>
      </div>

      <div
        className="bn-canvas-frame"
        aria-label="Interactive family tree canvas"
      >
        {layoutError ? (
          <div className="bn-canvas-fallback" role="alert">
            Unable to render tree layout: {layoutError}
          </div>
        ) : (
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            minZoom={0.25}
            maxZoom={2}
            panOnDrag
            zoomOnPinch
            zoomOnScroll={false}
            preventScrolling={false}
            nodesDraggable={false}
            nodesConnectable={false}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={24} size={1} color="var(--bn-grid-dot)" />
            {showMiniMap && (
              <MiniMap
                pannable
                zoomable
                onClick={(_event, position) => {
                  void setCenter(position.x, position.y, {
                    zoom: getZoom(),
                    duration: motionDuration,
                  });
                }}
                className="bn-minimap"
                nodeColor={(node) =>
                  node.type === "union"
                    ? "var(--bn-amber)"
                    : "var(--bn-forest-green)"
                }
                maskColor="var(--bn-minimap-mask)"
              />
            )}
          </ReactFlow>
        )}
      </div>
    </div>
  );
}

export function TreeCanvas(props: TreeCanvasProps) {
  return (
    <ReactFlowProvider>
      <TreeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
