import { useEffect, useState } from "react";
import { Sun, Moon } from "lucide-react";
export function Theme() {
  const [light, set] = useState(false);
  useEffect(() => set(localStorage.theme === "light"), []);
  return (
    <button
      aria-label="Toggle theme"
      className="icon"
      onClick={() => {
        document.documentElement.dataset.theme = localStorage.theme = light
          ? "dark"
          : "light";
        set(!light);
      }}
    >
      {light ? <Moon /> : <Sun />}
    </button>
  );
}
export const Logo = () => (
  <strong className="logo">
    <img src="/mark.svg" />
    Daymark
  </strong>
);
