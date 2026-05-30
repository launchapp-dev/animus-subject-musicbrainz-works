import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-musicbrainz-works";
const VERSION = "0.1.0";
const SUBJECT_KIND = "musicbrainz.work";
const DEFAULT_API_URL = "https://musicbrainz.org/ws/2";
const DEFAULT_QUERY = 'work:"Bohemian Rhapsody"';
const DEFAULT_USER_AGENT = `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`;

interface Config {
  apiUrl: string;
  query: string;
  type?: string;
  language?: string;
  iswc?: string;
  userAgent: string;
  localQuery?: string;
  limit: number;
}

interface MusicBrainzAlias {
  name?: string;
  "sort-name"?: string;
  type?: string;
  locale?: string;
  primary?: boolean | null;
}

interface MusicBrainzTag {
  count?: number;
  id?: string;
  name?: string;
  disambiguation?: string;
}

interface MusicBrainzRating {
  value?: number | null;
  "votes-count"?: number;
}

interface MusicBrainzRelationArtist {
  id?: string;
  name?: string;
  "sort-name"?: string;
  type?: string;
  country?: string;
}

interface MusicBrainzRelation {
  type?: string;
  direction?: string;
  artist?: MusicBrainzRelationArtist;
}

interface MusicBrainzWork {
  id?: string;
  title?: string;
  type?: string | null;
  score?: number;
  disambiguation?: string | null;
  languages?: string[];
  iswcs?: string[] | null;
  aliases?: MusicBrainzAlias[];
  tags?: MusicBrainzTag[];
  genres?: MusicBrainzTag[];
  rating?: MusicBrainzRating;
  relations?: MusicBrainzRelation[];
}

interface MusicBrainzWorkSearchResponse {
  created?: string;
  count?: number;
  offset?: number;
  works?: MusicBrainzWork[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("MUSICBRAINZ_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("MUSICBRAINZ_WORK_QUERY") ?? DEFAULT_QUERY,
    type: optionalEnv("MUSICBRAINZ_WORK_TYPE"),
    language: optionalEnv("MUSICBRAINZ_WORK_LANGUAGE"),
    iswc: optionalEnv("MUSICBRAINZ_WORK_ISWC"),
    userAgent: optionalEnv("MUSICBRAINZ_USER_AGENT") ?? DEFAULT_USER_AGENT,
    localQuery: optionalEnv("MUSICBRAINZ_WORK_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("MUSICBRAINZ_WORK_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function workSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parseWorkSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const mbid = decodePart(raw).trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mbid)) {
    throw new Error(`expected id '${SUBJECT_KIND}:<work-mbid>', got '${id}'`);
  }
  return mbid;
}

function workId(record: MusicBrainzWork): string {
  return record.id ?? "";
}

function tagNames(tags: MusicBrainzTag[] | undefined): string[] {
  return [...new Set((tags ?? []).map((tag) => tag.name).filter((name): name is string => Boolean(name)))];
}

function normalizedType(value: string | null | undefined): string {
  return value?.toLowerCase().replace(/\s+/g, "-") ?? "work";
}

function relationArtists(record: MusicBrainzWork, relationType?: string): string[] {
  const names = (record.relations ?? [])
    .filter((relation) => !relationType || relation.type === relationType)
    .map((relation) => relation.artist?.name)
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)];
}

function primaryContributor(record: MusicBrainzWork): string | undefined {
  return relationArtists(record, "composer")[0] ?? relationArtists(record, "lyricist")[0] ?? relationArtists(record)[0];
}

function nativeStatus(record: MusicBrainzWork): string {
  return normalizedType(record.type);
}

function statusFromRecord(record: MusicBrainzWork): SubjectStatus {
  if ((record.score ?? 100) < 70) return "in-progress";
  return "ready";
}

function priorityFromRecord(record: MusicBrainzWork): number {
  if ((record.score ?? 100) < 70) return 2;
  return 3;
}

function titleFromRecord(record: MusicBrainzWork): string {
  const contributor = primaryContributor(record);
  const title = record.title ?? workId(record);
  return contributor ? `${title} - ${contributor}` : title;
}

function labelsFromRecord(record: MusicBrainzWork): string[] {
  const labels = new Set<string>(["musicbrainz", "work", nativeStatus(record)]);
  if (record.type) labels.add(`type:${record.type}`);
  for (const language of record.languages ?? []) labels.add(`language:${language}`);
  if (record.iswcs?.[0]) labels.add(`iswc:${record.iswcs[0]}`);
  for (const genre of tagNames(record.genres).slice(0, 3)) labels.add(`genre:${genre}`);
  if (record.score !== undefined) labels.add(`score:${Math.floor(record.score / 10) * 10}`);
  return [...labels];
}

