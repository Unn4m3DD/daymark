import {
  HeadContent,
  Scripts,
  Outlet,
  createRootRoute,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import "../style.css";
const client = new QueryClient();
function App() {
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.theme || "dark";
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, []);
  return (
    <QueryClientProvider client={client}>
      <Outlet />
    </QueryClientProvider>
  );
}
export const Route = createRootRoute({
  component: App,
  shellComponent: ({ children }) => (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
        <title>Daymark</title>
        <link rel="icon" href="/mark.svg" />
        <link rel="manifest" href="/app.webmanifest" />
        <link rel="apple-touch-icon" href="/192.png" />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  ),
});
