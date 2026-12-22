"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import config from "@/lib/site.json";
const { name, topics, faq } = config;

export function PublicGuides() {
  const [query, setQuery] = useState("");
  useEffect(() => {
    const term = new URLSearchParams(location.search).get("q");
    if (!term) return;
    const frame = requestAnimationFrame(() => {
      setQuery(term);
      document.getElementById("guides")?.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const matches = topics.filter(topic => topic.join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section id="guides" className="mx-auto max-w-4xl px-6 py-12 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">{name} guides</h2>
        <input className="rounded-lg border border-current/20 bg-transparent px-3 py-2" type="search"
          aria-label="Search guides" placeholder="Search guides" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      <nav aria-label="Guides" className="my-8 grid gap-6 sm:grid-cols-2">
        {matches.map(([slug, title, summary]) => (
          <Link key={slug} href={"/guide/" + slug} className="group">
            <strong className="group-hover:underline">{title}</strong>
            <p className="mt-1 leading-6 opacity-75">{summary}</p>
          </Link>
        ))}
        {!matches.length && <p>No guides found. Try another search.</p>}
      </nav>
      <h2 className="mb-4 text-lg font-semibold">Frequently asked questions</h2>
      {faq.map(([question, answer]) => (
        <details key={question} className="border-t border-current/15 py-4">
          <summary className="cursor-pointer font-medium">{question}</summary>
          <p className="mt-2 leading-6 opacity-80">{answer}</p>
        </details>
      ))}
    </section>
  );
}
