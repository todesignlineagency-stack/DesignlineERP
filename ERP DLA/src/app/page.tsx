import DashboardPage from "@/app/dashboard/page";

/**
 * The workspace opens straight into the dashboard. Rendering it here (instead of
 * issuing a redirect) means the very first paint at "/" is the live ERP.
 */
export default function HomePage() {
  return <DashboardPage />;
}
