import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import onboardHtml from "@/static/onboard.html?raw";

// Interactive onboarding demo. It's a self-contained HTML page (own styles and script),
// served here so that /onboard resolves through the app router on every host.
export const Route = createFileRoute("/onboard")({
  server: {
    handlers: {
      GET: async () =>
        new Response(onboardHtml, {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        }),
    },
  },
});
