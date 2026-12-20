export type TocPage = { id: string; title: string; group?: string };

export type TocSection<T extends TocPage> = { group: string | null; pages: T[] };

/**
 * Group reference pages under their mirror section, such as "Diagram syntax",
 * in the order the sections first appear. Pages from an older mirror have no
 * section, so they form one list with no heading.
 */
export function groupReferencePages<T extends TocPage>(pages: T[]): TocSection<T>[] {
  const sections: TocSection<T>[] = [];
  const byGroup = new Map<string | null, TocSection<T>>();
  for (const page of pages) {
    const group = page.group?.trim() || null;
    let section = byGroup.get(group);
    if (!section) {
      section = { group, pages: [] };
      byGroup.set(group, section);
      sections.push(section);
    }
    section.pages.push(page);
  }
  return sections;
}
