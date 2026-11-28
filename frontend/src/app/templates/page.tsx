"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Button, Card, Badge } from "../../components/ui";
import templatesData from "../../../../shared/templates.json";

export default function TemplatesGallery() {
  const [filter, setFilter] = useState<string>("All");

  const categories = ["All", ...Array.from(new Set(templatesData.map((t: any) => t.industry)))];

  const filtered = filter === "All" ? templatesData : templatesData.filter((t: any) => t.industry === filter);

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="text-center space-y-4 py-8">
        <h1 className="text-4xl font-serif font-bold">Template Gallery</h1>
        <p className="text-muted text-lg">Start with battle-tested delegation rules for your industry.</p>
      </div>

      <div className="flex flex-wrap justify-center gap-2 mb-8">
        {categories.map(cat => (
          <Button key={cat} variant={filter === cat ? "primary" : "secondary"} onClick={() => setFilter(cat as string)}>
            {cat as string}
          </Button>
        ))}
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((tpl: any) => (
          <Card key={tpl.id} className="flex flex-col h-full">
            <div className="mb-4 flex justify-between items-start">
              <Badge>{tpl.industry}</Badge>
              <Badge variant="warning">{tpl.scopeName}</Badge>
            </div>
            <h2 className="text-xl font-bold mb-2">{tpl.nameEn}</h2>
            <p className="text-muted text-sm flex-1">{tpl.descriptionEn}</p>
            <div className="mt-6 pt-4 border-t border-borderc flex justify-between items-center">
              <span className="text-xs text-muted">Max Uses: {tpl.defaults.maxUses || "Unltd"}</span>
              <Link href={`/dashboard/create?template=${tpl.id}`}>
                <Button>Use Template</Button>
              </Link>
            </div>
          </Card>
        ))}
      </div>

      <div className="text-center pt-12">
        <p className="text-muted italic">Public sharing and admin moderation of user templates are planned for future work.</p>
      </div>
    </div>
  );
}
