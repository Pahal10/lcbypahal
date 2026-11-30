import { createFileRoute } from "@tanstack/react-router";
import { DeleteAccountPage } from "@/pages/delete-account";
import { buildHead } from "@/lib/i18n";

export const Route = createFileRoute("/delete-account")({
  head: () => buildHead("en", "/delete-account", { noindex: true }),
  component: DeleteAccountPage,
});
