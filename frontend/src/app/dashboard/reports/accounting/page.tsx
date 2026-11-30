import { AccountingReportContainer } from "@/features/reports/presentation/AccountingReportContainer";

export const metadata = {
  title: "Accounting & Tax Reports | RestroInn",
  description: "Income statement, operating margins, cost of goods and balance sheet summary",
};

export default function AccountingReportPage() {
  return <AccountingReportContainer />;
}
