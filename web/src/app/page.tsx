import { PublicGuides } from "@/components/PublicGuides";
import { graph, homeMetadata } from "@/lib/publicSite";
import DriveHome from "@/components/DriveHome";

export const metadata = homeMetadata;

export default function HomePage() {
  return (
    <DriveHome>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(graph) }} />
      <PublicGuides />
    </DriveHome>
  );
}
