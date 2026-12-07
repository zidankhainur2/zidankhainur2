#!/usr/bin/env node
/**
 * Zero-dependency GitHub Telemetry SVG Generator ("Night Rooftop Black Cat")
 * Fetches live stats and byte-weighted language distribution for zidankhainur2
 * and writes synchronized dark/light tactile sticker SVGs into assets/generated/.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const USERNAME = process.env.GITHUB_USERNAME || "zidankhainur2";
const TOKEN = process.env.GITHUB_TOKEN || "";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");
const OUT_DIR = path.join(ROOT_DIR, "assets", "generated");

const LANG_COLORS = {
  TypeScript: "#6C55D9",
  JavaScript: "#FFD23F",
  Go: "#38BDF8",
  Java: "#F97316",
  Python: "#A996FF",
  PowerShell: "#60A5FA",
  Astro: "#FF5D01",
  HTML: "#FF8FB8",
  CSS: "#C084FC",
  SCSS: "#F472B6",
  Shell: "#4ADE80",
  Dart: "#2DD4BF",
  PHP: "#818CF8",
  "C++": "#FB7185",
  SQL: "#FACC15",
};

const THEMES = {
  dark: {
    cardBg: "#15112B",
    cardBorder: "#A996FF",
    cardShadow: "#A996FF",
    dotColor: "#FFF6E5",
    dotOpacity: "0.10",
    badgeBg: "#FFF6E5",
    badgeBorder: "#A996FF",
    tileBg: "#1D1745",
    tileBorder: "#3B2C7A",
    tileShadow: "#0D0C12",
    eyebrow: "#FFD23F",
    eyebrowAlt: "#A996FF",
    title: "#FFF6E5",
    value: "#FFF6E5",
    valueYellow: "#FFD23F",
    valueLavender: "#A996FF",
    valuePink: "#FF8FB8",
    muted: "#B9B3D6",
    barBg: "#2A2160",
    barBorder: "#3B2C7A",
    divider: "#3B2C7A",
    pillBg: "#FFD23F",
    pillText: "#15112B",
  },
  light: {
    cardBg: "#FFF6E5",
    cardBorder: "#15112B",
    cardShadow: "#15112B",
    dotColor: "#C9BDFF",
    dotOpacity: "0.75",
    badgeBg: "#FFD23F",
    badgeBorder: "#15112B",
    tileBg: "#FFFDF6",
    tileBorder: "#15112B",
    tileShadow: "#15112B",
    eyebrow: "#6C55D9",
    eyebrowAlt: "#6C55D9",
    title: "#15112B",
    value: "#15112B",
    valueYellow: "#9A6700",
    valueLavender: "#6C55D9",
    valuePink: "#B8336A",
    muted: "#5B5670",
    barBg: "#F1E8FF",
    barBorder: "#15112B",
    divider: "#C9BDFF",
    pillBg: "#FFD23F",
    pillText: "#15112B",
  },
};

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "zidankhainur2-profile-telemetry",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (TOKEN) {
    headers.Authorization = `Bearer ${TOKEN}`;
  }
  return headers;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: buildHeaders() });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} on ${url}`);
  }
  return res.json();
}

async function fetchContributionsCount() {
  if (!TOKEN) return null;
  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        ...buildHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: `query($login: String!) {
          user(login: $login) {
            contributionsCollection {
              contributionCalendar {
                totalContributions
              }
            }
          }
        }`,
        variables: { login: USERNAME },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data?.user?.contributionsCollection?.contributionCalendar?.totalContributions ?? null;
  } catch {
    return null;
  }
}

async function collectGitHubData() {
  const [user, repos, yearlyContributions] = await Promise.all([
    fetchJson(`https://api.github.com/users/${USERNAME}`),
    fetchJson(`https://api.github.com/users/${USERNAME}/repos?per_page=100&sort=pushed`),
    fetchContributionsCount(),
  ]);

  const ownRepos = repos.filter((r) => !r.fork);
  const totalStars = ownRepos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);
  const totalForks = ownRepos.reduce((sum, r) => sum + (r.forks_count || 0), 0);

  const langBytes = new Map();
  const langResponses = await Promise.all(
    ownRepos
      .filter((r) => r.name.toLowerCase() !== USERNAME.toLowerCase())
      .map(async (repo) => {
        try {
          return await fetchJson(repo.languages_url);
        } catch {
          return repo.language ? { [repo.language]: Math.max(repo.size || 1, 1) * 100 } : {};
        }
      })
  );

  for (const map of langResponses) {
    for (const [lang, bytes] of Object.entries(map)) {
      langBytes.set(lang, (langBytes.get(lang) || 0) + bytes);
    }
  }

  const totalBytes = [...langBytes.values()].reduce((a, b) => a + b, 0) || 1;
  const sortedLangs = [...langBytes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, bytes]) => ({
      name,
      bytes,
      percent: Number(((bytes / totalBytes) * 100).toFixed(1)),
      color: LANG_COLORS[name] || "#A996FF",
    }));

  const topSum = sortedLangs.reduce((s, l) => s + l.bytes, 0) || 1;
  for (const l of sortedLangs) {
    l.barShare = l.bytes / topSum;
  }

  const latestRepo =
    ownRepos.find((r) => r.name.toLowerCase() !== USERNAME.toLowerCase())?.name ||
    ownRepos[0]?.name ||
    "mynameisdannn-portofolio";

  const joinedYear = user.created_at ? new Date(user.created_at).getUTCFullYear() : 2022;
  const updatedDate = new Date().toISOString().slice(0, 10);

  return {
    publicRepos: user.public_repos ?? ownRepos.length,
    totalStars,
    totalForks,
    followers: user.followers ?? 0,
    languagesCount: langBytes.size,
    yearlyContributions,
    joinedYear,
    latestRepo,
    updatedDate,
    topLanguages: sortedLangs,
  };
}

function renderOverviewSvg(data, mode) {
  const t = THEMES[mode];
  const metric4Label = data.yearlyContributions !== null ? "CONTRIBUTIONS (1Y)" : "ACTIVE LANGUAGES";
  const metric4Value = data.yearlyContributions !== null ? String(data.yearlyContributions) : String(data.languagesCount);

  const tiles = [
    { x: 24, y: 80, label: "PUBLIC REPOS", value: String(data.publicRepos), color: t.valueYellow, dot: "#FFD23F" },
    { x: 306, y: 80, label: "STARS EARNED", value: String(data.totalStars), color: t.valueLavender, dot: "#A996FF" },
    { x: 24, y: 144, label: "FOLLOWERS", value: String(data.followers), color: t.valuePink, dot: "#FF8FB8" },
    { x: 306, y: 144, label: metric4Label, value: metric4Value, color: t.value, dot: "#FFD23F" },
  ];

  const tilesMarkup = tiles
    .map(
      (tile) => `
    <g transform="translate(${tile.x}, ${tile.y})">
      <rect x="0" y="3" width="270" height="52" rx="12" fill="${t.tileShadow}" />
      <rect x="0" y="0" width="270" height="52" rx="12" fill="${t.tileBg}" stroke="${t.tileBorder}" stroke-width="2" />
      <circle cx="18" cy="18" r="3.8" fill="${tile.dot}" stroke="#15112B" stroke-width="1" />
      <text x="28" y="21.5" class="mono" font-size="9.5" font-weight="700" letter-spacing="1" fill="${t.muted}">${escapeXml(tile.label)}</text>
      <text x="16" y="43.5" class="display" font-size="21" font-weight="800" fill="${tile.color}">${escapeXml(tile.value)}</text>
    </g>`
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 248" width="600" height="248" role="img" aria-label="GitHub Telemetry Overview for ${escapeXml(USERNAME)}">
  <defs>
    <clipPath id="ov-clip-${mode}">
      <rect x="3" y="3" width="594" height="236" rx="18" />
    </clipPath>
    <pattern id="ov-dots-${mode}" width="22" height="22" patternUnits="userSpaceOnUse">
      <circle cx="11" cy="11" r="1.4" fill="${t.dotColor}" fill-opacity="${t.dotOpacity}" />
    </pattern>
    <style>
      .display { font-family: 'Arial Rounded MT Bold', 'Trebuchet MS', 'Segoe UI', -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif; }
      .mono { font-family: 'Cascadia Code', 'JetBrains Mono', 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; }
    </style>
  </defs>

  <!-- Tactile Offset Shadow -->
  <rect x="3" y="9" width="594" height="236" rx="18" fill="${t.cardShadow}" />

  <g clip-path="url(#ov-clip-${mode})">
    <rect x="3" y="3" width="594" height="236" fill="${t.cardBg}" />
    <rect x="3" y="3" width="594" height="236" fill="url(#ov-dots-${mode})" />

    <!-- Mini CatAvatar Badge -->
    <g transform="translate(24, 18)">
      <circle cx="22" cy="22" r="21" fill="${t.badgeBg}" stroke="${t.badgeBorder}" stroke-width="2.5" />
      <g transform="translate(7.5, 9) scale(0.52)">
        <path d="M8 22 L9 2 L24 13 Z" fill="#0D0C12" stroke="#0D0C12" stroke-width="3" stroke-linejoin="round" />
        <path d="M48 22 L47 2 L32 13 Z" fill="#0D0C12" stroke="#0D0C12" stroke-width="3" stroke-linejoin="round" />
        <path d="M12 16 L13 7 L20 12 Z" fill="#FF8FB8" />
        <path d="M44 16 L43 7 L36 12 Z" fill="#FF8FB8" />
        <ellipse cx="28" cy="29" rx="22" ry="19" fill="#0D0C12" />
        <ellipse cx="20" cy="28" rx="5.5" ry="6" fill="#FFD23F" />
        <ellipse cx="36" cy="28" rx="5.5" ry="6" fill="#FFD23F" />
        <ellipse cx="20" cy="28" rx="1.6" ry="4.4" fill="#0D0C12" />
        <ellipse cx="36" cy="28" rx="1.6" ry="4.4" fill="#0D0C12" />
        <path d="M26 35 L30 35 L28 37.5 Z" fill="#FF8FB8" />
      </g>
    </g>

    <!-- Header Copy -->
    <text x="78" y="33" class="mono" font-size="10.5" font-weight="700" letter-spacing="1.4" fill="${t.eyebrow}">✦ GITHUB TELEMETRY</text>
    <text x="78" y="56" class="display" font-size="20" font-weight="800" fill="${t.title}">rooftop overview</text>

    <!-- Synced Pill -->
    <rect x="444" y="18" width="132" height="22" rx="11" fill="${t.pillBg}" stroke="#15112B" stroke-width="1.8" />
    <text x="510" y="32.5" text-anchor="middle" class="mono" font-size="9.5" font-weight="700" fill="${t.pillText}">SYNC ${escapeXml(data.updatedDate)}</text>
    <text x="576" y="57" text-anchor="end" class="mono" font-size="10.5" font-weight="700" fill="${t.muted}">@${escapeXml(USERNAME)} · SINCE ${data.joinedYear}</text>

    <!-- 2x2 Tactile Metric Tiles -->
    ${tilesMarkup}

    <!-- Footer Strip -->
    <line x1="24" y1="209" x2="576" y2="209" stroke="${t.divider}" stroke-width="1.5" stroke-dasharray="4 5" />
    <circle cx="31" cy="224" r="3.8" fill="#FFD23F" stroke="#15112B" stroke-width="1" />
    <text x="43" y="228" class="mono" font-size="10.5" fill="${t.muted}">LATEST ACTIVE: <tspan fill="${t.title}" font-weight="700">${escapeXml(data.latestRepo)}</tspan></text>
    <text x="576" y="228" text-anchor="end" class="mono" font-size="10.5" font-weight="700" fill="${t.muted}">FORKS: ${data.totalForks}</text>

    <rect x="3" y="3" width="594" height="236" rx="18" fill="none" stroke="${t.cardBorder}" stroke-width="3" />
  </g>
</svg>
`;
}

function renderLanguagesSvg(data, mode) {
  const t = THEMES[mode];
  const barWidth = 552;
  let cursorX = 24;

  const segments = data.topLanguages
    .map((lang, idx) => {
      const w = idx === data.topLanguages.length - 1
        ? Math.max(0, 24 + barWidth - cursorX)
        : Math.max(4, Math.round(lang.barShare * barWidth));
      const rect = `<rect x="${cursorX}" y="80" width="${w}" height="14" fill="${lang.color}" />`;
      cursorX += w;
      return rect;
    })
    .join("\n    ");

  const legendItems = data.topLanguages
    .map((lang, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = col === 0 ? 24 : 312;
      const y = 108 + row * 31;
      return `
    <g transform="translate(${x}, ${y})">
      <rect x="0" y="2.5" width="264" height="24" rx="8" fill="${t.tileShadow}" />
      <rect x="0" y="0" width="264" height="24" rx="8" fill="${t.tileBg}" stroke="${t.tileBorder}" stroke-width="1.8" />
      <circle cx="14" cy="12" r="4.8" fill="${lang.color}" stroke="#15112B" stroke-width="1.2" />
      <text x="27" y="16" class="display" font-size="12.5" font-weight="700" fill="${t.title}">${escapeXml(lang.name)}</text>
      <text x="252" y="16" text-anchor="end" class="mono" font-size="11" font-weight="700" fill="${t.muted}">${lang.percent.toFixed(1)}%</text>
    </g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 248" width="600" height="248" role="img" aria-label="Top Languages Distribution for ${escapeXml(USERNAME)}">
  <defs>
    <clipPath id="lg-clip-${mode}">
      <rect x="3" y="3" width="594" height="236" rx="18" />
    </clipPath>
    <pattern id="lg-dots-${mode}" width="22" height="22" patternUnits="userSpaceOnUse">
      <circle cx="11" cy="11" r="1.4" fill="${t.dotColor}" fill-opacity="${t.dotOpacity}" />
    </pattern>
    <clipPath id="stack-clip-${mode}">
      <rect x="24" y="80" width="552" height="14" rx="7" />
    </clipPath>
    <style>
      .display { font-family: 'Arial Rounded MT Bold', 'Trebuchet MS', 'Segoe UI', -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif; }
      .mono { font-family: 'Cascadia Code', 'JetBrains Mono', 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; }
    </style>
  </defs>

  <!-- Tactile Offset Shadow -->
  <rect x="3" y="9" width="594" height="236" rx="18" fill="${t.cardShadow}" />

  <g clip-path="url(#lg-clip-${mode})">
    <rect x="3" y="3" width="594" height="236" fill="${t.cardBg}" />
    <rect x="3" y="3" width="594" height="236" fill="url(#lg-dots-${mode})" />

    <!-- Paw Print Badge -->
    <g transform="translate(24, 18)">
      <circle cx="22" cy="22" r="21" fill="#A996FF" stroke="${t.cardBorder}" stroke-width="2.5" />
      <g transform="translate(10, 10)" fill="#15112B">
        <ellipse cx="12" cy="16" rx="5" ry="4.2" />
        <circle cx="6.2" cy="10.5" r="2.1" />
        <circle cx="9.8" cy="6.8" r="2.1" />
        <circle cx="14.2" cy="6.8" r="2.1" />
        <circle cx="17.8" cy="10.5" r="2.1" />
      </g>
    </g>

    <!-- Header Copy -->
    <text x="78" y="33" class="mono" font-size="10.5" font-weight="700" letter-spacing="1.4" fill="${t.eyebrowAlt}">✦ LANGUAGE SPECTRUM</text>
    <text x="78" y="56" class="display" font-size="20" font-weight="800" fill="${t.title}">most used languages</text>

    <!-- Languages Pill -->
    <rect x="444" y="18" width="132" height="22" rx="11" fill="#FF8FB8" stroke="#15112B" stroke-width="1.8" />
    <text x="510" y="32.5" text-anchor="middle" class="mono" font-size="9.5" font-weight="700" fill="#15112B">${data.languagesCount} DETECTED</text>
    <text x="576" y="57" text-anchor="end" class="mono" font-size="10.5" font-weight="700" fill="${t.muted}">BYTE-WEIGHTED</text>

    <!-- Stacked Language Progress Bar -->
    <rect x="24" y="80" width="552" height="14" rx="7" fill="${t.barBg}" />
    <g clip-path="url(#stack-clip-${mode})">
      ${segments}
    </g>
    <rect x="24" y="80" width="552" height="14" rx="7" fill="none" stroke="${t.barBorder}" stroke-width="2" />

    <!-- 2x3 Tactile Language Legend -->
    ${legendItems}

    <!-- Footer Strip -->
    <line x1="24" y1="209" x2="576" y2="209" stroke="${t.divider}" stroke-width="1.5" stroke-dasharray="4 5" />
    <text x="24" y="228" class="mono" font-size="10" fill="${t.muted}">ACROSS PUBLIC NON-FORK REPOSITORIES  •  AUTO-UPDATED DAILY</text>

    <rect x="3" y="3" width="594" height="236" rx="18" fill="none" stroke="${t.cardBorder}" stroke-width="3" />
  </g>
</svg>
`;
}

async function main() {
  const data = await collectGitHubData();
  await mkdir(OUT_DIR, { recursive: true });

  await Promise.all([
    writeFile(path.join(OUT_DIR, "stats-dark.svg"), renderOverviewSvg(data, "dark"), "utf8"),
    writeFile(path.join(OUT_DIR, "stats-light.svg"), renderOverviewSvg(data, "light"), "utf8"),
    writeFile(path.join(OUT_DIR, "langs-dark.svg"), renderLanguagesSvg(data, "dark"), "utf8"),
    writeFile(path.join(OUT_DIR, "langs-light.svg"), renderLanguagesSvg(data, "light"), "utf8"),
  ]);

  console.log("Generated Night Rooftop telemetry SVGs successfully:");
  console.log({
    publicRepos: data.publicRepos,
    totalStars: data.totalStars,
    followers: data.followers,
    languagesCount: data.languagesCount,
    latestRepo: data.latestRepo,
    topLanguages: data.topLanguages.map((l) => `${l.name} (${l.percent}%)`),
  });
}

main().catch((err) => {
  console.error("Failed to generate telemetry SVGs:", err);
  process.exit(1);
});
