import type { BookmarkItem, BookmarkList, KarakeepState } from './types';

export const STARTER_LISTS: readonly BookmarkList[] = [
  {
    id: 'list-reading',
    name: 'Reading Queue',
    icon: '📚',
    description: 'Long-form essays, foundational papers, and weekend reads.',
    createdAt: '2026-03-01T09:00:00.000Z',
  },
  {
    id: 'list-engineering',
    name: 'Systems & Engineering',
    icon: '⚙️',
    description: 'Local-first storage, browser runtimes, and distributed architecture.',
    createdAt: '2026-03-01T09:05:00.000Z',
  },
  {
    id: 'list-design',
    name: 'Design & Craft',
    icon: '🎨',
    description: 'Editorial typography, calm interfaces, and modern CSS patterns.',
    createdAt: '2026-03-01T09:10:00.000Z',
  },
  {
    id: 'list-ai',
    name: 'AI & Knowledge Tools',
    icon: '🧠',
    description: 'Local inference, hybrid search, structured extraction, and PKM.',
    createdAt: '2026-03-01T09:15:00.000Z',
  },
];

export const STARTER_BOOKMARKS: readonly BookmarkItem[] = [
  {
    id: 'bk-local-first',
    type: 'link',
    title: 'Local-First Software: You Own Your Data, in Spite of the Cloud',
    url: 'https://www.inkandswitch.com/local-first/',
    domain: 'inkandswitch.com',
    summary:
      'Ink & Switch outlines seven ideals for software that keeps the primary copy of user data on the local device while preserving seamless sync and collaboration.',
    content:
      'Cloud apps made collaboration effortless, but they quietly took away data ownership and offline resilience. When a remote service shuts down or your flight loses Wi-Fi, your own notes become unreachable.\n\nIn local-first software, the availability of data on your own device comes first: reading and writing should take single-digit milliseconds without waiting for a server round-trip. The network becomes an optional background sync fabric rather than a gatekeeper.\n\nConflict-free replicated data types (CRDTs) and append-only logs let people edit documents offline for days and merge changes cleanly when devices reconnect—giving users longevity that outlives any single SaaS vendor.',
    personalNote:
      'Foundational reference for every personal tool I build. Revisit the 7 ideals whenever designing sync or offline export.',
    coverAccent: 'indigo',
    tags: ['local-first', 'architecture', 'crdt', 'ownership'],
    listIds: ['list-engineering', 'list-reading'],
    favourite: true,
    archived: false,
    highlights: [
      {
        id: 'hl-local-1',
        quote:
          'reading and writing should take single-digit milliseconds without waiting for a server round-trip',
        note: 'Core UX metric: zero loading spinners on everyday edits.',
        color: 'yellow',
        createdAt: '2026-03-14T10:20:00.000Z',
      },
      {
        id: 'hl-local-2',
        quote:
          'The network becomes an optional background sync fabric rather than a gatekeeper.',
        note: 'Great framing for guest-preview and offline-first web apps.',
        color: 'blue',
        createdAt: '2026-03-14T10:24:00.000Z',
      },
    ],
    createdAt: '2026-03-14T10:15:00.000Z',
    updatedAt: '2026-03-14T10:24:00.000Z',
  },
  {
    id: 'bk-pkm-triage',
    type: 'note',
    title: 'Weekly Bookmark Triage Ritual (15-Minute Rule)',
    summary:
      'A lightweight Sunday routine to turn saved links into highlighted takeaways instead of an unread graveyard.',
    content:
      'STEP 1 — Skim the inbox (5 min)\nOpen the last 10 links captured during the week. Archive anything that no longer feels relevant without guilt.\n\nSTEP 2 — Highlight 1–2 sentences (7 min)\nFor each keeper, capture at least one colored highlight and a one-line note explaining why it matters to an active project.\n\nSTEP 3 — Tag & promote (3 min)\nNormalize tags to lowercase singular/canonical concepts and star the single best piece of the week.',
    personalNote: 'Works best Sunday mornings with coffee before checking email.',
    coverAccent: 'amber',
    tags: ['pkm', 'workflow', 'reading', 'habits'],
    listIds: ['list-reading', 'list-ai'],
    favourite: true,
    archived: false,
    highlights: [],
    createdAt: '2026-03-13T08:40:00.000Z',
    updatedAt: '2026-03-13T08:40:00.000Z',
  },
  {
    id: 'bk-editorial-typo',
    type: 'link',
    title: 'Practical Typography for Dense Reading Interfaces',
    url: 'https://practicaltypography.com/summary-of-key-rules.html',
    domain: 'practicaltypography.com',
    summary:
      'Concrete typographic defaults—60–75 character line length, generous line-height, and restrained font weights—that make long-form screen reading effortless.',
    content:
      'Good typography is measured by how effortlessly a reader moves through ideas, not by ornamental flourishes. On screens, the most common mistake is letting prose stretch across a 1400px monitor.\n\nKeep reading columns between 60 and 75 characters wide with line-height set between 1.55 and 1.7. Reserve bold weights for structural signposts rather than scattering emphasis across every paragraph.\n\nHigh-contrast neutral ink on slightly softened off-white paper surfaces reduces eye fatigue during extended reading sessions while keeping colored highlights unmistakable.',
    personalNote: 'Apply these exact ratios in the Karakeep reader drawer.',
    coverAccent: 'rose',
    tags: ['typography', 'ux', 'reading', 'design-systems'],
    listIds: ['list-design', 'list-reading'],
    favourite: true,
    archived: false,
    highlights: [
      {
        id: 'hl-typo-1',
        quote:
          'Keep reading columns between 60 and 75 characters wide with line-height set between 1.55 and 1.7.',
        note: 'Use max-w-[68ch] and leading-7 for article bodies.',
        color: 'yellow',
        createdAt: '2026-03-12T19:12:00.000Z',
      },
      {
        id: 'hl-typo-2',
        quote:
          'High-contrast neutral ink on slightly softened off-white paper surfaces reduces eye fatigue',
        note: 'Matches Karakeep light canvas + crisp white cards.',
        color: 'pink',
        createdAt: '2026-03-12T19:15:00.000Z',
      },
    ],
    createdAt: '2026-03-12T19:00:00.000Z',
    updatedAt: '2026-03-12T19:15:00.000Z',
  },
  {
    id: 'bk-css-masonry',
    type: 'snippet',
    title: 'Responsive CSS Masonry Columns with Clean Card Breaks',
    summary:
      'Zero-JavaScript masonry grid pattern using CSS multi-column layout and break-inside-avoid for mixed-height bookmark cards.',
    content: `.bookmark-masonry {
  column-count: 1;
  column-gap: 1rem;
}

@media (min-width: 768px) {
  .bookmark-masonry { column-count: 2; }
}

@media (min-width: 1280px) {
  .bookmark-masonry { column-count: 3; }
}

.bookmark-card {
  break-inside: avoid;
  margin-bottom: 1rem;
}`,
    personalNote:
      'Avoids layout shift and ResizeObserver overhead for collections up to a few hundred cards.',
    language: 'css',
    coverAccent: 'cyan',
    tags: ['css', 'masonry', 'layout', 'ui-craft'],
    listIds: ['list-design'],
    favourite: false,
    archived: false,
    highlights: [],
    createdAt: '2026-03-11T16:30:00.000Z',
    updatedAt: '2026-03-11T16:30:00.000Z',
  },
  {
    id: 'bk-hybrid-search',
    type: 'link',
    title: 'Hybrid BM25 + Semantic Reranking for Personal Knowledge Vaults',
    url: 'https://simonwillison.net/2024/hybrid-search-personal-notes/',
    domain: 'simonwillison.net',
    summary:
      'Why exact lexical matching combined with lightweight tag weighting outperforms pure vector similarity on personal bookmark collections under 10,000 items.',
    content:
      'When people search their own bookmarks, half the time they remember an exact domain name, a rare library acronym, or a tag they added last month. Pure embedding search notoriously blurs exact identifiers.\n\nLexical scoring over titles, tags, and highlighted passages gets you 85% of the way with sub-millisecond latency in the browser. Pairing that fast shortlist with an on-demand LLM synthesis pass lets you ask cross-document questions without maintaining an external vector database.\n\nAlways surface citations back to the original saved passages so readers can verify every claim against the source text.',
    personalNote:
      'Exact blueprint for Karakeep AI Library Q&A: fast client-side shortlist + cited LLM synthesis.',
    coverAccent: 'violet',
    tags: ['search', 'rag', 'local-ai', 'pkm'],
    listIds: ['list-ai', 'list-engineering'],
    favourite: true,
    archived: false,
    highlights: [
      {
        id: 'hl-search-1',
        quote:
          'Pairing that fast shortlist with an on-demand LLM synthesis pass lets you ask cross-document questions without maintaining an external vector database.',
        note: 'Zero server infra required for small/medium vaults.',
        color: 'green',
        createdAt: '2026-03-10T14:22:00.000Z',
      },
    ],
    createdAt: '2026-03-10T14:10:00.000Z',
    updatedAt: '2026-03-10T14:22:00.000Z',
  },
  {
    id: 'bk-bush-memex',
    type: 'highlight',
    title: 'As We May Think — Associative Trails in Personal Memory',
    url: 'https://www.theatlantic.com/magazine/archive/1945/07/as-we-may-think/303881/',
    domain: 'theatlantic.com',
    summary:
      'Vannevar Bush’s 1945 vision of the Memex: personal knowledge tools should mirror associative thought rather than rigid nested filing cabinets.',
    content:
      'The human mind does not work by alphabetical indexing. It operates by association. With one item in its grasp, it snaps instantly to the next that is suggested by the association of thoughts, in accordance with some intricate web of trails carried by the cells of the brain.\n\nWholly new forms of encyclopedias will appear, ready made with a mesh of associative trails running through them, ready to be dropped into the memex and there amplified.',
    personalNote: 'Still the clearest north star for tags + highlights + cross-document Q&A.',
    coverAccent: 'amber',
    tags: ['hypertext', 'pkm', 'history', 'knowledge'],
    listIds: ['list-reading', 'list-ai'],
    favourite: false,
    archived: false,
    highlights: [
      {
        id: 'hl-bush-1',
        quote:
          'The human mind does not work by alphabetical indexing. It operates by association.',
        note: 'Why clickable tags and cross-cutting lists beat deep folder trees.',
        color: 'yellow',
        createdAt: '2026-03-09T21:05:00.000Z',
      },
    ],
    createdAt: '2026-03-09T21:00:00.000Z',
    updatedAt: '2026-03-09T21:05:00.000Z',
  },
  {
    id: 'bk-sqlite-wasm',
    type: 'link',
    title: 'SQLite in the Browser: OPFS Persistence & Local Query Speed',
    url: 'https://sqlite.org/wasm/doc/trunk/persistence.md',
    domain: 'sqlite.org',
    summary:
      'Official guide to running SQLite inside WebAssembly with Origin Private File System (OPFS) handles for fast durable client-side storage.',
    content:
      'Modern browsers now expose the Origin Private File System (OPFS), allowing web apps to perform synchronous block-level file I/O inside a dedicated Web Worker.\n\nFor lightweight collections of notes and bookmarks, localStorage offers instant synchronous hydration with zero worker bootstrap overhead. Once datasets grow past tens of megabytes or need full relational joins, OPFS-backed SQLite provides a smooth migration ceiling without ever leaving the user’s machine.',
    personalNote: 'Keep JSON export portable so migrating between localStorage and SQLite stays trivial.',
    coverAccent: 'emerald',
    tags: ['sqlite', 'wasm', 'storage', 'local-first'],
    listIds: ['list-engineering'],
    favourite: false,
    archived: false,
    highlights: [
      {
        id: 'hl-sqlite-1',
        quote:
          'localStorage offers instant synchronous hydration with zero worker bootstrap overhead.',
        note: 'Ideal for sub-5MB personal bookmark libraries.',
        color: 'green',
        createdAt: '2026-03-08T11:45:00.000Z',
      },
    ],
    createdAt: '2026-03-08T11:30:00.000Z',
    updatedAt: '2026-03-08T11:45:00.000Z',
  },
  {
    id: 'bk-ts-abort',
    type: 'snippet',
    title: 'Cooperative AbortSignal Cleanup for Streaming Responses',
    summary:
      'Minimal TypeScript helper ensuring async streams cancel immediately when a component unmounts or a runtime scope disconnects.',
    content: `export function linkAbortSignals(
  signals: readonly (AbortSignal | undefined)[],
  onCancel: () => void,
): () => void {
  let fired = false;
  const trigger = () => {
    if (fired) return;
    fired = true;
    onCancel();
  };
  const active = signals.filter((s): s is AbortSignal => Boolean(s));
  for (const sig of active) {
    if (sig.aborted) { trigger(); break; }
    sig.addEventListener('abort', trigger, { once: true });
  }
  return () => active.forEach((s) => s.removeEventListener('abort', trigger));
}`,
    personalNote: 'Prevents zombie streaming requests after transient disconnects.',
    language: 'typescript',
    coverAccent: 'slate',
    tags: ['typescript', 'async', 'streams', 'patterns'],
    listIds: ['list-engineering'],
    favourite: false,
    archived: false,
    highlights: [],
    createdAt: '2026-03-07T15:18:00.000Z',
    updatedAt: '2026-03-07T15:18:00.000Z',
  },
  {
    id: 'bk-small-models',
    type: 'link',
    title: 'Reliable JSON Extraction with Local 7B–14B Language Models',
    url: 'https://huggingface.co/blog/structured-generation-local',
    domain: 'huggingface.co',
    summary:
      'Practical prompt patterns and defensive parsers that keep structured auto-tagging and summarization reliable across both local and cloud LLMs.',
    content:
      'When prompting smaller local models to output structured metadata—like bookmark titles, TL;DR summaries, and canonical tag arrays—explicit one-line schema examples beat verbose prose instructions.\n\nNever assume the raw output contains zero markdown code fences or explanatory preambles. Extract fenced JSON blocks first, fall back to outermost brace slicing, normalize tag casing deterministically, and keep a resilient non-JSON fallback so users never lose clipped content.',
    personalNote: 'Directly informs our AI Knowledge Curator parser and unit test matrix.',
    coverAccent: 'violet',
    tags: ['local-ai', 'json', 'prompting', 'llm'],
    listIds: ['list-ai'],
    favourite: false,
    archived: false,
    highlights: [
      {
        id: 'hl-llm-1',
        quote:
          'Extract fenced JSON blocks first, fall back to outermost brace slicing, normalize tag casing deterministically',
        note: 'Must-have resilience for diverse local models.',
        color: 'pink',
        createdAt: '2026-03-06T17:12:00.000Z',
      },
    ],
    createdAt: '2026-03-06T17:00:00.000Z',
    updatedAt: '2026-03-06T17:12:00.000Z',
  },
  {
    id: 'bk-design-clarity',
    type: 'note',
    title: 'Interface Clarity Checklist: Calm Surfaces First',
    summary:
      'Five quick design checks before shipping any productivity tool screen: eliminate persistent banners, surface actions at the point of use, and protect whitespace.',
    content:
      '1. Does the first viewport immediately show the user’s real content instead of onboarding walls?\n2. Are secondary tools (AI drawers, import/export, batch menus) tucked cleanly behind deliberate triggers?\n3. Can you read every card in 1.5 seconds via clear title -> summary -> tag pill hierarchy?\n4. Do both light and dark surfaces keep neutral contrast without neon visual noise?\n5. Does every destructive or external action stay reversible or clearly confirmed?',
    personalNote: 'Inspired by Karakeep, MyMind, and Things 3.',
    coverAccent: 'emerald',
    tags: ['minimalism', 'ux', 'ui-craft', 'design-systems'],
    listIds: ['list-design'],
    favourite: false,
    archived: false,
    highlights: [],
    createdAt: '2026-03-05T13:20:00.000Z',
    updatedAt: '2026-03-05T13:20:00.000Z',
  },
  {
    id: 'bk-netscape-format',
    type: 'link',
    title: 'Why Netscape Bookmark HTML Survived 30 Years of Browsers',
    url: 'https://learn.microsoft.com/en-us/previous-versions/windows/internet-explorer/ie-developer/platform-apis/aa753582(v=vs.85)',
    domain: 'learn.microsoft.com',
    summary:
      'A look at the remarkably durable NETSCAPE-Bookmark-file-1 format still used by Chrome, Firefox, Safari, Raindrop, and Karakeep for lossless bookmark portability.',
    content:
      'Designed in the mid-1990s as a simple definition-list HTML dialect, NETSCAPE-Bookmark-file-1 uses <H3> headers for folders and <DT><A HREF="..." ADD_DATE="..." TAGS="..."> links for individual bookmarks.\n\nBecause every major desktop browser still imports and exports this exact format, supporting Netscape Bookmark HTML guarantees users can bring decades of saved links into a new tool—and leave with them—without proprietary lock-in.',
    personalNote: 'Preserve both folder (<H3>) mapping to Lists and TAGS attribute round-tripping.',
    coverAccent: 'cyan',
    tags: ['bookmarks', 'open-formats', 'interoperability', 'ownership'],
    listIds: ['list-reading', 'list-engineering'],
    favourite: false,
    archived: false,
    highlights: [
      {
        id: 'hl-netscape-1',
        quote:
          'supporting Netscape Bookmark HTML guarantees users can bring decades of saved links into a new tool—and leave with them—without proprietary lock-in.',
        note: 'Zero lock-in is non-negotiable for a bookmark manager.',
        color: 'blue',
        createdAt: '2026-03-04T09:50:00.000Z',
      },
    ],
    createdAt: '2026-03-04T09:40:00.000Z',
    updatedAt: '2026-03-04T09:50:00.000Z',
  },
  {
    id: 'bk-tufte-density',
    type: 'highlight',
    title: 'Envisioning Information — High Density Without Clutter',
    url: 'https://www.edwardtufte.com/book/envisioning-information/',
    domain: 'edwardtufte.com',
    summary:
      'Edward Tufte’s enduring principle: visual clutter is never caused by rich information itself, only by poor visual hierarchy and competing chrome.',
    content:
      'Clutter and confusion are failures of design, not attributes of information. High-density displays—like maps, library catalogs, and masonry boards—work effortlessly when borders whisper, typography stays crisp, and color is reserved for real semantic meaning like highlights and favourites.',
    personalNote: 'Why thin 1px borders and quiet metadata footers make masonry boards feel calm.',
    coverAccent: 'rose',
    tags: ['information-design', 'typography', 'ui-craft'],
    listIds: ['list-design', 'list-reading'],
    favourite: false,
    archived: false,
    highlights: [
      {
        id: 'hl-tufte-1',
        quote: 'Clutter and confusion are failures of design, not attributes of information.',
        note: 'Quote to keep pinned when designing dense masonry views.',
        color: 'blue',
        createdAt: '2026-03-03T18:10:00.000Z',
      },
    ],
    createdAt: '2026-03-03T18:00:00.000Z',
    updatedAt: '2026-03-03T18:10:00.000Z',
  },
];

export function createStarterKarakeepState(): KarakeepState {
  return {
    version: 1,
    items: STARTER_BOOKMARKS.map((item) => ({
      ...item,
      tags: [...item.tags],
      listIds: [...item.listIds],
      highlights: item.highlights.map((hl) => ({ ...hl })),
    })),
    lists: STARTER_LISTS.map((list) => ({ ...list })),
    viewMode: 'grid',
    sortBy: 'newest',
    theme: 'light',
  };
}
