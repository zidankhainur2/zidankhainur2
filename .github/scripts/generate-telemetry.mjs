#!/usr/bin/env node
/**
 * Zero-dependency GitHub Telemetry SVG Generator ("From Orbit to the Abyss")
 * Fetches live stats and byte-weighted language distribution for zidankhainur2
 * and writes synchronized dark/light SVGs into assets/generated/.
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
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Go: "#00add8",
  Java: "#e76f00",
  Python: "#3572a5",
  PowerShell: "#5391fe",
  Astro: "#ff5d01",
  HTML: "#e34c26",
  CSS: "#a855f7",
  SCSS: "#c6538c",
  Shell: "#89e051",
  Dart: "#00b4ab",
  PHP: "#777bb4",
  "C++": "#f34b7d",
  SQL: "#a2e2df",
};

const THEMES = {
  dark: {
    bgStart: "#070510",
    bgEnd: "#170e2b",
    tileBg: "#120c22",
    tileBorder: "rgba(244, 240, 233, 0.12)",
    frameBorder: "rgba(244, 240, 233, 0.14)",
    eyebrow: "#ddf7bb",
    eyebrowAlt: "#a2e2df",
    title: "#f4f0e9",
    value: "#f4f0e9",
    valueAccent: "#ddf7bb",
    valueTeal: "#a2e2df",
    muted: "#a9a1bc",
    barBg: "#1d1533",
    divider: "rgba(244, 240, 233, 0.1)",
  },
  light: {
    bgStart: "#f7f5fb",
    bgEnd: "#edf3f4",
    tileBg: "#ffffff",
    tileBorder: "rgba(30, 17, 54, 0.12)",
    frameBorder: "rgba(30, 17, 54, 0.14)",
    eyebrow: "#2d6a4f",
    eyebrowAlt: "#0e7490",
    title: "#151222",
    value: "#151222",
    valueAccent: "#2d6a4f",
    valueTeal: "#0e7490",
    muted: "#5b5370",
    barBg: "#e3dfee",
    divider: "rgba(30, 17, 54, 0.09)",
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

  // Aggregate byte-weighted languages across own repositories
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
      color: LANG_COLORS[name] || "#94a3b8",
    }));

  // Normalize top-6 percentages so the stacked bar fills cleanly
  const topSum = sortedLangs.reduce((s, l) => s + l.bytes, 0) || 1;
  for (const l of sortedLangs) {
    l.barShare = l.bytes / topSum;
  }

  const latestRepo =
    ownRepos.find((r) => r.name.toLowerCase() !== USERNAME.toLowerCase())?.name ||
    ownRepos[0]?.name ||
    "portofolio-dann";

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
    { x: 24, y: 74, label: "PUBLIC REPOS", value: String(data.publicRepos), color: t.valueAccent },
    { x: 306, y: 74, label: "STARS EARNED", value: String(data.totalStars), color: t.valueTeal },
    { x: 24, y: 136, label: "FOLLOWERS", value: String(data.followers), color: t.value },
    { x: 306, y: 136, label: metric4Label, value: metric4Value, color: t.valueAccent },
  ];

  const tilesMarkup = tiles
    .map(
      (tile) => `
    <g transform="translate(${tile.x}, ${tile.y})">
      <rect width="270" height="52" rx="10" fill="${t.tileBg}" stroke="${t.tileBorder}" stroke-width="1" />
      <text x="16" y="21" class="mono" font-size="9.5" font-weight="600" letter-spacing="1.2" fill="${t.muted}">${escapeXml(tile.label)}</text>
      <text x="16" y="42" class="sans" font-size="20" font-weight="800" fill="${tile.color}">${escapeXml(tile.value)}</text>
    </g>`
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 232" width="600" height="232" role="img" aria-label="GitHub Telemetry Overview for ${escapeXml(USERNAME)}">
  <defs>
    <linearGradient id="ov-bg-${mode}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${t.bgStart}" />
      <stop offset="100%" stop-color="${t.bgEnd}" />
    </linearGradient>
    <linearGradient id="ov-bar-${mode}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${t.eyebrow}" />
      <stop offset="100%" stop-color="${t.eyebrowAlt}" />
    </linearGradient>
    <style>
      .sans { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif; }
      .mono { font-family: 'Cascadia Code', 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; }
    </style>
  </defs>

  <rect width="600" height="232" rx="14" fill="url(#ov-bg-${mode})" />
  <rect x="24" y="0" width="96" height="2.5" rx="1.25" fill="url(#ov-bar-${mode})" />

  <!-- Header -->
  <text x="24" y="30" class="mono" font-size="10.5" font-weight="700" letter-spacing="1.8" fill="${t.eyebrow}">✦  GITHUB TELEMETRY</text>
  <text x="576" y="30" text-anchor="end" class="mono" font-size="10" letter-spacing="0.8" fill="${t.muted}">SYNCED ${escapeXml(data.updatedDate)}</text>
  <text x="24" y="56" class="sans" font-size="18.5" font-weight="800" fill="${t.title}">Engineering Overview</text>
  <text x="576" y="55" text-anchor="end" class="mono" font-size="11" fill="${t.eyebrowAlt}">@${escapeXml(USERNAME)} • SINCE ${data.joinedYear}</text>

  <!-- 2x2 Metric Tiles -->
  ${tilesMarkup}

  <!-- Footer Strip -->
  <line x1="24" y1="201" x2="576" y2="201" stroke="${t.divider}" stroke-width="1" />
  <circle cx="31" cy="216" r="3.5" fill="${t.eyebrow}" />
  <text x="43" y="220" class="mono" font-size="10.5" fill="${t.muted}">LATEST ACTIVE REPO: <tspan fill="${t.title}" font-weight="700">${escapeXml(data.latestRepo)}</tspan></text>
  <text x="576" y="220" text-anchor="end" class="mono" font-size="10.5" fill="${t.muted}">FORKS: ${data.totalForks}</text>

  <rect x="0.75" y="0.75" width="598.5" height="230.5" rx="13.25" fill="none" stroke="${t.frameBorder}" stroke-width="1.5" />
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
      const rect = `<rect x="${cursorX}" y="74" width="${w}" height="12" fill="${lang.color}" />`;
      cursorX += w;
      return rect;
    })
    .join("\n    ");

  const legendItems = data.topLanguages
    .map((lang, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = col === 0 ? 24 : 312;
      const y = 104 + row * 30;
      return `
    <g transform="translate(${x}, ${y})">
      <rect width="264" height="24" rx="6" fill="${t.tileBg}" stroke="${t.tileBorder}" stroke-width="1" />
      <circle cx="13" cy="12" r="4.5" fill="${lang.color}" />
      <text x="26" y="16" class="sans" font-size="12.5" font-weight="600" fill="${t.title}">${escapeXml(lang.name)}</text>
      <text x="252" y="16" text-anchor="end" class="mono" font-size="11.5" font-weight="700" fill="${t.muted}">${lang.percent.toFixed(1)}%</text>
    </g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 232" width="600" height="232" role="img" aria-label="Top Languages Distribution for ${escapeXml(USERNAME)}">
  <defs>
    <linearGradient id="lg-bg-${mode}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${t.bgStart}" />
      <stop offset="100%" stop-color="${t.bgEnd}" />
    </linearGradient>
    <linearGradient id="lg-bar-${mode}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${t.eyebrowAlt}" />
      <stop offset="100%" stop-color="${t.eyebrow}" />
    </linearGradient>
    <clipPath id="stack-clip-${mode}">
      <rect x="24" y="74" width="552" height="12" rx="6" />
    </clipPath>
    <style>
      .sans { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif; }
      .mono { font-family: 'Cascadia Code', 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; }
    </style>
  </defs>

  <rect width="600" height="232" rx="14" fill="url(#lg-bg-${mode})" />
  <rect x="24" y="0" width="96" height="2.5" rx="1.25" fill="url(#lg-bar-${mode})" />

  <!-- Header -->
  <text x="24" y="30" class="mono" font-size="10.5" font-weight="700" letter-spacing="1.8" fill="${t.eyebrowAlt}">✦  LANGUAGE SPECTRUM</text>
  <text x="576" y="30" text-anchor="end" class="mono" font-size="10" letter-spacing="0.8" fill="${t.muted}">BYTE-WEIGHTED</text>
  <text x="24" y="56" class="sans" font-size="18.5" font-weight="800" fill="${t.title}">Most Used Languages</text>
  <text x="576" y="55" text-anchor="end" class="mono" font-size="11" fill="${t.eyebrow}">${data.languagesCount} LANGUAGES DETECTED</text>

  <!-- Stacked Language Progress Bar -->
  <rect x="24" y="74" width="552" height="12" rx="6" fill="${t.barBg}" />
  <g clip-path="url(#stack-clip-${mode})">
    ${segments}
  </g>

  <!-- 2x3 Language Legend -->
  ${legendItems}

  <!-- Footer Strip -->
  <line x1="24" y1="201" x2="576" y2="201" stroke="${t.divider}" stroke-width="1" />
  <text x="24" y="220" class="mono" font-size="10" fill="${t.muted}">ACROSS PUBLIC NON-FORK REPOSITORIES  •  AUTO-UPDATED DAILY</text>

  <rect x="0.75" y="0.75" width="598.5" height="230.5" rx="13.25" fill="none" stroke="${t.frameBorder}" stroke-width="1.5" />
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

  console.log("Generated telemetry SVGs successfully:");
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
