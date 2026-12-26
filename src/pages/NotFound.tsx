import { Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/shared/States";

const NotFound = () => (
  <div className="flex min-h-[70vh] items-center justify-center p-6">
    <EmptyState icon={Compass} title="Page not found" className="w-full max-w-lg">
      <p>This address does not exist. It may have changed or been mistyped.</p>
      <Link to="/nba" className="mt-4 inline-block font-bold text-primary underline underline-offset-4 hover:text-primary/80">Go to the NBA dashboard</Link>
    </EmptyState>
  </div>
);

export default NotFound;
