import React, { lazy, Suspense } from "react";
// Lingo is Japanese only (English was removed 2026-12-12 at 애쉬's request).
const Japanese = lazy(() => import("./lingo/Japanese.jsx"));
export default function Lingo() {
  return (
    <Suspense fallback={<p role="status">불러오는 중…</p>}>
      <Japanese />
    </Suspense>
  );
}
