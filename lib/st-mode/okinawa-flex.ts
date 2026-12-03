import { applyCampusSyncFlexFooters } from '../line-flex-footer.ts';

export type OkinawaFlexPage = {
  dayNumber?: number;
  title: string;
  subtitle?: string;
  meta?: string;
  accentColor?: string;
  sections: Array<{
    title: string;
    items: Array<{ time?: string; title: string; details?: string }>;
  }>;
};

export type OkinawaFlexReply = {
  text: string;
  quickReplies: Array<{ label: string; text: string }>;
  flexPages?: OkinawaFlexPage[];
};

const MAX_CAROUSEL_JSON_BYTES = 42 * 1024;
const MAX_BUBBLE_JSON_BYTES = 28 * 1024;
const MAX_PAGES_PER_CAROUSEL = 4;
const MAX_REPLY_MESSAGES = 5;

function utf8JsonSize(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value) ?? 'null').byteLength;
}

function buildOkinawaFlexBubble(
  question: string,
  page: OkinawaFlexPage,
  globalPageIndex: number,
  pageCount: number,
) {
  const accent = page.accentColor || '#0F766E';
  const bodyContents: Record<string, unknown>[] = [];

  if (globalPageIndex === 0 && question.trim()) {
    bodyContents.push({
      type: 'box', layout: 'vertical', backgroundColor: '#E8F5F3',
      cornerRadius: '12px', paddingAll: '10px', spacing: 'xs',
      contents: [
        { type: 'text', text: '質問', size: 'xxs', weight: 'bold', color: '#0F766E' },
        { type: 'text', text: question.trim().slice(0, 140), size: 'sm', color: '#0F172A', wrap: true },
      ],
    });
  }

  if (page.meta) {
    bodyContents.push({
      type: 'box', layout: 'vertical', backgroundColor: '#F1F5F9',
      cornerRadius: '10px', paddingAll: '10px',
      contents: [{ type: 'text', text: page.meta, size: 'xs', weight: 'bold', color: '#475569', wrap: true }],
    });
  }

  for (const section of page.sections) {
    bodyContents.push({
      type: 'box', layout: 'vertical', backgroundColor: '#EAF4F2',
      cornerRadius: '9px', paddingAll: '9px',
      contents: [{ type: 'text', text: section.title, size: 'sm', weight: 'bold', color: '#0F766E', wrap: true }],
    });
    for (const item of section.items) {
      const descriptionRuns: Record<string, unknown>[] = [
        { type: 'span', text: item.title, weight: 'bold', color: '#1E293B' },
      ];
      if (item.details) {
        descriptionRuns.push({
          type: 'span', text: '\n' + item.details, size: 'xs', color: '#64748B',
        });
      }
      bodyContents.push({
        type: 'box', layout: 'horizontal', spacing: 'sm',
        alignItems: 'flex-start', margin: 'md',
        contents: [
          {
            type: 'box', layout: 'vertical', width: '86px',
            backgroundColor: '#DDF3EE', cornerRadius: '8px',
            paddingAll: '7px', justifyContent: 'center',
            contents: [{
              type: 'text', text: item.time || '予定', size: 'xxs',
              weight: 'bold', color: '#0F766E', align: 'center', wrap: true,
            }],
          },
          {
            type: 'text', size: 'sm', wrap: true, flex: 1,
            contents: descriptionRuns,
          },
        ],
      });
    }
  }

  return {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: accent,
      paddingAll: '17px', spacing: 'sm',
      contents: [
        { type: 'text', text: 'CAMPUSSYNC  /  OKINAWA ST', size: 'xxs', color: '#D1FAE5', weight: 'bold' },
        { type: 'text', text: page.title, size: 'xl', color: '#FFFFFF', weight: 'bold', wrap: true },
        ...(page.subtitle ? [{ type: 'text', text: page.subtitle, size: 'xs', color: '#E0F2FE', wrap: true }] : []),
        { type: 'text', text: 'PAGE ' + String(globalPageIndex + 1).padStart(2, '0') + ' / ' + String(pageCount).padStart(2, '0'), size: 'xxs', color: '#CCFBF1', align: 'end' },
      ],
    },
    body: {
      type: 'box', layout: 'vertical', paddingAll: '14px', spacing: 'md',
      contents: bodyContents.length ? bodyContents : [{ type: 'text', text: '予定の詳細は学校のしおりを確認してください。', size: 'sm', wrap: true }],
    },
    footer: {
      type: 'box', layout: 'vertical', paddingAll: '10px',
      backgroundColor: '#F1F5F9', spacing: 'xs',
      contents: [
        { type: 'text', text: '学校のしおり・先生の最新案内を最優先してください。', size: 'xxs', color: '#64748B', wrap: true },
      ],
    },
  };
}

function buildOkinawaCarouselMessage(
  question: string,
  pages: OkinawaFlexPage[],
  startIndex: number,
  pageCount: number,
) {
  return {
    type: 'flex',
    altText: ('🌺 沖縄修学旅行｜' + pages.map(page => page.title).join('・')).slice(0, 400),
    contents: {
      type: 'carousel',
      contents: pages.map((page, index) => buildOkinawaFlexBubble(question, page, startIndex + index, pageCount)),
    },
  };
}

function splitOkinawaFlexText(value: string, maxLength = 1400): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const line of value.split('\n')) {
    const candidate = current ? current + '\n' + line : line;
    if (Array.from(candidate).length <= maxLength) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    current = '';
    let remaining = Array.from(line);
    while (remaining.length > maxLength) {
      chunks.push(remaining.slice(0, maxLength).join(''));
      remaining = remaining.slice(maxLength);
    }
    current = remaining.join('');
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 6);
}

