import { Construction } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/shared/States";
import { useSport } from "@/contexts/SportContext";

export default function ComingSoon() {
  const { sportConfig } = useSport();
  return (
    <EmptyState icon={Construction} title={`${sportConfig.name} is coming soon`} className="my-16">
      <p>This section will open when it runs on real, verified data.</p>
      <Link to="/nba" className="mt-4 inline-block font-bold text-primary underline underline-offset-4 hover:text-primary/80">Go to the NBA section</Link>
    </EmptyState>
  );
}
