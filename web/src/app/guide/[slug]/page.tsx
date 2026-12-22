import Link from "next/link";
import { notFound } from "next/navigation";
import config from "@/lib/site.json";
const { site, name, topics } = config;

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return topics.map(([slug]) => ({ slug }));
}

async function guide({ params }: Props) {
  const { slug } = await params;
  return topics.find(topic => topic[0] === slug) ?? notFound();
}

export async function generateMetadata(props: Props) {
  const [slug, title, description] = await guide(props);
  const url = site + "/guide/" + slug;
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, images: [site + "/social.png"] },
  };
}

export default async function Guide(props: Props) {
  const [slug, title, intro, first, second, href, action] = await guide(props);
  const breadcrumb = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name, item: site + "/" },
      { "@type": "ListItem", position: 2, name: title, item: site + "/guide/" + slug },
    ],
  };
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-16 leading-7">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      <nav className="text-sm"><Link href="/" className="underline">{name}</Link> / {title}</nav>
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="text-lg">{intro}</p>
      <p>{first}</p>
      <p>{second}</p>
      <Link href={href} className="inline-block rounded-lg border border-current/25 px-5 py-2 font-medium">{action} →</Link>
    </main>
  );
}