function buildOkinawaTextBubble(question: string, text: string) {
  const chunks = splitOkinawaFlexText(text).slice(0, 6);
  const contents: Record<string, unknown>[] = [];
  for (const [chunkIndex, chunk] of chunks.entries()) {
    const lines = chunk.split('\n').filter(line => line.trim());
    const lineContents = lines.map(line => {
      const heading = /^(?:🗓️|🌺|✈️|🏨|🌤️|🎒|🆘|🔎|🔋|🍽️|【|■|公式情報)/u.test(line.trim());
      const bullet = /^(?:・|•|□|\d+[.．])/u.test(line.trim());
      return {
        type: 'text',
        text: line,
        size: heading ? 'sm' : 'xs',
        weight: heading ? 'bold' : 'regular',
        color: heading ? '#0F766E' : bullet ? '#334155' : '#475569',
        wrap: true,
        ...(heading ? { margin: 'sm' } : {}),
      };
    });
    contents.push({
      type: 'box', layout: 'vertical',
      backgroundColor: chunkIndex % 2 === 0 ? '#F8FAFC' : '#FFFFFF',
      cornerRadius: '10px', paddingAll: '12px', spacing: 'xs',
      contents: lineContents,
    });
  }
  return {
    type: 'flex',
    altText: ('🌺 CSAI 沖縄｜' + (question ? question + '｜' : '') + text).slice(0, 400),
    contents: {
      type: 'bubble', size: 'mega',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#123C43',
        paddingAll: '18px', spacing: 'xs',
        contents: [
          { type: 'text', text: 'CAMPUSSYNC  /  OKINAWA ST', size: 'xs', color: '#99F6E4', weight: 'bold' },
          { type: 'text', text: '🌺 沖縄修学旅行ガイド', size: 'xl', color: '#FFFFFF', weight: 'bold', wrap: true },
        ],
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '14px', spacing: 'md', contents },
      footer: {
        type: 'box', layout: 'vertical', paddingAll: '10px', backgroundColor: '#F1F5F9',
        contents: [{ type: 'text', text: '学校のしおり・先生の最新案内を最優先してください。', size: 'xxs', color: '#64748B', wrap: true }],
      },
    },
  };
}

function withCampusSyncFooter(message: Record<string, unknown>): Record<string, unknown> {
  return applyCampusSyncFlexFooters([message])[0] as Record<string, unknown>;
}

/**
 * Build reply-safe LINE Flex messages.
 * LINE caps each carousel JSON at 50 KB and a reply request at 5 message objects,
 * so the full trip is split into small carousels rather than silently truncated.
 */
export function buildOkinawaCsaiFlexMessages(
  question: string,
  reply: OkinawaFlexReply,
): Record<string, unknown>[] {
  const pages = Array.isArray(reply.flexPages) ? reply.flexPages : [];
  let messages: Record<string, unknown>[] = [];

  if (!pages.length) {
    messages = [withCampusSyncFooter(buildOkinawaTextBubble(question, reply.text))];
  } else {
    const groups: Array<{ pages: OkinawaFlexPage[]; startIndex: number }> = [];
    let currentPages: OkinawaFlexPage[] = [];
    let currentStartIndex = 0;
    let mustUseTextFallback = false;

    for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
      const page = pages[pageIndex];
      const candidatePages = [...currentPages, page];
      const candidate = withCampusSyncFooter(
        buildOkinawaCarouselMessage(question, candidatePages, currentStartIndex, pages.length),
      );
      const singleBubble = withCampusSyncFooter(
        buildOkinawaCarouselMessage(question, [page], pageIndex, pages.length),
      );
      const individualBubble = (singleBubble.contents as { contents?: unknown[] }).contents?.[0];
      const bubbleTooLarge = utf8JsonSize(individualBubble) > MAX_BUBBLE_JSON_BYTES;
      const tooManyPages = candidatePages.length > MAX_PAGES_PER_CAROUSEL;
      const tooLarge = utf8JsonSize(candidate) > MAX_CAROUSEL_JSON_BYTES || bubbleTooLarge;

      if (tooManyPages || tooLarge) {
        if (currentPages.length === 0) {
          mustUseTextFallback = true;
          break;
        }
        groups.push({ pages: currentPages, startIndex: currentStartIndex });
        currentPages = [page];
        currentStartIndex = pageIndex;

        const singlePageMessage = withCampusSyncFooter(
          buildOkinawaCarouselMessage(question, currentPages, currentStartIndex, pages.length),
        );
        const singlePageBubble = (singlePageMessage.contents as { contents?: unknown[] }).contents?.[0];
        if (
          utf8JsonSize(singlePageMessage) > MAX_CAROUSEL_JSON_BYTES
          || utf8JsonSize(singlePageBubble) > MAX_BUBBLE_JSON_BYTES
        ) {
          mustUseTextFallback = true;
          break;
        }
      } else {
        currentPages = candidatePages;
      }
    }

    if (!mustUseTextFallback) {
      if (currentPages.length) groups.push({ pages: currentPages, startIndex: currentStartIndex });
      messages = groups.map(group => withCampusSyncFooter(
        buildOkinawaCarouselMessage(question, group.pages, group.startIndex, pages.length),
      ));
      if (messages.length > MAX_REPLY_MESSAGES) mustUseTextFallback = true;
    }

    if (mustUseTextFallback) {
      messages = [withCampusSyncFooter(buildOkinawaTextBubble(question, reply.text))];
    }
  }

  const quickReplyItems = (reply.quickReplies || []).slice(0, 13).map(option => ({
    type: 'action',
    action: { type: 'message', label: option.label.slice(0, 20), text: option.text.slice(0, 300) },
  }));
  if (messages.length && quickReplyItems.length) {
    messages[messages.length - 1].quickReply = { items: quickReplyItems };
  }
  return messages;
}