function subjectFromRecord(_config: Config, record: MusicBrainzWork, fetchedAt = new Date().toISOString()): Subject {
  const contributors = {
    composers: relationArtists(record, "composer"),
    lyricists: relationArtists(record, "lyricist"),
  };
  return {
    id: workSubjectId(workId(record)),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: [record.type, record.languages?.join(","), record.iswcs?.[0], record.disambiguation].filter(Boolean).join(" ") || `MusicBrainz work ${workId(record)}`,
    status: statusFromRecord(record),
    created_at: fetchedAt,
    updated_at: fetchedAt,
    labels: labelsFromRecord(record),
    assignee: primaryContributor(record) ?? record.languages?.[0],
    url: workId(record) ? `https://musicbrainz.org/work/${workId(record)}` : undefined,
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      mbid: workId(record),
      title: record.title,
      type: record.type,
      score: record.score,
      disambiguation: record.disambiguation,
      languages: record.languages,
      iswcs: record.iswcs,
      aliases: record.aliases,
      tags: record.tags,
      genres: record.genres,
      rating: record.rating,
      relations: record.relations,
      ...contributors,
      raw: record,
    },
  };
}

function queryWithConfiguredFilters(config: Config): string {
  const parts = [config.query];
  if (config.type) parts.push(`type:${config.type}`);
  if (config.language) parts.push(`lang:${config.language}`);
  if (config.iswc) parts.push(`iswc:${config.iswc}`);
  return parts.join(" AND ");
}

function matchesConfiguredFilters(config: Config, record: MusicBrainzWork): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    record.id,
    record.title,
    record.type,
    record.disambiguation,
    record.languages?.join(" "),
    record.iswcs?.join(" "),
    record.aliases?.map((alias) => alias.name).join(" "),
    record.tags?.map((tag) => tag.name).join(" "),
    record.genres?.map((genre) => genre.name).join(" "),
    record.relations?.map((relation) => [relation.type, relation.artist?.id, relation.artist?.name].filter(Boolean).join(" ")).join(" "),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: MusicBrainzWork, params: SubjectListParams): boolean {
  if (!workId(record) || !matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class MusicBrainzWorksClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      try {
        const response = await fetch(url, {
          headers: {
            Accept: "application/json",
            "User-Agent": this.config.userAgent,
          },
        });
        const text = await response.text();
        if (response.status === 503 || response.status === 429) {
          lastError = new Error(`MusicBrainz API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
          continue;
        }
        if (!response.ok) throw new Error(`MusicBrainz API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
        return JSON.parse(text) as T;
      } catch (err) {
        lastError = err;
        if (attempt === 2) break;
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  async list(): Promise<MusicBrainzWork[]> {
    const response = await this.requestJson<MusicBrainzWorkSearchResponse>("/work/", {
      query: queryWithConfiguredFilters(this.config),
      fmt: "json",
      limit: this.config.limit,
    });
    return response.works ?? [];
  }

  async get(id: string): Promise<MusicBrainzWork> {
    return this.requestJson<MusicBrainzWork>(`/work/${encodePart(id)}`, {
      fmt: "json",
      inc: "aliases+tags+genres+ratings+artist-rels",
    });
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: MusicBrainzWorksClient; config: Config } | null = null;
  const runtime = (): { client: MusicBrainzWorksClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new MusicBrainzWorksClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseWorkSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["song", "composition", "movement", "work"],
        status_dispatch_hints: [{ native_status: "song", status: "ready" }],
        custom_fields: ["mbid", "title", "type", "score", "disambiguation", "languages", "iswcs", "aliases", "tags", "genres", "rating", "relations", "composers", "lyricists", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  MusicBrainzWorksClient,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseWorkSubjectId,
  primaryContributor,
  priorityFromRecord,
  queryWithConfiguredFilters,
  relationArtists,
  statusFromRecord,
  subjectFromRecord,
  tagNames,
  titleFromRecord,
  workId,
  workSubjectId,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "MusicBrainz work search subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "MUSICBRAINZ_WORK_QUERY", description: `Optional MusicBrainz Lucene work query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "MUSICBRAINZ_WORK_TYPE", description: "Optional MusicBrainz work type filter appended to the work query, such as Song.", required: false },
    { name: "MUSICBRAINZ_WORK_LANGUAGE", description: "Optional ISO 639-3 language filter appended to the work query, such as eng.", required: false },
    { name: "MUSICBRAINZ_WORK_ISWC", description: "Optional ISWC filter appended to the work query.", required: false },
    { name: "MUSICBRAINZ_USER_AGENT", description: "Optional meaningful MusicBrainz User-Agent with app and contact information.", required: false },
    { name: "MUSICBRAINZ_API_URL", description: `Optional MusicBrainz API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "MUSICBRAINZ_WORK_LOCAL_QUERY", description: "Optional local text query applied to works after fetch.", required: false },
    { name: "MUSICBRAINZ_WORK_LIMIT", description: "Optional maximum work count from 1 to 100. Defaults to 25.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
