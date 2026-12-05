import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing renderer root.");
}

createRoot(root).render(
  <main>
    <h1>Luna</h1>
    <svg
      aria-hidden="true"
      viewBox="0 0 100 132"
      width="110"
      height="145"
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="50" cy="24" r="20" />
      <path d="M50 44v46m0-31L23 79m27-20 27 20M50 90l-23 37m23-37 23 37" />
    </svg>
  </main>,
);
