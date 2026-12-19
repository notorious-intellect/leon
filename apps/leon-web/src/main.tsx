import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { App } from "./App.tsx";
import "./styles.css";

const el = document.getElementById("root");
// One place for the reduced-motion rule: every motion component honours it.
if (el) createRoot(el).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);