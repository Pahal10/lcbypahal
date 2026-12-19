import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import onboardHtml from "@/static/onboard-v2.html?raw";

// Video-led interactive onboarding (clips in /public/video). Self-contained HTML page,
// served here so that /onboard-v2 resolves through the app router on every host.
export const Route = createFileRoute("/onboard-v2")({
  server: {
    handlers: {
      GET: async () =>
        new Response(onboardHtml, {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "X-Robots-Tag": "noindex",
          },
        }),
    },
  },
});
