import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import "./demo.css";
import { DemoApp } from "./DemoApp";

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <DemoApp />
    </StrictMode>
  );
}
