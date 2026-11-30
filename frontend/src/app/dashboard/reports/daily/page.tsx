import { DailyReportContainer } from "@/features/reports/presentation/DailyReportContainer";

export const metadata = {
  title: "Daily Reports | RestroInn",
  description: "End of day register balances, turnover, sales and tender reconciliation",
};

export default function DailyReportPage() {
  return <DailyReportContainer />;
}
