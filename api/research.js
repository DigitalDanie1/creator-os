async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'CreatorOS/1.0 (Trend Research Dashboard)',
      ...headers,
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function searchYoutube(query, limit) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const html = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
  }).then((r) => r.text());

  const marker = 'var ytInitialData = ';
  const idx = html.indexOf(marker);
  if (idx === -1) return [];
  const sub = html.slice(idx + marker.length);
  const endIdx = sub.indexOf(';</script>');
  if (endIdx === -1) return [];

  const data = JSON.parse(sub.slice(0, endIdx));
  const sections =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const items = [];
  for (const sec of sections) {
    const list = sec?.itemSectionRenderer?.contents || [];
    for (const entry of list) {
      const v = entry?.videoRenderer;
      if (!v?.videoId) continue;
      items.push({
        title: v.title?.runs?.map((r) => r.text).join('') || 'YouTube Video',
        url: `https://www.youtube.com/watch?v=${v.videoId}`,
        author: v.ownerText?.runs?.[0]?.text || '',
        published_at: v.publishedTimeText?.simpleText || '',
        text: `${v.viewCountText?.simpleText || ''} · ${v.lengthText?.simpleText || ''} — ${
          v.detailedMetadataSnippets?.[0]?.snippetText?.runs?.map((r) => r.text).join('') || ''
        }`,
      });
      if (items.length >= limit) return items;
    }
  }
  return items;
}

async function searchReddit(query, limit) {
  const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=relevance&limit=${limit}`;
  const data = await fetchJson(url);
  return (data?.data?.children || []).slice(0, limit).map(({ data: p }) => ({
    title: p.title,
    url: `https://www.reddit.com${p.permalink}`,
    author: `r/${p.subreddit} · u/${p.author}`,
    published_at: p.created_utc ? new Date(p.created_utc * 1000).toISOString().slice(0, 10) : '',
    text: (p.selftext || `추천 ${p.ups} · 댓글 ${p.num_comments}`).slice(0, 500),
  }));
}

async function searchGithub(query, limit) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&per_page=${limit}`;
  const data = await fetchJson(url, { Accept: 'application/vnd.github+json' });
  return (data?.items || []).slice(0, limit).map((repo) => ({
    title: `${repo.full_name} (⭐ ${repo.stargazers_count.toLocaleString()})`,
    url: repo.html_url,
    author: repo.owner?.login || '',
    published_at: (repo.updated_at || '').slice(0, 10),
    text: repo.description || '',
  }));
}

async function searchWeb(query, limit) {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=${limit}`;
  const data = await fetchJson(url);
  return (data?.hits || []).slice(0, limit).map((h) => ({
    title: h.title || h.story_title || '웹 아티클',
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
    author: h.author || '',
    published_at: (h.created_at || '').slice(0, 10),
    text: `포인트 ${h.points || 0} · 댓글 ${h.num_comments || 0}`,
  }));
}

async function readPublicUrl(targetUrl) {
  const res = await fetch(targetUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CreatorOS/1.0)' },
  });
  const html = await res.text();
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : targetUrl;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1400);
  return [{ title, url: targetUrl, author: new URL(targetUrl).hostname, text }];
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { channel = 'youtube', action = 'search', query = '', url = '', limit = 5 } = req.body || {};
  const safeLimit = Math.max(1, Math.min(12, Number(limit) || 5));

  try {
    let items = [];
    if (action === 'read' && (url || query)) {
      items = await readPublicUrl(url || query);
    } else if (channel === 'youtube') {
      items = await searchYoutube(query, safeLimit);
    } else if (channel === 'reddit') {
      items = await searchReddit(query, safeLimit);
    } else if (channel === 'github') {
      items = await searchGithub(query, safeLimit);
    } else {
      items = await searchWeb(query, safeLimit);
    }

    return res.status(200).json({
      ok: true,
      backend: 'vercel-cloud',
      items,
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      error: {
        code: 'CLOUD_FETCH_ERROR',
        message: `Vercel 클라우드 수집 실패 (${err.message}). 집 맥 워커를 연결하면 전체 Agent-Reach 채널을 쓸 수 있습니다.`,
      },
    });
  }
}
