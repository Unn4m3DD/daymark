import { createFileRoute } from "@tanstack/react-router";
import { api } from "../api.server";
const handler = ({ request }: { request: Request }) => api(request);
export const Route = createFileRoute("/api/$")({
  server: {
    handlers: { GET: handler, POST: handler, PUT: handler, DELETE: handler },
  },
});
