import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";

export interface UnionFlowData extends Record<string, unknown> {
  isCollapsed: boolean;
}

export type UnionFlowNode = Node<UnionFlowData, "union">;

export function UnionNode({ data }: NodeProps<UnionFlowNode>) {
  return (
    <div
      className={`bn-union-node ${data.isCollapsed ? "bn-union-node--collapsed" : ""}`}
      aria-hidden="true"
    >
      <Handle
        type="target"
        position={Position.Top}
        className="bn-handle"
        isConnectable={false}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        className="bn-handle"
        isConnectable={false}
      />
    </div>
  );
}
